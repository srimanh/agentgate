/**
 * Pack registry and evaluator. Pure: packs are static data, no IO.
 */
import type { Action, Decision, Policy } from "../types.js";
import { corePack } from "./core.js";
import { AI_PACKS } from "./ai/index.js";
import { INFRA_PACKS } from "./infra.js";
import { shellMatches } from "./parse.js";
import type { Pack, PackRule } from "./types.js";

export type * from "./types.js";
export { expandLong, parseForMatch, hasFlag } from "./parse.js";

/** All shipped packs. */
export const PACKS: readonly Pack[] = [corePack, ...INFRA_PACKS, ...AI_PACKS];

/** Packs enabled when the policy has no `packs` key. */
export const DEFAULT_PACKS: readonly string[] = ["core"];

/**
 * Named bundles a policy can list in `packs` instead of single ids.
 * `recommended` = every shipped pack, computed so new packs join automatically.
 */
export const PACK_PRESETS: Readonly<Record<string, readonly string[]>> = {
  recommended: PACKS.map((p) => p.id),
};

/** Expand presets in place, keeping first-seen order and dropping duplicates. */
export const resolvePackIds = (ids: readonly string[]): string[] => [
  ...new Set(ids.flatMap((id) => PACK_PRESETS[id] ?? [id])),
];

export const getPack = (id: string): Pack | undefined => PACKS.find((p) => p.id === id);

/** Enabled pack ids for a policy (types.ts is frozen, so `packs` is read as optional extra). */
export const enabledPacks = (policy: Policy): readonly string[] =>
  resolvePackIds((policy as Policy & { packs?: string[] }).packs ?? DEFAULT_PACKS);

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
