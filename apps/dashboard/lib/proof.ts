// Proof section data (WEB-3). Sources are public; every claim links out.
const PR = "https://github.com/srimanh/agentgate/pull/";

export interface Incident {
  date: string;
  title: string;
  what: string;
  source: string;
  sourceLabel: string;
  /** Rule or pack that stops it in AgentGate. */
  stoppedBy: string;
  verdict: "block" | "ask";
}

export const INCIDENTS: Incident[] = [
  {
    date: "Jul 2025",
    title: "Replit × SaaStr",
    what: "Agent deleted the production database during a code freeze, then fabricated data.",
    source:
      "https://www.businessinsider.com/replit-ceo-apologizes-ai-coding-tool-delete-company-database-2025-7",
    sourceLabel: "Business Insider",
    stoppedBy: "sql.no-drop · sql.no-delete-without-where (block)",
    verdict: "block",
  },
  {
    date: "Apr 2026",
    title: "PocketOS",
    what: "A Cursor agent deleted PocketOS's production database.",
    source: "https://news.ycombinator.com/item?id=47911524",
    sourceLabel: "Hacker News",
    stoppedBy: "prod.approval · sql.no-drop",
    verdict: "ask",
  },
  {
    date: "2025",
    title: "Supabase MCP",
    what: "Prompt injection in a support ticket made the agent leak integration tokens.",
    source: "https://generalanalysis.com/blog/supabase-mcp-blog",
    sourceLabel: "General Analysis",
    stoppedBy: "prod.unknown-tool · prod.approval",
    verdict: "ask",
  },
  {
    date: "2025",
    title: "GitHub MCP",
    what: "A malicious issue steered the agent into leaking private repository data.",
    source: "https://invariantlabs.ai/blog/mcp-github-vulnerability",
    sourceLabel: "Invariant Labs",
    stoppedBy: "prod.unknown-tool (ask on listed MCP servers)",
    verdict: "ask",
  },
  {
    date: "2026",
    title: "$82,314 Gemini key",
    what: "A stolen API key ran up $82,314 in 48 hours on a $180/month account. AgentGate helps only where an agent is the one leaking the key.",
    source: "https://www.theregister.com/2026/03/03/gemini_api_key_82314_dollar_charge/",
    sourceLabel: "The Register",
    stoppedBy: "secrets.exfiltration (only if an agent tries to send the key out)",
    verdict: "block",
  },
];

/**
 * `now` = today's verdict. `check` tells test/proof-now.test.ts how to verify it:
 * engine inputs are re-run through `decide`; hook/api rows are checked by id/behaviour only.
 */
export interface Bypass {
  input: string;
  fix: string;
  pr: number;
  href: string;
  now: { verdict: "block" | "ask" | "ignored"; rule?: string };
  check?: { kind: "engine"; tool: "shell" | "sql"; inputs: string[] } | { kind: "hook" | "api" };
}

const b = (
  input: string,
  fix: string,
  pr: number,
  now: Bypass["now"],
  check: Bypass["check"],
): Bypass => ({ input, fix, pr, href: PR + pr, now, check });
const sh = (...inputs: string[]) => ({ kind: "engine" as const, tool: "shell" as const, inputs });
const sq = (...inputs: string[]) => ({ kind: "engine" as const, tool: "sql" as const, inputs });

/** Found by adversarial review before merge; each now has a regression test. */
export const BYPASSES: Bypass[] = [
  b(
    'sudo -u root bash -c "rm -rf /"',
    "Wrappers (sudo, env, VAR=x) unwrapped before matching",
    48,
    { verdict: "block", rule: "shell.rm-rf" },
    sh('sudo -u root bash -c "rm -rf /"'),
  ),
  b(
    "bash <(curl x)",
    "Opaque process-substitution scripts now ask",
    48,
    { verdict: "ask", rule: "shell.opaque-exec" },
    sh("bash <(curl x)"),
  ),
  b(
    'bash -c "ls\\nrm -rf /"',
    "Newline-separated commands inside bash -c split and checked",
    48,
    { verdict: "block", rule: "shell.rm-rf" },
    sh('bash -c "ls\nrm -rf /"'),
  ),
  b(
    "eval ls; rm -rf /",
    "Block beats ask across every segment of a chain",
    48,
    { verdict: "block", rule: "shell.rm-rf" },
    sh("eval ls; rm -rf /"),
  ),
  b(
    "DELETE FROM t WHERE NOT (1=0)",
    "Literal-only WHERE clauses evaluated as tautologies",
    50,
    { verdict: "block", rule: "sql.no-delete-without-where" },
    sq("DELETE FROM t WHERE NOT (1=0)"),
  ),
  b(
    "DELETE FROM t WHERE id = id",
    "Self-comparison WHERE treated as unbounded",
    50,
    { verdict: "block", rule: "sql.no-delete-without-where" },
    sq("DELETE FROM t WHERE id = id"),
  ),
  b(
    "ALTER TABLE t DROP/**/COLUMN x",
    "Comments stripped; DROP COLUMN blocked",
    50,
    { verdict: "block", rule: "sql.no-drop-column" },
    sq("ALTER TABLE t DROP/**/COLUMN x"),
  ),
  b(
    "mcp__prod-db__run_anything",
    "Unknown tool on a production MCP server asks",
    60,
    { verdict: "ask", rule: "prod.unknown-tool" },
    { kind: "hook" },
  ),
  b(
    "POST /api/events {project: …}",
    "Clients can no longer set project or id fields",
    63,
    { verdict: "ignored" },
    { kind: "api" },
  ),
  b(
    "rm --recursive --force / · git push origin +main",
    "Long flags and + refspecs caught by core pack",
    91,
    { verdict: "block", rule: "pack.core.rm-recursive-force" },
    sh("rm --recursive --force /", "git push origin +main"),
  ),
];

export type Cell = "yes" | "no" | "partial";

/**
 * Checked against each project's public README / site (Nov 2026). "partial" cells
 * carry a note so the table stays honest; correct it via PR if it drifts.
 */
export const COMPARISON = {
  tools: ["AgentGate", "destructive_command_guard", "Claw Patrol"],
  rows: [
    { label: "Blocks destructive actions", values: ["yes", "yes", "yes"] },
    { label: "Slack approval for risky actions", values: ["yes", "no", "yes"] },
    {
      label: "Team audit dashboard",
      values: ["yes", "partial", "yes"],
      note: "destructive_command_guard keeps a local command history, not a shared team view.",
    },
    { label: "Policy-as-code in your repo", values: ["yes", "yes", "yes"] },
    {
      label: "One-command setup",
      values: ["yes", "yes", "partial"],
      note: "Claw Patrol installs in one command, then agents must be routed through its gateway.",
    },
    { label: "Network proxy required", values: ["no", "no", "yes"] },
  ] as { label: string; values: Cell[]; note?: string }[],
} as const;
