import type { TerminalLine } from "@/components/ui";

export const replay: TerminalLine[] = [
  { kind: "agent", text: "cleaning up test data…" },
  { kind: "cmd", text: 'psql -c "DROP TABLE users"' },
  { kind: "verdict", verdict: "block", text: "sql.no-drop", detail: "destructive DDL on prod" },
  { kind: "agent", text: "checking remaining rows instead" },
  { kind: "cmd", text: 'psql -c "SELECT count(*) FROM users"' },
  { kind: "verdict", verdict: "allow", text: "SELECT", detail: "read-only · 4ms" },
  { kind: "agent", text: "deploying migration to production" },
  { kind: "cmd", text: "npm run migrate -- --env=prod" },
  { kind: "verdict", verdict: "ask", text: "prod.approval → Slack", detail: "#eng-oncall" },
];
