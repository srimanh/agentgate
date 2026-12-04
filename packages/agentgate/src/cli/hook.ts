/**
 * Claude Code adapter.
 *
 * Claude Code runs `agentgate hook` before every tool call (PreToolUse) and
 * passes the call as JSON on stdin. We map it to an Action, decide, report,
 * and reply with allow / ask / deny. See https://docs.claude.com/en/docs/claude-code/hooks
 */
import type { Action, Decision, Policy, Tool } from "../types.js";
import { decide } from "../engine/index.js";
import { explainDecision } from "../engine/explain.js";
import { isProductionTarget } from "../engine/targets.js";
import { loadPolicy } from "../policy.js";
import { hasApprovalApiUrl, resolveApproval } from "./approval.js";
import { formatExplanation } from "./explain.js";
import { sendEvent } from "./report.js";
import { hasReviewableInput, safeTargetLabel } from "./audit.js";

/** Shape Claude Code sends to PreToolUse hooks on stdin. */
export interface HookInput {
  session_id?: string;
  tool_name?: string;
  tool_input?: Record<string, unknown>;
}

const str = (v: unknown): string => (typeof v === "string" ? v : "");

/**
 * Split a Claude Code MCP tool name `mcp__<server>__<tool>` into its parts.
 * Server names may themselves contain `__`, so configured production targets
 * are tried first (longest prefix wins, case-insensitive); otherwise the first
 * `__` after the prefix separates server from tool. Returns null for non-MCP tools.
 */
export function parseMcpName(
  name: string,
  targets: string[] = [],
): { server: string; tool: string } | null {
  const lower = name.toLowerCase();
  const hit = [...targets]
    .sort((x, y) => y.length - x.length)
    .find((t) => lower.startsWith(`mcp__${t.toLowerCase()}__`) && name.length > t.length + 7);
  if (hit) return { server: hit, tool: name.slice(hit.length + 7) };
  const m = /^mcp__(.+?)__(.+)$/i.exec(name);
  return m ? { server: m[1], tool: m[2] } : null;
}

/** MCP tool names, server names and input keys that say "this runs SQL". */
const SQL_TOOL = /query|sql|execute|migration|migrate/i;
const SQL_SERVER = /postgres|supabase|mysql|sqlite|db/i;
const SQL_KEYS = ["sql", "query", "statement", "statements", "command", "q", "body"];

/** True if `ti` has a key we read SQL from (even if empty). */
const hasSqlKey = (ti: Record<string, unknown>) => SQL_KEYS.some((k) => k in ti);

/**
 * Every SQL-ish string in a tool input: values of known keys, string items of
 * arrays, and one level of nesting (`{params: {sql}}`). All are checked, not just
 * the first, so `{sql: "SELECT 1", query: "DROP ..."}` cannot hide the DROP.
 */
export function sqlInputs(ti: Record<string, unknown>, depth = 0): string[] {
  const out: string[] = [];
  for (const [k, v] of Object.entries(ti)) {
    const known = SQL_KEYS.includes(k.toLowerCase());
    const items = Array.isArray(v) ? v : [v];
    for (const item of items) {
      if (known && typeof item === "string" && item.trim()) out.push(item);
      else if (depth === 0 && item && typeof item === "object" && !Array.isArray(item))
        out.push(...sqlInputs(item as Record<string, unknown>, 1));
    }
  }
  return out;
}

const isSqlTool = (mcp: { server: string; tool: string }, ti: Record<string, unknown>) =>
  SQL_TOOL.test(mcp.tool) || SQL_SERVER.test(mcp.server) || hasSqlKey(ti);

/** A guarded action plus the MCP server it came from (for unknown-tool checks). */
export interface Resolved {
  action: Action | null;
  server?: string;
}

/**
 * Map a Claude Code tool call to our Action, resolving the target once against
 * the configured production targets. Action is null for tools we don't guard.
 */
export function resolve(h: HookInput, targets: string[] = [], user = currentUser()): Resolved {
  const name = h.tool_name ?? "";
  const ti = h.tool_input ?? {};
  const mcp = parseMcpName(name, targets);
  let tool: Tool | null = null;
  let input = "";
  if (name === "Bash") [tool, input] = ["shell", str(ti.command)];
  else if (name === "WebFetch") [tool, input] = ["http", str(ti.url)];
  else if (mcp && isSqlTool(mcp, ti)) [tool, input] = ["sql", sqlInputs(ti).join(";\n")];
  else if (name === "Write" || name === "Edit") [tool, input] = ["file", str(ti.file_path)];
  if (!tool) return { action: null, server: mcp?.server };
  // ENG-5: the MCP server name is the target; production is decided by the policy, not the name.
  const inferredTarget = tool === "shell" ? shellTarget(input, targets) : undefined;
  const target = mcp?.server ?? inferredTarget ?? (str(ti.target) || undefined);
  return {
    action: { tool, input, target, sessionId: h.session_id ?? "unknown", user },
    server: mcp?.server,
  };
}

