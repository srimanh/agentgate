/**
 * Pack registry and evaluator. Pure: packs are static data, no IO.
 */
import type { Action, Decision, Policy } from "../types.js";
import { inlineScript, parseCommands, type SimpleCommand } from "../engine/shell.js";
import { corePack } from "./core.js";
import type { CommandMatcher, FlagSpec, Pack, PackRule } from "./types.js";

export type * from "./types.js";

/** All shipped packs. */
export const PACKS: readonly Pack[] = [corePack];

/** Packs enabled when the policy has no `packs` key. */
export const DEFAULT_PACKS: readonly string[] = ["core"];

/** Same cap as checkShell: deeper nesting is already reported as opaque. */
const MAX_DEPTH = 3;

export const getPack = (id: string): Pack | undefined => PACKS.find((p) => p.id === id);

/** Enabled pack ids for a policy (types.ts is frozen, so `packs` is read as optional extra). */
export const enabledPacks = (policy: Policy): readonly string[] =>
  (policy as Policy & { packs?: string[] }).packs ?? DEFAULT_PACKS;

/** Flags and plain args, honouring `--` (everything after it is an argument). */
function splitArgs(words: string[]): { flags: string[]; args: string[] } {
  const flags: string[] = [];
  const args: string[] = [];
  let end = false;
  for (const w of words.slice(1)) {
    if (!end && w === "--") end = true;
    else if (!end && w.startsWith("-") && w.length > 1) flags.push(w);
    else args.push(w);
  }
  return { flags, args };
}

/** `-r` also matches clustered short flags like `-rf`; longer flags match exactly. */
function hasFlag(flags: string[], spec: FlagSpec): boolean {
  return [spec].flat().some((f) => {
    if (flags.includes(f)) return true;
    return /^-[a-zA-Z]$/.test(f) && flags.some((w) => /^-[a-zA-Z]+$/.test(w) && w.includes(f[1]));
  });
}

function commandMatches(m: CommandMatcher, c: SimpleCommand): boolean {
  if (c.words[0] !== m.command) return false;
  const { flags, args } = splitArgs(c.words);
  let rest = args;
  if (m.subcommand !== undefined) {
    if (args[0] !== m.subcommand) return false;
    rest = args.slice(1);
  }
  if (m.flagsAll && !m.flagsAll.every((s) => hasFlag(flags, s))) return false;
  if (m.flagsAny && !m.flagsAny.some((s) => hasFlag(flags, s))) return false;
  if (m.argsRegex && !rest.some((a) => m.argsRegex!.test(a))) return false;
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
  for (const id of packIds) {
    const pack = getPack(id);
    for (const rule of pack?.rules ?? []) {
      if (!ruleMatches(rule, a)) continue;
      const hit: PackHit = {
        pack: pack!,
        rule,
        decision: {
          decision: rule.decision,
          rule: `pack.${pack!.id}.${rule.id}`,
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
