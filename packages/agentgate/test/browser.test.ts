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

describe("KNOWN_RULE_IDS", () => {
  it("every fixed id is emitted somewhere in src", async () => {
    const { BUILTIN_RULE_IDS, KNOWN_RULE_IDS } = await import("../src/browser.js");
    const { readFileSync, readdirSync } = await import("node:fs");
    const { join } = await import("node:path");
    const walk = (d: string): string[] =>
      readdirSync(d, { withFileTypes: true }).flatMap((e) =>
        e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)],
      );
    const src = walk(join(__dirname, "../src"))
      .filter((f) => !f.endsWith("browser.ts"))
      .map((f) => readFileSync(f, "utf8"))
      .join("\n");
    for (const id of BUILTIN_RULE_IDS) expect(src, id).toContain(`"${id}"`);
    expect(KNOWN_RULE_IDS).toContain("shell.rm-rf");
    expect(KNOWN_RULE_IDS).toContain("pack.core.git-push-mirror");
  });

  it("shell ids match what decide() emits", async () => {
    const { decide, DEFAULT_POLICY: P } = await import("../src/browser.js");
    const d = decide(
      { tool: "shell", input: "rm -rf ~/", sessionId: "s", user: "u" },
      P,
      new Map(),
    );
    expect(d.rule).toBe("shell.rm-rf");
  });
});
