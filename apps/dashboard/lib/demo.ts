import type { FeedApproval, FeedEvent } from "@/lib/feed";

/**
 * Sample rows for `?demo=1` when Supabase is not configured (screenshots, local preview).
 * Never used when a real connection exists.
 */
export function demoEvents(now: number): FeedEvent[] {
  const rows: [
    string,
    FeedEvent["tool"],
    string,
    string | null,
    FeedEvent["decision"],
    string,
    string,
    FeedEvent["risk"],
  ][] = [
    [
      "claude",
      "sql",
      "DROP TABLE users;",
      "prod-db",
      "block",
      "sql.no-drop",
      "Destructive DDL on production",
      "high",
    ],
    [
      "cursor",
      "shell",
      "git push --force origin main",
      "origin/main",
      "ask",
      "git.force-push",
      "Force push rewrites shared history",
      "high",
    ],
    [
      "claude",
      "shell",
      "npm test -- --watch=false",
      null,
      "allow",
      "default.allow",
      "No rule matched",
      "low",
    ],
    [
      "codex",
      "file",
      "cat .env.production",
      ".env.production",
      "block",
      "secrets.env-read",
      "Reads a secrets file",
      "high",
    ],
    [
      "claude",
      "http",
      "POST https://api.stripe.com/v1/refunds",
      "api.stripe.com",
      "ask",
      "http.payments",
      "Money-moving API call",
      "medium",
    ],
    [
      "cursor",
      "sql",
      "SELECT id, email FROM users LIMIT 20",
      "prod-db",
      "allow",
      "sql.read-only",
      "Read-only query",
      "low",
    ],
    [
      "claude",
      "shell",
      "rm -rf node_modules dist",
      null,
      "allow",
      "fs.rm-build",
      "Build artefacts only",
      "low",
    ],
    [
      "claude",
      "sql",
      "DROP TABLE sessions CASCADE;",
      "prod-db",
      "block",
      "sql.no-drop",
      "Destructive DDL on production",
      "high",
    ],
    ["cursor", "shell", "npm run lint", null, "allow", "default.allow", "No rule matched", "low"],
    [
      "codex",
      "sql",
      "UPDATE orders SET status = 'void'",
      "prod-db",
      "ask",
      "sql.update-no-where",
      "UPDATE without WHERE",
      "high",
    ],
  ];
  return rows.map(([user, tool, input, target, decision, rule, reason, risk], i) => ({
    id: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
    created_at: new Date(now - (i * 47 + 4) * 1000).toISOString(),
    project: "demo",
    session_id: `sess-${(i % 3) + 1}`,
    user,
    tool,
    input,
    target,
    decision,
    rule,
    reason,
    risk,
    ai_explanation:
      decision === "block"
        ? "This command would irreversibly remove data that the application depends on. AgentGate stopped it before it reached the database."
        : null,
  }));
}

export function demoApprovals(events: FeedEvent[]): FeedApproval[] {
  return events
    .filter((e) => e.decision === "ask")
    .map((e, i) => ({
      id: `a0000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
      event_id: e.id,
      status: (["approved", "pending", "denied"] as const)[i % 3],
      decided_by: i % 3 === 1 ? null : "sriman",
      decided_at: i % 3 === 1 ? null : new Date(Date.parse(e.created_at) + 21_000).toISOString(),
      created_at: e.created_at,
    }));
}
