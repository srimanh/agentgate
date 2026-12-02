/**
 * Claude Code adapter.
 *
 * Claude Code runs `agentgate hook` before every tool call (PreToolUse) and
 * passes the call as JSON on stdin. We map it to an Action, decide, report,
 * and reply with allow / ask / deny. See https://docs.claude.com/en/docs/claude-code/hooks
 */
import type { Action, Decision, Policy, Tool } from "../types.js";
import { decide } from "../engine/index.js";
import { isProductionTarget } from "../engine/targets.js";
import { loadPolicy } from "../policy.js";
import { sendEvent } from "./report.js";

/** Shape Claude Code sends to PreToolUse hooks on stdin. */
export interface HookInput {
  session_id?: string;
  tool_name?: string;
  tool_input?: Record<string, unknown>;
}

const str = (v: unknown): string => (typeof v === "string" ? v : "");

/**
 * Split a Claude Code MCP tool name `mcp__<server>__<tool>` into its parts.
 * Server names may contain dashes or single underscores; the first `__` after
 * the prefix separates server from tool. Returns null for non-MCP tools.
 */
export function parseMcpName(name: string): { server: string; tool: string } | null {
  const m = /^mcp__(.+?)__(.+)$/.exec(name);
  return m ? { server: m[1], tool: m[2] } : null;
}

/** MCP tools whose name says they run SQL. */
const SQL_TOOL = /query|sql|execute/i;

/** Map a Claude Code tool call to our Action. Returns null for tools we don't guard. */
export function toAction(h: HookInput, user = process.env.USER ?? "unknown"): Action | null {
  const name = h.tool_name ?? "";
  const ti = h.tool_input ?? {};
  const mcp = parseMcpName(name);
  let tool: Tool | null = null;
  let input = "";
  if (name === "Bash") [tool, input] = ["shell", str(ti.command)];
  else if (name === "WebFetch") [tool, input] = ["http", str(ti.url)];
  else if (mcp && SQL_TOOL.test(mcp.tool))
    [tool, input] = ["sql", str(ti.sql) || str(ti.query) || str(ti.statement)];
  else if (name === "Write" || name === "Edit") [tool, input] = ["file", str(ti.file_path)];
  if (!tool) return null;
  // ENG-5: the MCP server name is the target; production is decided by the policy, not the name.
  const target = mcp?.server ?? (str(ti.target) || undefined);
  return { tool, input, target, sessionId: h.session_id ?? "unknown", user };
}

/**
 * Best effort: find which production target a `psql` / `mysql` command talks to,
 * by looking for a target name as a host (`-h name`, `--host=name`) or inside a
 * connection URL (`postgres://u@name:5432/db`). Hosts are matched by name or by
 * the first DNS label (`main-db.internal` -> `main-db`). Limits: env vars
 * (PGHOST, DATABASE_URL), service files and IP addresses are not resolved.
 */
export function shellTarget(command: string, targets: string[]): string | undefined {
  if (!/\b(psql|mysql)\b/.test(command)) return undefined;
  const hosts = [
    ...command.matchAll(/(?:-h\s*|--host[=\s]+)([\w.-]+)/g),
    ...command.matchAll(/\w+:\/\/(?:[^@\s/]*@)?([\w.-]+)/g),
  ].map((m) => m[1].toLowerCase());
  return targets.find((t) => {
    const want = t.toLowerCase();
    return hosts.some((h) => h === want || h.split(".")[0] === want);
  });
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
): { action: Action | null; decision: Decision | null } {
  let input: HookInput;
  try {
    input = JSON.parse(raw || "{}") as HookInput;
  } catch {
    return { action: null, decision: failSafe("could not parse hook input") };
  }
  const action = toAction(input);
  const mcp = parseMcpName(input.tool_name ?? "");
  if (!action && !mcp) return { action: null, decision: null };
  try {
    const policy = load();
    if (!action) return { action: null, decision: unknownProdTool(mcp!.server, policy) };
    if (action.tool === "shell" && !action.target)
      action.target = shellTarget(action.input, policy.production_targets);
    return { action, decision: decide(action, policy) };
  } catch (e) {
    return { action, decision: failSafe((e as Error).message) };
  }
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

const failSafe = (why: string): Decision => ({
  decision: "ask",
  rule: "agentgate.error",
  reason: `AgentGate could not evaluate this action (${why}). Asking a human.`,
  risk: "medium",
});

export async function runHook(): Promise<void> {
  let raw = "";
  for await (const chunk of process.stdin) raw += String(chunk);
  const { action, decision } = evaluateHook(raw);
  if (!decision) return; // not a guarded tool: no output, Claude Code continues
  if (action) await sendEvent(action, decision).catch(() => undefined); // dashboard down must not break the agent
  process.stdout.write(JSON.stringify(toHookOutput(decision)));
}
