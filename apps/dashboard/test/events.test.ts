import { describe, expect, it } from "vitest";
import { parseEvent } from "@/lib/events";

const valid = {
  tool: "sql",
  input: "DROP TABLE users",
  target: "prod-db",
  sessionId: "s1",
  user: "ravi",
  decision: "block",
  rule: "sql.no-drop",
  reason: "DROP is destructive",
  risk: "high",
};

describe("parseEvent", () => {
  it("maps a valid body to a DB row", () => {
    const r = parseEvent(valid, "acme");
    expect(r).toEqual({
      ok: true,
      row: {
        project: "acme",
        session_id: "s1",
        user: "ravi",
        tool: "sql",
        input: "DROP TABLE users",
        target: "prod-db",
        decision: "block",
        rule: "sql.no-drop",
        reason: "DROP is destructive",
        risk: "high",
      },
    });
  });

  it("accepts a safe allow event without target (target null)", () => {
    const { target: _t, ...rest } = valid;
    const r = parseEvent({ ...rest, decision: "allow", risk: "low" }, "p");
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.row.target).toBeNull();
  });

  it("drops unknown keys", () => {
    const r = parseEvent({ ...valid, id: "x", ai_explanation: "hi", project: "evil" }, "acme");
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.row).not.toHaveProperty("id");
      expect(r.row).not.toHaveProperty("ai_explanation");
      expect(r.row.project).toBe("acme");
    }
  });

  it("truncates input to 4000 chars", () => {
    const r = parseEvent({ ...valid, input: "a".repeat(5000) }, "p");
    expect(r.ok && r.row.input.length).toBe(4000);
  });

  it.each([null, "str", 42, [], undefined])("rejects non-object body %p", (b) => {
    const r = parseEvent(b, "p");
    expect(r.ok).toBe(false);
  });

  it.each([
    ["tool", "python"],
    ["decision", "maybe"],
    ["risk", "extreme"],
    ["rule", 5],
    ["reason", null],
    ["input", {}],
    ["sessionId", ""],
    ["user", "u".repeat(201)],
    ["sessionId", "s".repeat(201)],
    ["target", 7],
  ])("rejects invalid %s", (key, value) => {
    const r = parseEvent({ ...valid, [key]: value }, "p");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.join(" ")).toContain(key);
  });

  it("reports every missing required field", () => {
    const r = parseEvent({}, "p");
    expect(r.ok).toBe(false);
    if (!r.ok)
      for (const k of ["tool", "decision", "risk", "rule", "reason", "input", "sessionId", "user"])
        expect(r.errors.join(" ")).toContain(k);
  });
});