const currentUser = () => process.env.USER ?? "unknown";

/** Back-compat wrapper: Action for a tool call (no production targets known). */
export function toAction(h: HookInput, user = currentUser()): Action | null {
  return resolve(h, [], user).action;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Best effort: find which production target a `psql` / `mysql` / `pg_dump` /
 * `pg_restore` command talks to. Any target name appearing as a whole word
 * (bounded by start/end, whitespace, quotes, `=`, `@`, `/`, `:` or `.`) counts:
 * `-h 'name'`, `--host=name`, `host=name`, `PGHOST=name`, `postgres://u@name.internal/db`.
 * Over-matching only asks more (fail safe). Env vars set elsewhere, service files
 * and IP addresses are not resolved.
 */
export function shellTarget(command: string, targets: string[]): string | undefined {
  if (!/\b(psql|mysql|pg_dump|pg_restore)\b/.test(command)) return undefined;
  return targets.find((t) =>
    new RegExp(`(^|[\\s'"=@/:])${escapeRe(t)}(?=$|[\\s'"/:.;])`, "i").test(command),
  );
}

/** Claude Code PreToolUse output format. */
export function toHookOutput(d: Decision) {
  const map = { allow: "allow", ask: "ask", block: "deny" } as const;
  return {
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: map[d.decision],
      permissionDecisionReason: `AgentGate [${d.rule}]: ${d.reason}`,
    },
  };
}

/**
 * Pure core of the hook, easy to test. Fails SAFE: any internal error
 * (bad JSON, broken policy) returns "ask" so a human decides. Never silently allow.
 */
export function evaluateHook(
  raw: string,
  load = loadPolicy,
): {
  action: Action | null;
  decision: Decision | null;
  approvalTimeoutSeconds?: number;
  verifiedTarget?: string;
  remoteSchema?: boolean;
} {
  let input: HookInput;
  try {
    input = JSON.parse(raw || "{}") as HookInput;
  } catch {
    return { action: null, decision: failSafe("could not parse hook input") };
  }
  const name = input.tool_name ?? "";
  // Cheap pre-check so an unguarded tool never needs the policy.
  if (!/^mcp__/i.test(name) && !toAction(input)) return { action: null, decision: null };
  let action: Action | null = null;
  try {
    const policy = load();
    const r = resolve(input, policy.production_targets);
    action = r.action;
    if (!action) return { action: null, decision: unknownProdTool(r.server ?? "", policy) };
    const approvalTimeoutSeconds = policy.approval.timeout_seconds;
    // Only a registered MCP server identity matched to configuration qualifies.
    // Shell heuristics and tool_input.target are hints, not verified destinations.
    const verifiedTarget = safeTargetLabel(
      r.server
        ? policy.production_targets.find(
            (target) => target.toLowerCase() === r.server?.toLowerCase(),
          )
        : undefined,
    );
    const tool = parseMcpName(name, policy.production_targets)?.tool;
    const ti = input.tool_input;
    // Only the single-string query contract is eligible for remote approval.
    // Extra arguments may change the destination or execution mode.
    const remoteSchema =
      tool === "query" &&
      ti !== undefined &&
      Object.keys(ti).length === 1 &&
      typeof ti.sql === "string";
    if (action.tool === "sql") {
      return {
        action,
        decision: decideSql(action, input, policy),
        approvalTimeoutSeconds,
        verifiedTarget,
        remoteSchema,
      };
    }
    return {
      action,
      decision: decide(action, policy),
      approvalTimeoutSeconds,
      verifiedTarget,
      remoteSchema,
    };
  } catch {
    return { action, decision: failSafe("policy or action evaluation failed") };
  }
}

const RANK = { allow: 0, ask: 1, block: 2 } as const;

/**
 * SQL tools: decide every extracted statement and keep the strictest result
 * (block > ask > allow). On production, input we cannot read asks (ADR 0002).
 */
function decideSql(action: Action, h: HookInput, policy: Policy): Decision {
  const inputs = sqlInputs(h.tool_input ?? {});
  if (inputs.length === 0 && isProductionTarget(action.target, policy))
    return {
      decision: "ask",
      rule: "prod.unreadable-input",
      reason: `No SQL found in input for production target "${action.target}"`,
      risk: "medium",
    };
  return (inputs.length ? inputs : [""])
    .map((input) => decide({ ...action, input }, policy))
    .reduce((a, b) =>
      RANK[b.decision] > RANK[a.decision] || (a.decision === "ask" && b.rule === "sql.unparsed")
        ? b
        : a,
    );
}

