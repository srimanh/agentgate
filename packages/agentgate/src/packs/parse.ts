/**
 * Command-line reading shared by every pack family (core, infra, AI-era)
 * so a parsing fix lands in all of them at once.
 * Lives apart from index.ts so packs can import it without a cycle.
 */
import { inlineScript, parseCommands, type SimpleCommand } from "../engine/shell.js";
import { COMMAND_SPECS, type CommandSpec } from "./commands.js";
import type { CommandMatcher, FlagSpec, ParsedCommand } from "./types.js";

/** Same cap as checkShell: deeper nesting is already reported as opaque. */
const MAX_DEPTH = 3;

/**
 * Option name without an attached `=value` (`--git-dir=.git` -> `--git-dir`,
 * `-destroy=true` -> `-destroy`). Go-flag tools (terraform, kubectl) accept
 * `=value` on single-dash options too, so both forms are stripped.
 */
const optName = (w: string): string => w.split("=")[0];

/**
 * GNU getopt_long semantics: `--rec` means `--recursive` when it is a prefix of
 * exactly one known long option. Ambiguous or unknown prefixes are left as typed.
 */
export function expandLong(flag: string, known: readonly string[]): string {
  const name = optName(flag);
  if (!name.startsWith("--") || name === "--" || known.includes(name)) return name;
  const hits = known.filter((k) => k.startsWith(name));
  return hits.length === 1 ? hits[0] : name;
}

/**
 * Read a simple command the way the tool would: lower-cased name (case-insensitive
 * filesystems run `RM` as `rm`), global options and their values skipped before the
 * subcommand, `--` ends options, long-option prefixes expanded.
 */
export function parseForMatch(words: string[], wantSub: boolean): ParsedCommand & { sub?: string } {
  const name = words[0].toLowerCase();
  const spec: CommandSpec = COMMAND_SPECS[name] ?? {};
  const globals = spec.globalOptsWithValue ?? [];
  const prefixes = spec.prefixWords ?? [];
  const raw: string[] = [];
  const args: string[] = [];
  let sub: string | undefined;
  let end = false;
  for (let i = 1; i < words.length; i++) {
    const w = words[i];
    if (!end && w === "--") end = true;
    else if (!end && w.startsWith("-") && w.length > 1) {
      raw.push(w);
      // A value-taking global option before the subcommand eats the next word.
      // `--opt=value` carries its own value; long prefixes expand (`--tok` -> `--token`).
      const takesValue = !w.includes("=") && globals.includes(expandLong(w, globals));
      if (wantSub && sub === undefined && takesValue) i++;
    } else if (wantSub && sub === undefined && prefixes.includes(w.toLowerCase())) continue;
    else if (wantSub && sub === undefined) sub = w;
    else args.push(w);
  }
  const known = (sub !== undefined ? spec.subcommands?.[sub] : undefined) ?? spec.longOptions ?? [];
  const flags = raw.map((f) => expandLong(f, known));
  return { words: [name, ...words.slice(1)], flags, args, sub };
}

/** `-r` also matches clustered short flags like `-rf`; longer flags match exactly (after expansion). */
export function hasFlag(flags: string[], spec: FlagSpec): boolean {
  return [spec].flat().some((f) => {
    if (flags.includes(f)) return true;
    return /^-[a-zA-Z]$/.test(f) && flags.some((w) => /^-[a-zA-Z]+$/.test(w) && w.includes(f[1]));
  });
}

export function commandMatches(m: CommandMatcher, c: SimpleCommand): boolean {
  if (c.words[0].toLowerCase() !== m.command) return false;
  const p = parseForMatch(c.words, m.subcommand !== undefined);
  if (m.subcommand !== undefined && p.sub !== m.subcommand) return false;
  if (m.flagsAll && !m.flagsAll.every((s) => hasFlag(p.flags, s))) return false;
  if (m.flagsAny && !m.flagsAny.some((s) => hasFlag(p.flags, s))) return false;
  if (m.argsRegex && !p.args.some((a) => m.argsRegex!.test(a))) return false;
  if (m.where && !m.where(p)) return false;
  return true;
}

/** Any simple command in the line (recursing into `bash -c`) matches. */
export function shellMatches(m: CommandMatcher, cmd: string, depth = 0): boolean {
  if (depth > MAX_DEPTH) return false;
  return parseCommands(cmd).some((c) => {
    if (commandMatches(m, c)) return true;
    const inner = inlineScript(c.words);
    return inner !== undefined && shellMatches(m, inner, depth + 1);
  });
}

/**
 * Text piped into each command's stdin: the arguments of the commands before it
 * in the same pipeline (`echo FLUSHALL | redis-cli` -> "FLUSHALL"). A DB CLI
 * executes stdin as statements, so rules must read it like an `--eval` script.
 */
export function withStdin(cmds: SimpleCommand[]): { c: SimpleCommand; stdin: string }[] {
  let upstream: string[] = [];
  return cmds.map((c) => {
    const stdin = c.piped ? upstream.join("\n") : "";
    upstream = c.piped ? [...upstream, c.words.slice(1).join(" ")] : [c.words.slice(1).join(" ")];
    return { c, stdin };
  });
}

/**
 * Like someCommand, but `pred` also gets the piped stdin text.
 */
export function someCommandStdin(
  cmd: string,
  pred: (c: SimpleCommand, stdin: string) => boolean,
  depth = 0,
): boolean {
  if (depth > MAX_DEPTH) return false;
  return withStdin(parseCommands(cmd)).some(({ c, stdin }) => {
    if (pred(c, stdin)) return true;
    const inner = inlineScript(c.words);
    return inner !== undefined && someCommandStdin(inner, pred, depth + 1);
  });
}

/**
 * Any simple command (recursing into `bash -c`) passes `pred`. For rules that
 * span several program names (`docker-compose` and `docker compose`).
 */
export function someCommand(cmd: string, pred: (c: SimpleCommand) => boolean, depth = 0): boolean {
  if (depth > MAX_DEPTH) return false;
  return parseCommands(cmd).some((c) => {
    if (pred(c)) return true;
    const inner = inlineScript(c.words);
    return inner !== undefined && someCommand(inner, pred, depth + 1);
  });
}
