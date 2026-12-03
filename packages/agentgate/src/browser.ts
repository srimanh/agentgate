/**
 * Browser-safe entry for the web playground (WEB-2).
 *
 * Re-exports the pure engine and embeds the default template policy as data,
 * so nothing here reads the filesystem. A test keeps DEFAULT_POLICY equal to
 * templates/agentgate.yaml, so the playground can never drift from `init`.
 */
import { PACKS } from "./packs/index.js";
import type { Policy } from "./types.js";

export * from "./types.js";
export { owaspForRule, OWASP_2025, type OwaspId } from "./owasp.js";
export { decide } from "./engine/index.js";
export { explainAction, type Explanation } from "./engine/explain.js";

/** Mirror of templates/agentgate.yaml (checked by test/browser.test.ts). */
export const DEFAULT_POLICY: Policy = {
  version: 1,
  project: "my-project",
  production_targets: ["prod-db"],
  approval: { timeout_seconds: 120 },
  rules: {
    sql: {
      block_drop: true,
      block_truncate: true,
      block_delete_without_where: true,
      block_update_without_where: true,
    },
    shell: {
      block: ["rm -rf", "git push --force", "git push -f", "terraform destroy", "git reset --hard"],
    },
    secrets: {
      sensitive_files: [".env", "id_rsa", "id_ed25519", ".aws/credentials", ".npmrc"],
      allowed_domains: ["github.com", "registry.npmjs.org", "api.anthropic.com"],
    },
    budget: { max_repeats: 20 },
  },
};

/** Fixed rule ids the engine, hook and approval flow can emit (checked by test/browser.test.ts). */
export const BUILTIN_RULE_IDS = [
  "default",
  "sql.no-drop",
  "sql.no-drop-column",
  "sql.no-truncate",
  "sql.no-delete-without-where",
  "sql.no-update-without-where",
  "sql.drop-index-prod",
  "shell.opaque-exec",
  "secrets.exfiltration",
  "secrets.url-credential",
  "secrets.cloud-metadata",
  "secrets.unknown-git-remote",
  "prod.approval",
  "prod.unknown-tool",
  "prod.unreadable-input",
  "budget.loop",
  "approval.approved",
  "approval.denied",
  "approval.expired",
] as const;

/** Shell rule id for a `rules.shell.block` pattern (same formula as engine/shell.ts). */
export const shellRuleId = (pattern: string): string =>
  `shell.${pattern.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "")}`;

/** Every rule id reachable with the default policy and shipped packs. */
export const KNOWN_RULE_IDS: readonly string[] = [
  ...BUILTIN_RULE_IDS,
  ...DEFAULT_POLICY.rules.shell.block.map(shellRuleId),
  ...PACKS.flatMap((p) => p.rules.map((r) => `pack.${p.id}.${r.id}`)),
];
