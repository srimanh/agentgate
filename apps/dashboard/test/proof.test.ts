import { describe, expect, it } from "vitest";
import { BYPASSES, COMPARISON, INCIDENTS } from "@/lib/proof";
import { EXAMPLE_LABELS } from "@/components/landing/playgroundExamples";
import { EXAMPLES } from "@/lib/playground";

describe("proof data", () => {
  it("has the five incidents, each with an https source and a stopping rule", () => {
    expect(INCIDENTS).toHaveLength(5);
    for (const i of INCIDENTS) {
      expect(i.source).toMatch(/^https:\/\//);
      expect(i.stoppedBy.length).toBeGreaterThan(0);
    }
  });

  it("bypass log has 10 entries linking the required PRs", () => {
    expect(BYPASSES).toHaveLength(10);
    const prs = new Set(BYPASSES.map((b) => b.pr));
    for (const n of [48, 50, 60, 63, 91]) expect(prs).toContain(n);
  });

  it("comparison covers the six capabilities for three tools", () => {
    expect(COMPARISON.rows).toHaveLength(6);
    for (const r of COMPARISON.rows) expect(r.values).toHaveLength(3);
  });

  it("skeleton chip labels match the live examples (no CLS on swap)", () => {
    expect([...EXAMPLE_LABELS]).toEqual(EXAMPLES.map((e) => e.input));
  });
});
