/**
 * Small builders shared by the AI-era packs. Pure functions over the parsed
 * command line, so packs stay declarative data.
 */
import { inlineScript, parseCommands } from "../../engine/shell.js";
import type { MatchContext, PackRule, ParsedCommand } from "../types.js";

type Where = (p: ParsedCommand) => boolean;
type Matcher = PackRule["match"];

/** Same nesting cap as the engine: deeper `bash -c` is already reported as opaque. */
const MAX_DEPTH = 3;

/** Package runners that execute a CLI by name: `npx supabase ...` runs `supabase`. */
const RUNNERS: Record<string, number> = { npx: 1, bunx: 1, pnpx: 1 };
const RUNNER_SUBS: Record<string, string[]> = {
  pnpm: ["dlx", "exec"],
  yarn: ["dlx", "exec"],
  npm: ["exec", "x"],
  bun: ["x"],
};

/** Drop a package-runner prefix and its options, lower-case the tool name. */
export function stripRunner(words: string[]): string[] {
  let w = words;
  const name = w[0]?.toLowerCase();
  if (name in RUNNERS) w = w.slice(1);
  else if (RUNNER_SUBS[name]?.includes(w[1])) w = w.slice(2);
  else return w.length ? [name, ...w.slice(1)] : w;
  while (w.length && w[0].startsWith("-"))
    w = w.slice(1 + (w[0] === "--package" || w[0] === "-p" ? 1 : 0));
  // `npx supabase@1.2.3` -> `supabase`; `npx @scope/cli` keeps the scope.
  return w.length ? [w[0].replace(/(.)@[^/]*$/, "$1").toLowerCase(), ...w.slice(1)] : w;
}

/** Parse a simple command into the shape rules read. */
export function toParsed(words: string[]): ParsedCommand {
  const flags: string[] = [];
  const args: string[] = [];
  let end = false;
  for (const w of words.slice(1)) {
    if (!end && w === "--") end = true;
    else if (!end && w.startsWith("-") && w.length > 1) flags.push(w.split("=")[0]);
    else args.push(w);
  }
  return { words, flags, args };
}

/** Every simple command in a shell line, including inside `bash -c` and after runners. */
export function commandsIn(input: string, depth = 0): ParsedCommand[] {
  if (depth > MAX_DEPTH) return [];
  return parseCommands(input).flatMap((c) => {
    const inner = inlineScript(c.words);
    const stripped = stripRunner(c.words);
    // Keep the runner form too, so rules about `npx -y` itself still see it.
    const self =
      stripped[0] === c.words[0] ? [toParsed(stripped)] : [toParsed(stripped), toParsed(c.words)];
    return inner === undefined ? self : [...self, ...commandsIn(inner, depth + 1)];
  });
}

/** Shell matcher: some command named one of `names` satisfies `where`. */
export const sh =
  (names: string | readonly string[], where: Where = () => true): Matcher =>
  ({ action }) =>
    commandsIn(action.input).some((p) => [names].flat().includes(p.words[0]) && where(p));

/** Non-flag words after the command name (subcommands, args and option values). */
const plain = (p: ParsedCommand): string[] => p.words.slice(1).filter((w) => !w.startsWith("-"));

/**
 * `path` words appear in order among the non-flag words. Order-only (not adjacency)
 * so global options like `aws --region x rds ...` cannot hide the subcommand.
 */
export function hasPath(p: ParsedCommand, path: readonly string[]): boolean {
  let i = 0;
  for (const w of plain(p)) if (i < path.length && w.toLowerCase() === path[i]) i++;
  return i === path.length;
}

/** First non-flag word after the command (the subcommand for most CLIs). */
export const sub = (p: ParsedCommand): string | undefined => plain(p)[0]?.toLowerCase();

/** Value of `--name v` or `--name=v` (first occurrence), lower-cased. */
export function flagValue(p: ParsedCommand, names: readonly string[]): string | undefined {
  for (let i = 1; i < p.words.length; i++) {
    const w = p.words[i];
    for (const n of names) {
      if (w === n) return p.words[i + 1]?.toLowerCase();
      if (w.startsWith(`${n}=`)) return w.slice(n.length + 1).toLowerCase();
      // curl-style attached short value: -XDELETE
      if (n.length === 2 && !n.startsWith("--") && w.startsWith(n) && w.length > 2)
        return w.slice(2).toLowerCase();
    }
  }
  return undefined;
}

/** Any word (flag or not) matches. */
export const anyWord = (p: ParsedCommand, re: RegExp): boolean => p.words.some((w) => re.test(w));

/** Matcher for `<command> <path...>` plus an optional extra predicate. */
export const cmd = (
  command: string | readonly string[],
  path: readonly string[],
  extra?: Where,
): Matcher => sh(command, (p) => hasPath(p, path) && (extra ? extra(p) : true));

/** HTTP method of a curl call; curl defaults to POST when it sends data. */
export function curlMethod(p: ParsedCommand): string {
  const m = flagValue(p, ["-X", "--request"]);
  if (m) return m.toUpperCase();
  const sends = p.flags.some((f) => /^(-d|-F|--data.*|--form|--json|-T|--upload-file)$/.test(f));
  return sends ? "POST" : "GET";
}

/** curl call to a URL matching `url`, optionally only for given methods. */
export const curlTo = (url: RegExp, methods?: readonly string[]): Matcher =>
  sh("curl", (p) => anyWord(p, url) && (!methods || methods.includes(curlMethod(p))));

/** Function matcher over the raw input (SQL text, URLs, or shell text where `$VAR` matters). */
export const raw =
  (re: RegExp) =>
  ({ action }: MatchContext): boolean =>
    re.test(action.input);
