import type { Decision } from "./types.js";

export const OWASP_2025 = {
  LLM01: "Prompt Injection",
  LLM02: "Sensitive Information Disclosure",
  LLM03: "Supply Chain",
  LLM06: "Excessive Agency",
  LLM10: "Unbounded Consumption",
} as const;

export type OwaspId = keyof typeof OWASP_2025;

const DISCLOSURE_RULES = new Set([
  "pack.prompt-injection.secret-file-upload",
  "pack.prompt-injection.env-dump-to-network",
  "pack.prompt-injection.http-data-in-query",
  "pack.payments.stripe-live-key",
  "pack.ci-secrets.dump-secrets-context",
  "pack.mcp-poisoning.gh-repo-public",
  "pack.mcp-poisoning.gh-api-public",
  "pack.mcp-poisoning.gh-gist-public",
  "pack.mcp-poisoning.supabase-service-role",
]);

/** Maps supported rule families to their primary risk, not to an incident diagnosis. */
export function owaspForRule(rule: string): OwaspId | undefined {
  if (
    rule.startsWith("injection.") ||
    (rule.startsWith("pack.prompt-injection.") && !DISCLOSURE_RULES.has(rule))
  )
    return "LLM01";
  if (
    (rule.startsWith("secrets.") && rule !== "secrets.unknown-git-remote") ||
    rule.startsWith("pack.llm-keys.") ||
    rule.startsWith("pack.data-export.") ||
    DISCLOSURE_RULES.has(rule)
  )
    return "LLM02";
  if (rule.startsWith("pack.hallucinated-packages.") || rule.startsWith("pack.package-publish."))
    return "LLM03";
  if (rule === "budget.loop" || rule.startsWith("pack.cost-runaway.")) return "LLM10";
  if (/^(?:sql|shell|prod|pack)\./.test(rule) || rule === "secrets.unknown-git-remote")
    return "LLM06";
  return undefined;
}

export function withOwasp(decision: Decision): Decision {
  const owasp = decision.decision === "allow" ? undefined : owaspForRule(decision.rule);
  return owasp ? { ...decision, owasp } : decision;
}
