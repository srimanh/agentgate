/** Real-engine verdicts for the policy editor preview. Imported lazily (engine chunk). */
import { DEFAULT_POLICY, decide } from "@srimanh/agentgate/src/browser";
import { PREVIEW, type Toggles, applyToggles } from "./policy-model";

export interface PreviewRow {
  input: string;
  verdict: "allow" | "ask" | "block";
  rule: string;
}

export function preview(tg: Toggles): PreviewRow[] {
  const policy = applyToggles(DEFAULT_POLICY, tg);
  return PREVIEW.map((c) => {
    const d = decide(
      { tool: c.tool, input: c.input, sessionId: "editor", user: "visitor" },
      policy,
      new Map(),
    );
    return { input: c.input, verdict: d.decision, rule: d.rule };
  });
}
