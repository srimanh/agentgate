import { describe, expect, it } from "vitest";
import { DEFAULT_POLICY, KNOWN_RULE_IDS, decide } from "@srimanh/agentgate/src/browser";
import {
  ALL_LANDING_RULES,
  CASE_STOPS,
  type Example,
  FAMILIES,
  REPLAY,
  TRY,
  VERDICT_EXAMPLES,
} from "@/lib/landing-rules";
import { INCIDENTS } from "@/lib/proof";

const run = (e: Example) => {
  const policy = structuredClone(DEFAULT_POLICY);
  if (e.target && !policy.production_targets.includes(e.target))
    policy.production_targets.push(e.target);
  return decide(
    { tool: e.tool, input: e.input, target: e.target, sessionId: "t", user: "t" },
    policy,
    new Map(),
  );
};

describe("landing page rule ids", () => {
  it.each(ALL_LANDING_RULES)("%s exists in the engine", (id) => {
    expect(KNOWN_RULE_IDS).toContain(id);
  });

  it("incident wall stoppedBy ids exist", () => {
    for (const i of INCIDENTS)
      for (const id of i.stoppedBy.match(/[a-z]+\.[a-z.-]+[a-z]/g) ?? [])
        expect(KNOWN_RULE_IDS, i.title).toContain(id);
  });

  it("rule families exist", () => {
    for (const f of FAMILIES) {
      const p = f.slice(0, -1);
      expect(
        KNOWN_RULE_IDS.some((id) => id.startsWith(p)),
        f,
      ).toBe(true);
    }
  });

  const examples: [string, Example][] = [
    ...Object.entries(REPLAY),
    ...Object.entries(VERDICT_EXAMPLES),
    ...Object.entries(CASE_STOPS).flatMap(([k, c]) =>
      c.example ? [[k, c.example] as [string, Example]] : [],
    ),
    ["try", { tool: "sql", input: "DROP TABLE users", verdict: "block", rule: TRY.rule }],
  ];
  it.each(examples)("%s verdict matches the engine", (_k, e) => {
    expect(run(e)).toMatchObject({ decision: e.verdict, rule: e.rule });
  });
});
