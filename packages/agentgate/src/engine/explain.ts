/**
 * Explain a decision: which pack/rule fired and what to do instead.
 * Kept outside Decision so the frozen contract in types.ts stays unchanged.
 */
import type { Action, Decision, Policy } from "../types.js";
import { decide } from "./index.js";
import { getPack } from "../packs/index.js";

export interface Explanation {
  decision: Decision;
  /** Pack id when a pack rule decided. */
  pack?: string;
  /** Pack rule id, or the built-in rule id. */
  rule: string;
  reason: string;
  saferAlternative?: string;
}

/**
 * Safer alternatives for built-in rules. Packs carry their own; built-ins live here
 * so the frozen Decision contract stays unchanged.
 */
const BUILTIN_SAFER: Record<string, string> = {
  "sql.no-drop": "Rename or archive the table, or run in a migration reviewed by a human",
  "sql.no-drop-column": "Deprecate the column first, then drop it in a reviewed migration",
  "sql.no-truncate": "DELETE the specific rows with a WHERE, or back up the table first",
  "sql.no-delete-without-where": "Add a WHERE that selects only the rows you intend to remove",
  "sql.no-update-without-where": "Add a WHERE that selects only the rows you intend to change",
  "shell.rm-rf": "Delete the specific path, or move it to a trash directory",
  "shell.git-push-force": "Use git push --force-with-lease, or push to a new branch",
  "shell.git-push-f": "Use git push --force-with-lease, or push to a new branch",
  "shell.git-reset-hard": "Run git stash first, or reset with --keep",
  "shell.terraform-destroy": "Run terraform plan -destroy and review it with a human",
  "secrets.url-credential":
    "Remove credentials from the URL and use environment variables or a credential helper",
  "secrets.cloud-metadata": "Do not call cloud instance metadata endpoints from agent commands",
  "secrets.exfiltration":
    "Avoid sending secret files or credentials to external destinations; allowlist trusted hosts if intentional",
  "budget.loop": "Stop repeating the same failing command and inspect the error before retrying",
  "approval.denied": "Do not rerun as-is; adjust the command or consult the reviewer who denied it",
  "approval.expired":
    "Re-run when a reviewer is available in Slack, or adjust approval.timeout_seconds in agentgate.yaml",
};

/** Build an Explanation from an already-computed Decision without re-evaluating policy. */
export function explainDecision(decision: Decision): Explanation {
  const saferAlternative = BUILTIN_SAFER[decision.rule];
  const base: Explanation = {
    decision,
    rule: decision.rule,
    reason: decision.reason,
    ...(saferAlternative ? { saferAlternative } : {}),
  };
  if (!decision.rule.startsWith("pack.")) return base;
  const [, packId] = decision.rule.split(".");
  if (!packId) return base;
  const pack = getPack(packId);
  const rule = pack?.rules.find((r) => `pack.${pack.id}.${r.id}` === decision.rule);
  if (!pack || !rule) return base;
  return {
    ...base,
    pack: pack.id,
    rule: rule.id,
    saferAlternative: rule.saferAlternative,
  };
}

export function explainAction(
  a: Action,
  policy: Policy,
  budgetStore?: Map<string, number>,
): Explanation {
  return explainDecision(decide(a, policy, budgetStore));
}
