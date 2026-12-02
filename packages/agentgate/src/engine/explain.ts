/**
 * Explain a decision: which pack/rule fired and what to do instead.
 * Kept outside Decision so the frozen contract in types.ts stays unchanged.
 */
import type { Action, Decision, Policy } from "../types.js";
import { decide } from "./index.js";
import { enabledPacks, findPackHit } from "../packs/index.js";

export interface Explanation {
  decision: Decision;
  /** Pack id when a pack rule decided. */
  pack?: string;
  /** Pack rule id, or the built-in rule id. */
  rule: string;
  reason: string;
  saferAlternative?: string;
}

export function explainAction(
  a: Action,
  policy: Policy,
  budgetStore?: Map<string, number>,
): Explanation {
  const decision = decide(a, policy, budgetStore);
  const base = { decision, rule: decision.rule, reason: decision.reason };
  if (!decision.rule.startsWith("pack.")) return base;
  const hit = findPackHit(a, enabledPacks(policy));
  if (!hit || hit.decision.rule !== decision.rule) return base;
  return {
    ...base,
    pack: hit.pack.id,
    rule: hit.rule.id,
    saferAlternative: hit.rule.saferAlternative,
  };
}
