/**
 * Small builders shared by the AI-era packs. Pure functions over the parsed
 * command line, so packs stay declarative data.
 */
import { inlineScript, parseCommands } from "../../engine/shell.js";
import { parseForMatch } from "../parse.js";
import type { MatchContext, PackRule, ParsedCommand } from "../types.js";

type Where = (p: AiParsed) => boolean;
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

/**
 * npm package names whose binary has a different name, so `npx firebase-tools ...`
 * is read as `firebase ...`. `neon` is neonctl's documented short binary.
 */
const PACKAGE_BIN: Record<string, string> = {
  "firebase-tools": "firebase",
  "@railway/cli": "railway",
  "@planetscale/cli": "pscale",
  neon: "neonctl",
};

/** Normalise a tool name: lower-case, drop `@version`, map package names to binaries. */
function toolName(w: string): string {
  const n = w.replace(/(.)@[^/]*$/, "$1").toLowerCase();
  return PACKAGE_BIN[n] ?? n;
}

/**
 * Python entry points that run another tool: `python -m pip` is pip, `uv pip` is pip.
 * Without this the pip/twine rules miss the form most docs recommend.
 */
function stripPython(w: string[]): string[] | undefined {
  const name = w[0]?.toLowerCase();
  if (/^python(3(\.\d+)?)?$/.test(name) && w[1] === "-m" && w[2]) return [w[2], ...w.slice(3)];
  if (name === "uv" && w[1] === "pip") return w.slice(1);
  return undefined;
}

/** Drop a package-runner prefix and its options, normalise the tool name. */
export function stripRunner(words: string[]): string[] {
  let w = stripPython(words) ?? words;
  const name = w[0]?.toLowerCase();
  if (name in RUNNERS) w = w.slice(1);
  else if (RUNNER_SUBS[name]?.includes(w[1])) w = w.slice(2);
  else return w.length ? [toolName(w[0]), ...w.slice(1)] : w;
  while (w.length && w[0].startsWith("-"))
    w = w.slice(1 + (w[0] === "--package" || w[0] === "-p" ? 1 : 0));
  // `npx supabase@1.2.3` -> `supabase`; `npx @scope/cli` keeps the scope.
  return w.length ? [toolName(w[0]), ...w.slice(1)] : w;
}

/** A parsed command plus its subcommand (global options and their values skipped). */
export type AiParsed = ParsedCommand & { sub?: string };

/** Parse with the shared matcher reader, so global options cannot pose as subcommands. */
export const toParsed = (words: string[]): AiParsed => parseForMatch(words, true);

/** Every simple command in a shell line, including inside `bash -c` and after runners. */
export function commandsIn(input: string, depth = 0): AiParsed[] {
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

/**
 * Non-flag words after the command: subcommand then args when parsed with the shared
 * reader (global option values already dropped), else every non-flag word.
 */
const plain = (p: AiParsed): string[] =>
  p.sub !== undefined ? [p.sub, ...p.args] : p.words.slice(1).filter((w) => !w.startsWith("-"));

/**
 * `path` words appear in order among the non-flag words. Order-only (not adjacency)
 * so global options like `aws --region x rds ...` cannot hide the subcommand.
 */
export function hasPath(p: AiParsed, path: readonly string[]): boolean {
  let i = 0;
  for (const w of plain(p)) if (i < path.length && w.toLowerCase() === path[i]) i++;
  return i === path.length;
}

/** The subcommand, lower-cased. */
export const sub = (p: AiParsed): string | undefined => plain(p)[0]?.toLowerCase();

/** Non-flag word right after the subcommand (`npm dist-tag add` -> `add`). */
export const sub2 = (p: AiParsed): string | undefined => plain(p)[1]?.toLowerCase();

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

/**
 * SQL text with comments and string/identifier literals blanked out and whitespace
 * collapsed, so an inline comment between DISABLE and ROW cannot hide the keywords,
 * while a quoted 'disable row level security' string does not match. Follows Postgres
 * lexing: line comments, nested block comments, '' escapes, "idents", $tag$ bodies.
 */
export function sqlCode(sql: string): string {
  const re =
    /--[^\n]*|\/\*|'(?:[^']|'')*'?|"(?:[^"]|"")*"?|\$([A-Za-z_]\w*)?\$[\s\S]*?(?:\$\1\$|$)/g;
  let out = "";
  let last = 0;
  for (let m = re.exec(sql); m; m = re.exec(sql)) {
    out += sql.slice(last, m.index) + " ";
    last = m[0] === "/*" ? skipBlockComment(sql, m.index) : m.index + m[0].length;
    re.lastIndex = last;
  }
  return (out + sql.slice(last)).replace(/\s+/g, " ");
}

/** End index of a (possibly nested) block comment starting at `i`; end of text if unclosed. */
function skipBlockComment(sql: string, i: number): number {
  let depth = 0;
  let j = i;
  while (j < sql.length - 1) {
    const pair = sql[j] + sql[j + 1];
    if (pair === "/*") depth++;
    else if (pair === "*/") depth--;
    j += pair === "/*" || pair === "*/" ? 2 : 1;
    if (depth === 0) return j;
  }
  return sql.length;
}
