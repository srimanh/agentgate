import { describe, expect, it } from "vitest";
import {
  FEED_CAP,
  approvalTimeline,
  computeStats,
  filterEvents,
  mergeApprovals,
  mergeEvents,
  relativeAgo,
  truncate,
  type FeedEvent,
  type FeedApproval,
} from "@/lib/feed";

function ev(id: string, created_at: string, over: Partial<FeedEvent> = {}): FeedEvent {
  return {
    id,
    created_at,
    project: "p",
    session_id: "s",
    user: "alice",
    tool: "shell",
    input: "ls",
    target: null,
    decision: "allow",
    rule: "default",
    reason: "ok",
    risk: "low",
    ai_explanation: null,
    ...over,
  };
}

describe("mergeEvents", () => {
  it("orders newest first", () => {
    const out = mergeEvents([], [ev("a", "2024-01-01T00:00:00Z"), ev("b", "2024-01-02T00:00:00Z")]);
    expect(out.map((e) => e.id)).toEqual(["b", "a"]);
  });

  it("dedupes by id, keeping the incoming copy", () => {
    const prev = [ev("a", "2024-01-01T00:00:00Z", { reason: "old" })];
    const out = mergeEvents(prev, [ev("a", "2024-01-01T00:00:00Z", { reason: "new" })]);
    expect(out).toHaveLength(1);
    expect(out[0].reason).toBe("new");
  });

  it("caps at 500 dropping oldest", () => {
    const many = Array.from({ length: 520 }, (_, i) =>
      ev(String(i), new Date(Date.UTC(2024, 0, 1, 0, 0, i)).toISOString()),
    );
    const out = mergeEvents([], many);
    expect(FEED_CAP).toBe(500);
    expect(out).toHaveLength(500);
    expect(out[0].id).toBe("519");
    expect(out.at(-1)!.id).toBe("20");
  });

  it("returns the same array when nothing is incoming", () => {
    const prev = [ev("a", "2024-01-01T00:00:00Z")];
    expect(mergeEvents(prev, [])).toBe(prev);
  });
});

describe("mergeApprovals", () => {
  const ap = (id: string, status: FeedApproval["status"]): FeedApproval => ({
    id,
    event_id: "e",
    status,
    decided_by: null,
    decided_at: null,
    created_at: "2024-01-01T00:00:00Z",
  });
  it("upserts by id (UPDATE replaces INSERT)", () => {
    const out = mergeApprovals([ap("1", "pending")], [ap("1", "approved"), ap("2", "pending")]);
    expect(out.find((a) => a.id === "1")!.status).toBe("approved");
    expect(out).toHaveLength(2);
  });
});

describe("filterEvents", () => {
  const list = [
    ev("1", "2024-01-01T00:00:00Z", { decision: "block", tool: "sql", input: "DROP TABLE users" }),
    ev("2", "2024-01-01T00:00:01Z", { decision: "allow", tool: "shell", input: "ls -la" }),
    ev("3", "2024-01-01T00:00:02Z", {
      decision: "ask",
      tool: "shell",
      user: "bob",
      rule: "git.push",
    }),
  ];
  it("filters by verdict, tool and case-insensitive search across fields", () => {
    expect(filterEvents(list, { verdict: "block" }).map((e) => e.id)).toEqual(["1"]);
    expect(filterEvents(list, { tool: "shell" }).map((e) => e.id)).toEqual(["2", "3"]);
    expect(filterEvents(list, { search: "drop" }).map((e) => e.id)).toEqual(["1"]);
    expect(filterEvents(list, { search: "BOB" }).map((e) => e.id)).toEqual(["3"]);
    expect(filterEvents(list, { search: "git.push" }).map((e) => e.id)).toEqual(["3"]);
  });
  it("'all' and empty values do not filter (safe default)", () => {
    expect(filterEvents(list, { verdict: "all", tool: "all", search: "  " })).toHaveLength(3);
  });
});

describe("computeStats", () => {
  const now = Date.parse("2024-01-02T00:00:00Z");
  it("counts last 24h by decision and top 5 rules", () => {
    const list = [
      ev("old", "2023-12-31T00:00:00Z", { decision: "block", rule: "old.rule" }),
      ...["a", "a", "a", "b", "b", "c", "d", "e", "f"].map((r, i) =>
        ev(String(i), "2024-01-01T12:00:00Z", {
          rule: r,
          decision: i % 3 === 0 ? "block" : i % 3 === 1 ? "ask" : "allow",
        }),
      ),
    ];
    const s = computeStats(list, now);
    expect(s.total).toBe(9);
    expect(s.block).toBe(3);
    expect(s.ask).toBe(3);
    expect(s.allow).toBe(3);
    expect(s.topRules).toHaveLength(5);
    expect(s.topRules[0]).toEqual({ rule: "a", count: 3 });
    expect(s.topRules[1]).toEqual({ rule: "b", count: 2 });
    expect(s.topRules.some((r) => r.rule === "old.rule")).toBe(false);
  });
  it("empty input gives zeros", () => {
    expect(computeStats([], now)).toEqual({ total: 0, allow: 0, ask: 0, block: 0, topRules: [] });
  });
});

describe("approvalTimeline", () => {
  it("returns requested then decision step", () => {
    const steps = approvalTimeline({
      id: "1",
      event_id: "e",
      status: "denied",
      decided_by: "carol",
      decided_at: "2024-01-01T00:01:00Z",
      created_at: "2024-01-01T00:00:00Z",
    });
    expect(steps.map((s) => s.kind)).toEqual(["requested", "denied"]);
    expect(steps[1].by).toBe("carol");
  });
  it("pending has only the requested step", () => {
    const steps = approvalTimeline({
      id: "1",
      event_id: "e",
      status: "pending",
      decided_by: null,
      decided_at: null,
      created_at: "2024-01-01T00:00:00Z",
    });
    expect(steps.map((s) => s.kind)).toEqual(["requested"]);
  });
});

describe("format helpers", () => {
  it("truncate adds ellipsis by code point", () => {
    expect(truncate("abcdef", 4)).toBe("abc…");
    expect(truncate("abc", 4)).toBe("abc");
  });
  it("relativeAgo", () => {
    const now = 100_000;
    expect(relativeAgo(now - 4_000, now)).toBe("4s ago");
    expect(relativeAgo(now - 120_000, now)).toBe("2m ago");
    expect(relativeAgo(now - 2 * 3_600_000, now)).toBe("2h ago");
    expect(relativeAgo(now + 500, now)).toBe("0s ago");
  });
});
