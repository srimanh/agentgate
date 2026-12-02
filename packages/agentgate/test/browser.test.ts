import { describe, it, expect } from "vitest";
import { DEFAULT_POLICY, decide, explainAction } from "../src/browser.js";
import { loadPolicy, validatePolicy } from "../src/policy.js";

describe("browser entry", () => {
  it("embeds the default template policy without fs", () => {
    expect(DEFAULT_POLICY).toEqual(loadPolicy("/nonexistent"));
    expect(() => validatePolicy(structuredClone(DEFAULT_POLICY))).not.toThrow();
  });

  it("re-exports the engine so the playground decides in-browser", () => {
    const a = { tool: "shell" as const, input: "rm -rf /", sessionId: "s", user: "u" };
    expect(decide(a, DEFAULT_POLICY, new Map()).decision).toBe("block");
    expect(
      explainAction({ ...a, input: "ls -la" }, DEFAULT_POLICY, new Map()).decision.decision,
    ).toBe("allow");
  });
});
