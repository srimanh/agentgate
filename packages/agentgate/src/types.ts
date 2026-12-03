/** Shared contract. Everyone builds against these types. Change only via PR. */

import type { OwaspId } from "./owasp.js";

export type Tool = "sql" | "shell" | "http" | "file";

export interface Action {
  tool: Tool;
  input: string; // e.g. "DROP TABLE users" or "rm -rf /"
  target?: string; // e.g. "prod-db"
  sessionId: string;
  user: string;
}

export type DecisionKind = "allow" | "ask" | "block";
export type Risk = "low" | "medium" | "high";

export interface Decision {
  decision: DecisionKind;
  rule: string; // e.g. "sql.no-drop"
  reason: string; // short human reason
  risk: Risk;
  owasp?: OwaspId;
}

export interface Policy {
  version: number;
  project: string;
  production_targets: string[];
  approval: { timeout_seconds: number };
  rules: {
    sql: {
      block_drop: boolean;
      block_truncate: boolean;
      block_delete_without_where: boolean;
      block_update_without_where: boolean;
    };
    shell: { block: string[] };
    secrets: { sensitive_files: string[]; allowed_domains: string[] };
    budget: { max_repeats: number };
  };
}

export const ALLOW: Decision = {
  decision: "allow",
  rule: "default",
  reason: "No rule matched",
  risk: "low",
};
