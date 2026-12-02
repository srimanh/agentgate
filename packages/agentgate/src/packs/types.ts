/**
 * Rule packs: rules expressed as data so coverage grows without engine changes.
 * A pack is a named list of rules; a policy enables packs by id.
 */
import type { Action, DecisionKind, Risk } from "../types.js";

/** Tools a pack rule can target. */
export type PackTool = "shell" | "sql" | "http";

/** A flag requirement: one flag, or any of several spellings (e.g. ["-r", "-R", "--recursive"]). */
export type FlagSpec = string | string[];

/**
 * Declarative shell matcher, evaluated against every simple command after the
 * tokenizer has split chains/newlines and stripped wrappers (sudo, env, paths).
 */
export interface CommandMatcher {
  /** Normalised command name, e.g. "rm". */
  command: string;
  /** First non-flag argument, e.g. "push" for git. */
  subcommand?: string;
  /** Every spec must be present. */
  flagsAll?: FlagSpec[];
  /** At least one spec must be present. */
  flagsAny?: FlagSpec[];
  /** Some non-flag argument (after the subcommand) must match. */
  argsRegex?: RegExp;
  /**
   * Extra predicate for shapes the fields above cannot express (order-sensitive
   * forms like `find -exec rm`, or OR across flags and args). Gets the parsed line.
   */
  where?: (p: ParsedCommand) => boolean;
}

/** A simple command as the matcher sees it. */
export interface ParsedCommand {
  /** All words, command name first (lower-cased). */
  words: string[];
  /** Flags with `=value` dropped and long-option prefixes expanded. */
  flags: string[];
  /** Non-flag arguments after the subcommand (global option values removed). */
  args: string[];
}

/** Context passed to function matchers. */
export interface MatchContext {
  action: Action;
}

export interface PackRule {
  id: string;
  tool: PackTool;
  match: CommandMatcher | ((ctx: MatchContext) => boolean);
  decision: Exclude<DecisionKind, "allow">;
  risk: Risk;
  reason: string;
  saferAlternative?: string;
  references?: string[];
  /** Must-block and must-allow inputs. Required: the test suite fails without them. */
  examples: { block: string[]; allow: string[] };
}

export interface Pack {
  id: string;
  description: string;
  rules: PackRule[];
}
