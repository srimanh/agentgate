import { redactProviderCredentials } from "../engine/secrets.js";
import type { Action, Decision } from "../types.js";

/** Shared privacy boundary for telemetry and reviewer notifications. */
export function auditFields(action: Action, decision: Decision) {
  const sanitize = (value: string, max: number) =>
    Array.from(redactProviderCredentials(value)).slice(0, max).join("");
  // Target is tool-supplied; do not forward it until it has trusted provenance.
  return {
    sessionId: sanitize(action.sessionId, 120),
    user: sanitize(action.user, 120),
    tool: action.tool,
    input: sanitize(action.input, 4000),
    decision: decision.decision,
    rule: sanitize(decision.rule, 120),
    reason: sanitize(decision.reason, 300),
    risk: decision.risk,
  };
}
