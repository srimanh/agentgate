/**
 * Browser-safe entry for the web playground (WEB-2).
 *
 * Re-exports the pure engine and embeds the default template policy as data,
 * so nothing here reads the filesystem. A test keeps DEFAULT_POLICY equal to
 * templates/agentgate.yaml, so the playground can never drift from `init`.
 */
import type { Policy } from "./types.js";

export * from "./types.js";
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
