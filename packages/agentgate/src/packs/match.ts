/**
 * Helpers for infra packs whose rules span several program names (`terraform`
 * and `tofu`, `docker compose` and `docker-compose`) or two-level subcommands.
 */
import { parseForMatch, someCommandStdin } from "./parse.js";
import type { MatchContext, ParsedCommand } from "./types.js";

/**
 * Parsed command with its subcommand (first non-flag word after global options)
 * and the text piped into its stdin ("" when not piped).
 */
export type Parsed = ParsedCommand & { sub?: string; stdin: string };

/**
 * Function matcher: some simple command (recursing into `bash -c`) is one of
 * `names` and passes `pred`. `--help`/`--version` never act, so they never fire.
 */
export const cmd =
  (names: readonly string[], pred: (p: Parsed) => boolean) =>
  ({ action }: MatchContext): boolean =>
    someCommandStdin(action.input, (c, stdin) => {
      if (!names.includes(c.words[0].toLowerCase())) return false;
      const p = { ...parseForMatch(c.words, true), stdin };
      if (p.flags.includes("--help") || p.flags.includes("--version")) return false;
      return pred(p);
    });

/** Any flag in `names` present (exact, after `=value` is dropped). */
export const flag = (p: Parsed, ...names: string[]): boolean =>
  p.flags.some((f) => names.includes(f));

/** Short flag letter present, alone or clustered (`-f` in `-fdx`). */
export const short = (p: Parsed, letter: string): boolean =>
  p.flags.some((f) => /^-[a-zA-Z]+$/.test(f) && f.includes(letter));

/** First argument after the subcommand, lower-cased (e.g. `rm` in `aws s3 rm`). */
export const op = (p: Parsed): string => (p.args[0] ?? "").toLowerCase();

/**
 * Boolean flag set to true: `-destroy`, `--destroy`, `-destroy=true`. An explicit
 * `=false`/`=0` turns it off (Go flag semantics), so it does not count.
 */
export const boolFlag = (p: Parsed, name: string): boolean =>
  p.words.some((w) => {
    const m = new RegExp(`^--?${name}(?:=(.*))?$`).exec(w);
    return m !== null && !/^(false|0)$/i.test(m[1] ?? "");
  });
