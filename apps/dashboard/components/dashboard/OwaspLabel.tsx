import { OWASP_2025, owaspForRule } from "agentgate/src/browser";
import type { FeedEvent } from "@/lib/feed";

export function OwaspLabel({ rule, decision }: Pick<FeedEvent, "rule" | "decision">) {
  const id = decision === "allow" ? undefined : owaspForRule(rule);
  if (!id) return null;
  return (
    <p className="ag-label">
      OWASP LLM Top 10 (2025) · {id} {OWASP_2025[id]}
    </p>
  );
}
