/**
 * Helpers for infra packs whose rules span several program names (`terraform`
 * and `tofu`, `docker compose` and `docker-compose`) or two-level subcommands.
 */
import { parseForMatch, someCommand } from "./parse.js";
import type { MatchContext, ParsedCommand } from "./types.js";

/** Parsed command with its subcommand (first non-flag word after global options). */
export type Parsed = ParsedCommand & { sub?: string };

/**
 * Function matcher: some simple command (recursing into `bash -c`) is one of
 * `names` and passes `pred`. `--help`/`--version` never act, so they never fire.
 */
export const cmd =
  (names: readonly string[], pred: (p: Parsed) => boolean) =>
  ({ action }: MatchContext): boolean =>
    someCommand(action.input, (c) => {
      if (!names.includes(c.words[0].toLowerCase())) return false;
      const p = parseForMatch(c.words, true);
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
