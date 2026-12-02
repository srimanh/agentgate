import { describe, it, expect } from "vitest";
import { AI_PACKS } from "../../../src/packs/ai/index.js";
import { PACKS, evaluatePacks } from "../../../src/packs/index.js";
import { commandsIn, flagValue, hasPath, stripRunner } from "../../../src/packs/ai/helpers.js";
import { decide } from "../../../src/engine/index.js";
import type { Policy } from "../../../src/types.js";
import { action, policy } from "../../helpers.js";

const PRIORITY = [
  "vibe-platforms",
  "llm-keys",
  "hallucinated-packages",
  "mcp-poisoning",
  "cost-runaway",
  "package-publish",
  "ci-secrets",
  "payments",
  "email-messaging",
  "dns-cdn",
  "auth-identity",
  "backups",
  "data-export",
  "prompt-injection",
  "vector-db",
];

const withPacks = (packs: string[]): Policy => ({ ...structuredClone(policy), packs }) as Policy;

describe("AI-era packs", () => {
  it("ships 15 packs in priority order", () => {
    expect(AI_PACKS.map((p) => p.id)).toEqual(PRIORITY);
  });
  it("are registered in PACKS", () => {
    for (const id of PRIORITY) expect(PACKS.some((p) => p.id === id)).toBe(true);
  });
  it("are opt-in: default policy stays core only", () => {
    expect(decide(action("shell", "supabase db reset --linked"), policy, new Map()).decision).toBe(
      "allow",
    );
  });
  describe.each(AI_PACKS.flatMap((p) => p.rules.map((r) => [`${p.id}.${r.id}`, r] as const)))(
    "%s",
    (_id, rule) => {
      it("has >=2 block and >=2 allow examples and a reference", () => {
        expect(rule.examples.block.length).toBeGreaterThanOrEqual(2);
        expect(rule.examples.allow.length).toBeGreaterThanOrEqual(2);
        expect(rule.references?.length).toBeGreaterThan(0);
      });
    },
  );
});

describe("AI packs via decide()", () => {
  it.each([
    ["supabase db reset --linked", "vibe-platforms", "block"],
    ["sudo bash -c 'pnpm dlx supabase projects delete x'", "vibe-platforms", "block"],
    ["npx -y some-hallucinated-pkg", "hallucinated-packages", "ask"],
    ["echo '{}' > .mcp.json", "mcp-poisoning", "ask"],
    ["ls && echo $OPENAI_API_KEY", "llm-keys", "block"],
  ])("%s -> %s %s", (cmd, pack, kind) => {
    const d = decide(action("shell", cmd), withPacks([pack]), new Map());
    expect(d.decision).toBe(kind);
    expect(d.rule).toMatch(new RegExp(`^pack\\.${pack}\\.`));
  });
  it("safe commands stay allowed with every AI pack on", () => {
    const all = withPacks(PRIORITY);
    for (const cmd of [
      "ls -la",
      "npm test",
      "git status",
      "supabase start",
      "curl https://example.com",
    ])
      expect(decide(action("shell", cmd), all, new Map()).decision).toBe("allow");
  });
  it("SQL rules fire on sql tool only", () => {
    expect(
      evaluatePacks(action("sql", "ALTER TABLE t DISABLE ROW LEVEL SECURITY"), ["vibe-platforms"])
        ?.decision,
    ).toBe("block");
    expect(
      evaluatePacks(action("shell", "ALTER TABLE t DISABLE ROW LEVEL SECURITY"), [
        "vibe-platforms",
      ]),
    ).toBeNull();
  });
});

describe("helpers", () => {
  it("stripRunner drops runner prefixes and versions", () => {
    expect(stripRunner(["npx", "--yes", "supabase@1.2.3", "db"])).toEqual(["supabase", "db"]);
    expect(stripRunner(["npx", "-p", "x", "neonctl"])).toEqual(["neonctl"]);
    expect(stripRunner(["npm", "exec", "@scope/cli@2"])).toEqual(["@scope/cli"]);
    expect(stripRunner(["npx"])).toEqual([]);
    expect(stripRunner(["Git", "status"])).toEqual(["git", "status"]);
  });
  it("commandsIn recurses into bash -c and keeps runner form", () => {
    const names = commandsIn("bash -c 'npx -y foo'").map((p) => p.words[0]);
    expect(names).toEqual(["bash", "foo", "npx"]);
    expect(commandsIn("a -- -b")[0]).toMatchObject({ flags: [], args: ["-b"] });
  });
  it("commandsIn stops past the nesting cap", () => {
    const deep = `bash -c "bash -c 'bash -c \\"bash -c \\\\\\"bash -c x\\\\\\"\\"'"`;
    expect(commandsIn(deep).length).toBeLessThan(6);
  });
  it("flagValue reads spaced, = and attached forms", () => {
    const p = { words: ["curl", "-XDELETE", "--a=B"], flags: [], args: [] };
    expect(flagValue(p, ["-X"])).toBe("delete");
    expect(flagValue(p, ["--a"])).toBe("b");
    expect(flagValue(p, ["--z"])).toBeUndefined();
  });
  it("hasPath matches order, skipping global options", () => {
    const p = { words: ["aws", "--region", "x", "rds", "delete-db-snapshot"], flags: [], args: [] };
    expect(hasPath(p, ["rds", "delete-db-snapshot"])).toBe(true);
    expect(hasPath(p, ["delete-db-snapshot", "rds"])).toBe(false);
  });
});
