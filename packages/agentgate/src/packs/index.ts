/**
 * Pack registry and evaluator. Pure: packs are static data, no IO.
 */
import type { Action, Decision, Policy } from "../types.js";
import { inlineScript, parseCommands, type SimpleCommand } from "../engine/shell.js";
import { corePack } from "./core.js";
import { AI_PACKS } from "./ai/index.js";
import { COMMAND_SPECS, type CommandSpec } from "./commands.js";
import type { CommandMatcher, FlagSpec, Pack, PackRule, ParsedCommand } from "./types.js";

export type * from "./types.js";

/** All shipped packs. */
export const PACKS: readonly Pack[] = [corePack, ...AI_PACKS];

/** Packs enabled when the policy has no `packs` key. */
export const DEFAULT_PACKS: readonly string[] = ["core"];

/** Same cap as checkShell: deeper nesting is already reported as opaque. */
const MAX_DEPTH = 3;

export const getPack = (id: string): Pack | undefined => PACKS.find((p) => p.id === id);

/** Enabled pack ids for a policy (types.ts is frozen, so `packs` is read as optional extra). */
export const enabledPacks = (policy: Policy): readonly string[] =>
  (policy as Policy & { packs?: string[] }).packs ?? DEFAULT_PACKS;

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
 * subcommand, `--` ends options, long-option prefixes expanded.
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
      if (wantSub && sub === undefined && globals.includes(w)) i++;
    } else if (wantSub && sub === undefined) sub = w;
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

function commandMatches(m: CommandMatcher, c: SimpleCommand): boolean {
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
function shellMatches(m: CommandMatcher, cmd: string, depth = 0): boolean {
  if (depth > MAX_DEPTH) return false;
  return parseCommands(cmd).some((c) => {
    if (commandMatches(m, c)) return true;
    const inner = inlineScript(c.words);
    return inner !== undefined && shellMatches(m, inner, depth + 1);
  });
}

/** Does this rule fire for this action? */
export function ruleMatches(rule: PackRule, a: Action): boolean {
  if (rule.tool !== a.tool) return false;
  if (typeof rule.match === "function") return rule.match({ action: a });
  return a.tool === "shell" && shellMatches(rule.match, a.input);
}

/** Result of a pack hit: the decision plus where it came from. */
export interface PackHit {
  decision: Decision;
  pack: Pack;
  rule: PackRule;
}

/** First matching rule, preferring block over ask across all enabled packs. */
export function findPackHit(a: Action, packIds: readonly string[]): PackHit | null {
  let ask: PackHit | null = null;
  const packs = packIds.map(getPack).filter((p): p is Pack => p !== undefined);
  for (const pack of packs) {
    for (const rule of pack.rules) {
      if (!ruleMatches(rule, a)) continue;
      const hit: PackHit = {
        pack,
        rule,
        decision: {
          decision: rule.decision,
          rule: `pack.${pack.id}.${rule.id}`,
          reason: rule.reason,
          risk: rule.risk,
        },
      };
      if (rule.decision === "block") return hit;
      ask ??= hit;
    }
  }
  return ask;
}

export const evaluatePacks = (a: Action, packIds: readonly string[]): Decision | null =>
  findPackHit(a, packIds)?.decision ?? null;

/** `agentgate packs list` output. */
export const formatPacksList = (): string =>
  PACKS.map(
    (p) => `${p.id}  ${p.rules.length} rule${p.rules.length === 1 ? "" : "s"}  ${p.description}`,
  ).join("\n");
