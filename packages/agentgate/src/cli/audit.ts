import { redactProviderCredentials } from "../engine/secrets.js";
import type { Action, Decision } from "../types.js";

const sanitize = (value: string, max: number) =>
  Array.from(redactProviderCredentials(value)).slice(0, max).join("");

/** Never take this label from action.target: only the adapter can verify provenance. */
export function safeTargetLabel(candidate?: string): string | undefined {
  return candidate &&
    /^[a-z\d][a-z\d._-]{0,79}$/i.test(candidate) &&
    sanitize(candidate, 80) === candidate
    ? candidate
    : undefined;
}

/** Slack shows at most 500 code points. Do not ask reviewers to approve hidden input. */
export function hasReviewableInput(action: Action): boolean {
  const input = action.input;
  return Boolean(input.trim()) && sanitize(input, 500) === input;
}

/** Shared privacy boundary for telemetry and reviewer notifications. */
export function auditFields(action: Action, decision: Decision, verifiedTarget?: string) {
  const target = safeTargetLabel(verifiedTarget);
  return {
    sessionId: sanitize(action.sessionId, 120),
    user: sanitize(action.user, 120),
    tool: action.tool,
    ...(target ? { target } : {}),
    input: sanitize(action.input, 4000),
    decision: decision.decision,
    rule: sanitize(decision.rule, 120),
    reason: sanitize(decision.reason, 300),
    risk: decision.risk,
  };
}
