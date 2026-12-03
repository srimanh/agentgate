import { describe, it, expect } from "vitest";
import { validatePolicy, PolicyError } from "../src/policy.js";
import { policy } from "./helpers.js";

const clone = () =>
  structuredClone(policy) as unknown as {
    rules: { sql: Record<string, unknown> };
    version: unknown;
  };

describe("Policy validation", () => {
  it("accepts the default template", () => expect(() => validatePolicy(clone())).not.toThrow());

  it("rejects a typo instead of silently disabling a rule", () => {
    const bad = clone();
    bad.rules.sql.block_drop = "yes";
    expect(() => validatePolicy(bad)).toThrow(PolicyError);
  });

  it("rejects unknown versions", () => {
    const bad = clone();
    bad.version = 2;
    expect(() => validatePolicy(bad)).toThrow(/version/);
  });
});

import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadPolicy, templatePath } from "../src/policy.js";

/** Write a fixture agentgate.yaml in a fresh temp dir and return the dir. */
const fixture = (edit: (yaml: string) => string): string => {
  const dir = mkdtempSync(join(tmpdir(), "agentgate-"));
  writeFileSync(join(dir, "agentgate.yaml"), edit(readFileSync(templatePath(), "utf8")));
  return dir;
};

/** 1-based line of the first template line containing `text` (keeps tests robust to comment edits). */
const lineOf = (text: string): number =>
  readFileSync(templatePath(), "utf8")
    .split("\n")
    .findIndex((l) => l.includes(text)) + 1;

const loadError = (dir: string): PolicyError => {
  try {
    loadPolicy(dir);
  } catch (e) {
    return e as PolicyError;
  }
  throw new Error("expected loadPolicy to throw");
};

describe("Policy errors (ENG-6)", () => {
  it("loads a valid file", () => expect(() => loadPolicy(fixture((y) => y))).not.toThrow());

  it("validatePolicy reports the key path and found value without a position", () => {
    const bad = clone();
    bad.rules.sql.block_drop = "yes";
    const e = (() => {
      try {
        validatePolicy(bad);
      } catch (err) {
        return err as PolicyError;
      }
    })()!;
    expect(e.path).toBe("rules.sql.block_drop");
    expect(e.line).toBeUndefined();
    expect(e.message).toBe(
      'agentgate.yaml: rules.sql.block_drop must be true or false (got "yes")',
    );
  });

  it("bad boolean shows file:line:col, path, expected and found", () => {
    const e = loadError(fixture((y) => y.replace("block_drop: true", "block_drop: yes")));
    expect(e).toBeInstanceOf(PolicyError);
    expect(e.path).toBe("rules.sql.block_drop");
    expect([e.line, e.col]).toEqual([lineOf("block_drop:"), 17]);
    expect(e.message).toMatch(
      new RegExp(
        `^agentgate\\.yaml:${lineOf("block_drop:")}:17 rules\\.sql\\.block_drop must be true or false \\(got "yes"\\)`,
      ),
    );
  });

  it("wrong type reports the line of the value", () => {
    const e = loadError(fixture((y) => y.replace("max_repeats: 20", "max_repeats: lots")));
    expect(e.message).toContain(
      `agentgate.yaml:${lineOf("max_repeats:")}:18 rules.budget.max_repeats must be a positive integer (got "lots")`,
    );
  });

  it("wrong list type reports the path", () => {
    const e = loadError(
      fixture((y) =>
        y.replace("  - prod-db", "").replace("production_targets:", "production_targets: prod-db"),
      ),
    );
    expect(e.path).toBe("production_targets");
    expect(e.line).toBe(lineOf("production_targets:"));
    expect(e.message).toContain('must be a list of strings (got "prod-db")');
  });

  it("missing key points at the parent and says it is missing", () => {
    const e = loadError(fixture((y) => y.replace("    block_truncate: true\n", "")));
    expect(e.path).toBe("rules.sql.block_truncate");
    expect(e.line).toBe(lineOf("block_drop:"));
    expect(e.message).toMatch(
      new RegExp(
        `^agentgate\\.yaml:${lineOf("block_drop:")}:\\d+ rules\\.sql\\.block_truncate must be true or false \\(got missing\\)`,
      ),
    );
  });

  it("YAML syntax errors report line:col", () => {
    const e = loadError(fixture((y) => y.replace("project: my-project", "project: [unclosed")));
    expect(e).toBeInstanceOf(PolicyError);
    expect(e.line).toBeGreaterThanOrEqual(3);
    expect(e.message).toMatch(/^agentgate\.yaml:\d+:\d+ invalid YAML/);
  });
});

describe("Policy hardening (review follow-ups)", () => {
  it.each([
    ["extra", (y: string) => `${y}\nextra: true\n`],
    [
      "approval.timeout_second",
      (y: string) => y.replace("approval:", "approval:\n  timeout_second: 120"),
    ],
    ["rules.sqll", (y: string) => y.replace("rules:", "rules:\n  sqll: {}")],
    [
      "rules.sql.block_dorp",
      (y: string) =>
        y.replace("    block_drop: true", "    block_drop: true\n    block_dorp: true"),
    ],
    ["rules.shell.bloc", (y: string) => y.replace("  shell:", "  shell:\n    bloc: []")],
    [
      "rules.secrets.alowed_domains",
      (y: string) => y.replace("  secrets:", "  secrets:\n    alowed_domains: []"),
    ],
    [
      "rules.budget.max_repeat",
      (y: string) => y.replace("  budget:", "  budget:\n    max_repeat: 20"),
    ],
  ] as const)("rejects unknown key %s with source position", (path, edit) => {
    const e = loadError(fixture(edit));
    expect(e).toBeInstanceOf(PolicyError);
    expect(e.path).toBe(path);
    expect(e.detail).toBe("is an unknown key");
    expect(e.line).toBeGreaterThan(0);
  });

  it("enforces the repeat limit boundary", () => {
    const valid = structuredClone(policy);
    valid.rules.budget.max_repeats = 1000;
    expect(validatePolicy(valid).rules.budget.max_repeats).toBe(1000);
    valid.rules.budget.max_repeats = 1001;
    expect(() => validatePolicy(valid)).toThrow(/rules\.budget\.max_repeats.*1000/);
  });

  it("warns on an empty block list without rejecting the config", () => {
    const warnings: string[] = [];
    const dir = fixture((y) => y.replace(/ {4}block:\n(?:[ ]{6,}-.*\n)+/, "    block: []\n"));
    const loaded = loadPolicy(dir, (msg) => warnings.push(msg));
    expect(loaded.rules.shell.block).toEqual([]);
    expect(warnings).toEqual([expect.stringMatching(/rules\.shell\.block.*empty/)]);
  });
  it("rejects non-finite timeout", async () => {
    const { validatePolicy } = await import("../src/policy.js");
    for (const t of [Number.NaN, Number.POSITIVE_INFINITY]) {
      const bad = structuredClone(policy) as unknown as { approval: { timeout_seconds: number } };
      bad.approval.timeout_seconds = t;
      expect(() => validatePolicy(bad)).toThrow(/timeout_seconds/);
    }
  });

  it("never echoes long or structured values", async () => {
    const { found } = await import("../src/policy.js");
    expect(found("sk-live-SECRET1234567890abcdef")).toBe("a string of 30 chars");
    expect(found({ a: 1 })).toBe("a mapping");
    expect(found([1, 2])).toBe("a list of 2");
    expect(found(undefined)).toBe("missing");
    expect(found(null)).toBe("null");
    expect(found("yes")).toBe('"yes"');
  });
});
