import { describe, expect, it } from "vitest";
import { DEFAULT_POLICY, KNOWN_RULE_IDS, decide } from "agentgate/src/browser";
import { parseEvent } from "@/lib/events";
import { cursorLabel, magnet, mmss, progress, tilt } from "@/lib/motion";
import {
  DEFAULT_TOGGLES,
  PREVIEW,
  RULE_LINES,
  applyToggles,
  buildLines,
  flip,
  lineText,
} from "@/lib/policy-model";
import { preview } from "@/lib/policy-preview";
import { BYPASSES } from "@/lib/proof";
import { SHIPPED_RULES } from "@/lib/landing-rules";

describe("bypass log 'now' verdicts match the engine", () => {
  it("keeps illustrative policy and browser default at 15 minutes", () => {
    expect(DEFAULT_POLICY.approval.timeout_seconds).toBe(900);
    expect(
      buildLines(DEFAULT_TOGGLES)
        .find((line) => line.id === "timeout")
        ?.toks.map((tok) => tok.t)
        .join(""),
    ).toBe("timeout_seconds: 900");
  });
  it.each(BYPASSES.map((b) => [b.input, b] as const))("%s", (_i, b) => {
    if (b.now.rule) expect(KNOWN_RULE_IDS).toContain(b.now.rule);
    if (b.check?.kind !== "engine") return;
    b.check.inputs.forEach((input, i) => {
      const d = decide(
        { tool: (b.check as { tool: "shell" | "sql" }).tool, input, sessionId: "t", user: "t" },
        DEFAULT_POLICY,
        new Map(),
      );
      expect(d.decision).toBe(b.now.verdict);
      if (i === 0) expect(d.rule).toBe(b.now.rule);
    });
  });

  it("api row: client-set project is ignored", () => {
    const r = parseEvent(
      {
        tool: "sql",
        input: "x",
        decision: "allow",
        rule: "default",
        reason: "r",
        risk: "low",
        sessionId: "s",
        user: "u",
        project: "evil",
        id: "x",
      },
      "real",
    );
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.row.project).toBe("real");
      expect(r.row).not.toHaveProperty("id");
    }
  });
});

describe("policy editor model", () => {
  it("default toggles reproduce DEFAULT_POLICY", () => {
    expect(applyToggles(DEFAULT_POLICY, DEFAULT_TOGGLES)).toEqual(DEFAULT_POLICY);
  });
  it("does not mutate the base policy", () => {
    const before = structuredClone(DEFAULT_POLICY);
    applyToggles(DEFAULT_POLICY, flip(DEFAULT_TOGGLES, "block_drop"));
    expect(DEFAULT_POLICY).toEqual(before);
  });
  it("default preview: every example blocked by its stated rule", () => {
    const rows = preview(DEFAULT_TOGGLES);
    rows.forEach((r, i) => expect(r).toMatchObject({ verdict: "block", rule: PREVIEW[i].rule }));
  });
  it("block_drop false lets DROP TABLE through", () => {
    const r = preview(flip(DEFAULT_TOGGLES, "block_drop"));
    expect(r[0]).toMatchObject({ input: "DROP TABLE users", verdict: "allow" });
    expect(r[1].verdict).toBe("block");
  });
  it("removing terraform destroy from shell.block allows it", () => {
    const r = preview(flip(DEFAULT_TOGGLES, "shell:terraform destroy"));
    expect(r[3].verdict).toBe("allow");
  });
  it("yaml reflects toggles", () => {
    const on = buildLines(DEFAULT_TOGGLES).map(lineText).join("\n");
    expect(on).toContain("    block_drop: true");
    const off = buildLines(flip(DEFAULT_TOGGLES, "block_drop")).map(lineText).join("\n");
    expect(off).toContain("    block_drop: false");
  });
  it("rule chips are real ids and point at existing lines", () => {
    const ids = new Set(buildLines(DEFAULT_TOGGLES).map((l) => l.id));
    for (const [rule, lines] of Object.entries(RULE_LINES)) {
      expect(KNOWN_RULE_IDS).toContain(rule);
      for (const l of lines) expect(ids.has(l), `${rule} → ${l}`).toBe(true);
    }
    for (const r of SHIPPED_RULES) expect(RULE_LINES[r], r).toBeDefined();
  });
});

describe("motion helpers", () => {
  const rect = { left: 0, top: 0, width: 200, height: 100 };
  it("tilt is zero at centre and capped at edges", () => {
    expect(tilt(100, 50, rect)).toMatchObject({ rx: 0, ry: 0, mx: 50, my: 50 });
    expect(tilt(-50, 500, rect, 8)).toMatchObject({ rx: -8, ry: -8 });
  });
  it("magnet caps at strength", () => {
    expect(magnet(1000, 50, rect, 10)).toEqual({ dx: 10, dy: 0 });
  });
  it("progress", () => {
    expect(progress(0, 2000, 1000)).toBe(0);
    expect(progress(500, 2000, 1000)).toBe(0.5);
    expect(progress(5000, 2000, 1000)).toBe(1);
    expect(progress(0, 500, 1000)).toBe(0);
  });
  it("cursor labels", () => {
    expect(cursorLabel({ tagName: "A" })).toBe("OPEN");
    expect(cursorLabel({ tagName: "BUTTON" })).toBe("TRY");
    expect(cursorLabel({ tagName: "BUTTON", dataset: { cursor: "COPY" } })).toBe("COPY");
    expect(cursorLabel({ tagName: "DIV" })).toBeNull();
  });
  it("mmss", () => {
    expect(mmss(900)).toBe("15:00");
    expect(mmss(9.2)).toBe("0:10");
    expect(mmss(-1)).toBe("0:00");
  });
});