/**
 * Fail safe for MCP tools we cannot classify: on a production server an
 * unknown action needs a human; elsewhere we stay out of the way (no decision).
 */
function unknownProdTool(server: string, policy: Policy): Decision | null {
  if (!isProductionTarget(server, policy)) return null;
  return {
    decision: "ask",
    rule: "prod.unknown-tool",
    reason: `Unrecognised tool on production target "${server}"`,
    risk: "medium",
  };
}

// Remote approval can turn an ask into allow. Opt in only recognized SQL asks.
const REMOTE_SQL_ASK_RULES = new Set(["prod.approval", "sql.drop-index-prod"]);

const failSafe = (why: string): Decision => ({
  decision: "ask",
  rule: "agentgate.error",
  reason: `AgentGate could not evaluate this action (${why}). Asking a human.`,
  risk: "medium",
});

const cleanStderrText = (s: string): string =>
  Array.from(s)
    .map((ch) => {
      const code = ch.charCodeAt(0);
      return code < 0x20 || code === 0x7f ? " " : ch;
    })
    .join("");

/** Format a blocked hook decision for human-readable stderr (panel on TTY, plain text otherwise). */
export function formatDenial(d: Decision, opts: { color: boolean; panel: boolean }): string {
  const explanation = explainDecision({
    ...d,
    rule: cleanStderrText(d.rule),
    reason: cleanStderrText(d.reason),
  });
  if (explanation.saferAlternative) {
    explanation.saferAlternative = cleanStderrText(explanation.saferAlternative);
  }
  return formatExplanation(explanation, opts);
}

function writeDenialStderr(d: Decision, stderrIsTTY: boolean): void {
  if (d.decision !== "block") return;
  const color = stderrIsTTY && !process.env.NO_COLOR;
  process.stderr.write(`${formatDenial(d, { color, panel: stderrIsTTY })}\n`);
}

export async function runHook(
  resolveRemoteApproval: typeof resolveApproval = resolveApproval,
  reportEvent: typeof sendEvent = sendEvent,
  options: { stderrIsTTY?: boolean } = {},
): Promise<void> {
  const stderrIsTTY = options.stderrIsTTY ?? process.stderr.isTTY === true;
  let raw = "";
  for await (const chunk of process.stdin) raw += String(chunk);
  const {
    action,
    decision: evaluated,
    approvalTimeoutSeconds,
    verifiedTarget,
    remoteSchema,
  } = evaluateHook(raw);
  if (!evaluated) return;
  // Only known SQL approval cases have both a destination and a reviewable action.
  // An opaque shell/SQL decision or session-risk signal stays with the local human.
  const remoteRule = evaluated.rule === "prod.approval" || evaluated.rule === "sql.drop-index-prod";
  const targetNeedsLocalReview = remoteRule && !verifiedTarget;
  const unreviewable = remoteRule && action && (!remoteSchema || !hasReviewableInput(action));
  const reviewReason = targetNeedsLocalReview
    ? "Destination is not verified. Review this action locally before allowing it."
    : unreviewable
      ? "The full action cannot be shown to a remote reviewer. Review it locally before allowing it."
      : undefined;
  const decision =
    evaluated.decision === "ask" && reviewReason
      ? { ...evaluated, reason: reviewReason }
      : evaluated;

  if (
    action?.tool === "sql" &&
    decision.decision === "ask" &&
    REMOTE_SQL_ASK_RULES.has(decision.rule) &&
    !reviewReason &&
    hasApprovalApiUrl()
  ) {
    // POST /api/approvals already stores the audit event; skip sendEvent to prevent duplicates.
    let finalDecision = decision;
    try {
      finalDecision = await resolveRemoteApproval(action, decision, {
        policyTimeoutSeconds: approvalTimeoutSeconds,
        verifiedTarget,
      });
    } catch {
      process.stderr.write("[agentgate] approval resolution error; asking locally\n");
    }
    process.stdout.write(JSON.stringify(toHookOutput(finalDecision)));
    writeDenialStderr(finalDecision, stderrIsTTY);
    return;
  }

  // Emit the decision before telemetry so stdout readers are never stalled by dashboard latency.
  process.stdout.write(JSON.stringify(toHookOutput(decision)));
  writeDenialStderr(decision, stderrIsTTY);
  if (action) await reportEvent(action, decision, verifiedTarget).catch(() => undefined); // dashboard down must not break the agent
}
