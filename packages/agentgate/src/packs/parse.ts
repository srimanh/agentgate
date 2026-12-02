/**
 * Shared command-line reader used by every pack family (core matchers and the
 * AI-era function matchers), so a parsing fix lands in both at once.
 */
import { COMMAND_SPECS, type CommandSpec } from "./commands.js";
import type { ParsedCommand } from "./types.js";

/** Option name without an attached `=value` (`--git-dir=.git` -> `--git-dir`). */
const optName = (w: string): string => (w.startsWith("--") ? w.split("=")[0] : w);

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
 * subcommand (`--opt=value` carries its own value; long prefixes expand), `--` ends
 * options, long-option prefixes expanded.
 */
export function parseForMatch(words: string[], wantSub: boolean): ParsedCommand & { sub?: string } {
  const name = words[0].toLowerCase();
  const spec: CommandSpec = COMMAND_SPECS[name] ?? {};
  const globals = spec.globalOptsWithValue ?? [];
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
      const takesValue = !w.includes("=") && globals.includes(expandLong(w, globals));
      if (wantSub && sub === undefined && takesValue) i++;
    } else if (wantSub && sub === undefined) sub = w;
    else args.push(w);
  }
  const known = (sub !== undefined ? spec.subcommands?.[sub] : undefined) ?? spec.longOptions ?? [];
  const flags = raw.map((f) => expandLong(f, known));
  return { words: [name, ...words.slice(1)], flags, args, sub };
}
