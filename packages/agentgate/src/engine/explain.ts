/**
 * Explain a decision: which pack/rule fired and what to do instead.
 * Kept outside Decision so the frozen contract in types.ts stays unchanged.
 */
import type { Action, Decision, Policy } from "../types.js";
import { decide } from "./index.js";
import { enabledPacks, findPackHit } from "../packs/index.js";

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
};

export function explainAction(
  a: Action,
  policy: Policy,
  budgetStore?: Map<string, number>,
): Explanation {
  const decision = decide(a, policy, budgetStore);
  const saferAlternative = BUILTIN_SAFER[decision.rule];
  const base: Explanation = {
    decision,
    rule: decision.rule,
    reason: decision.reason,
    ...(saferAlternative ? { saferAlternative } : {}),
  };
  if (!decision.rule.startsWith("pack.")) return base;
  const hit = findPackHit(a, enabledPacks(policy));
  if (!hit || hit.decision.rule !== decision.rule) return base;
  return {
    ...base,
    pack: hit.pack.id,
    rule: hit.rule.id,
    saferAlternative: hit.rule.saferAlternative,
  };
}
