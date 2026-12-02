/**
 * API-1: validation for decision events posted by the CLI.
 * Pure (no IO) so it can be unit-tested; the route handles auth and storage.
 * Only known keys are copied, so clients cannot set id, project or ai_explanation.
 */

export const TOOLS = ["sql", "shell", "http", "file"] as const;
export const DECISIONS = ["allow", "ask", "block"] as const;
export const RISKS = ["low", "medium", "high"] as const;
export const MAX_INPUT = 4000;
export const MAX_SHORT = 200;
export const MAX_TEXT = 1000;

/**
 * Make a string safe to store: drop NUL (Postgres text rejects it, which would
 * lose the audit row) and truncate by code point so we never split a surrogate pair.
 */
export function clean(v: string, max: number): string {
  const noNul = v.replace(/\u0000/g, "\uFFFD");
  const chars = Array.from(noNul);
  return chars.length > max ? chars.slice(0, max).join("") : noNul;
}

/** Row shape of the `events` table (DB column names). */
export interface EventRow {
  project: string;
  session_id: string;
  user: string;
  tool: (typeof TOOLS)[number];
  input: string;
  target: string | null;
  decision: (typeof DECISIONS)[number];
  rule: string;
  reason: string;
  risk: (typeof RISKS)[number];
}

export type ParseResult = { ok: true; row: EventRow } | { ok: false; errors: string[] };

type Obj = Record<string, unknown>;

function oneOf<T extends string>(b: Obj, key: string, allowed: readonly T[], errors: string[]): T {
  const v = b[key];
  if (typeof v !== "string" || !(allowed as readonly string[]).includes(v))
    errors.push(`${key} must be one of ${allowed.join("|")}`);
  return v as T;
}

function str(b: Obj, key: string, errors: string[], max?: number): string {
  const v = b[key];
  if (typeof v !== "string") errors.push(`${key} must be a string`);
  else if (max !== undefined && (v.length === 0 || v.length > max))
    errors.push(`${key} must be 1-${max} chars`);
  return v as string;
}

/** Validate an untrusted body and map camelCase fields to `events` columns. */
export function parseEvent(body: unknown, project: string): ParseResult {
  if (typeof body !== "object" || body === null || Array.isArray(body))
    return { ok: false, errors: ["body must be a JSON object"] };
  const b = body as Obj;
  const errors: string[] = [];
  const tool = oneOf(b, "tool", TOOLS, errors);
  const decision = oneOf(b, "decision", DECISIONS, errors);
  const risk = oneOf(b, "risk", RISKS, errors);
  const rule = str(b, "rule", errors, MAX_SHORT);
  const reason = str(b, "reason", errors, MAX_TEXT);
  const input = str(b, "input", errors);
  const sessionId = str(b, "sessionId", errors, MAX_SHORT);
  const user = str(b, "user", errors, MAX_SHORT);
  if (b.target !== undefined && b.target !== null && typeof b.target !== "string")
    errors.push("target must be a string when present");
  else if (typeof b.target === "string" && b.target.length > MAX_SHORT)
    errors.push(`target must be at most ${MAX_SHORT} chars`);
  if (errors.length) return { ok: false, errors };
  return {
    ok: true,
    row: {
      project,
      session_id: clean(sessionId, MAX_SHORT),
      user: clean(user, MAX_SHORT),
      tool,
      input: clean(input, MAX_INPUT),
      target: typeof b.target === "string" ? clean(b.target, MAX_SHORT) : null,
      decision,
      rule: clean(rule, MAX_SHORT),
      reason: clean(reason, MAX_TEXT),
      risk,
    },
  };
}
