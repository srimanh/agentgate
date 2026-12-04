/**
 * Loop breaker.
 *
 * Counts identical actions per session and blocks once `rules.budget.max_repeats`
 * is exceeded. The engine defaults to memory; the CLI hook injects a counter
 * backed by a local file so separate invocations share a budget.
 */
import type { Action, Decision, Policy } from "../types.js";

export type LoopCounter = (a: Action) => number;
const seen = new Map<string, number>();

function increment(a: Action, store: Map<string, number>): number {
  const key = JSON.stringify([a.sessionId, a.tool, a.target ?? null, a.input]);
  const n = (store.get(key) ?? 0) + 1;
  store.set(key, n);
  return n;
}

/** ENG-7: stop a session repeating the same action too many times. */
export function checkBudget(
  a: Action,
  policy: Policy,
  store: Map<string, number> | LoopCounter = seen,
): Decision | null {
  let n: number;
  try {
    n = typeof store === "function" ? store(a) : increment(a, store);
  } catch {
    return {
      decision: "ask",
      rule: "budget.state-error",
      reason: "Could not update the local loop counter. Check .agentgate state before retrying.",
      risk: "medium",
    };
  }
  if (n > policy.rules.budget.max_repeats)
    return {
      decision: "block",
      rule: "budget.loop",
      reason: `Same action repeated ${n} times`,
      risk: "medium",
    };
  return null;
}
