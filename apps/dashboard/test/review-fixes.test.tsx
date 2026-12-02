import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { FeedTable } from "@/components/dashboard/FeedTable";
import { StatsPanel } from "@/components/dashboard/StatsPanel";
import { demoEvents } from "@/lib/demo";
import { computeStats, eventHref, isEventId, subscribeStep, withCounts } from "@/lib/feed";

const now = Date.parse("2024-01-02T00:00:00Z");
const rows = demoEvents(now);

describe("isEventId", () => {
  it("accepts uuids, rejects junk", () => {
    expect(isEventId("00000000-0000-4000-8000-000000000001")).toBe(true);
    expect(isEventId("zzz")).toBe(false);
    expect(isEventId("../x")).toBe(false);
  });
});

describe("eventHref", () => {
  it("carries ?demo=1 only in demo mode", () => {
    expect(eventHref("a", false)).toBe("/dashboard/events/a");
    expect(eventHref("a", true)).toBe("/dashboard/events/a?demo=1");
  });
  it("FeedTable demo rows link with ?demo=1", () => {
    const html = renderToStaticMarkup(<FeedTable rows={rows} fresh={new Set()} demo />);
    expect(html).toContain(`href="/dashboard/events/${rows[0].id}?demo=1"`);
  });
});

describe("subscribeStep", () => {
  it("first SUBSCRIBED does not refetch", () => {
    expect(subscribeStep({ subscribed: false, dropped: false }, "SUBSCRIBED")).toEqual({
      next: { subscribed: true, dropped: false },
      refetch: false,
    });
  });
  it("SUBSCRIBED after a drop refetches", () => {
    let s = subscribeStep({ subscribed: false, dropped: false }, "SUBSCRIBED").next;
    for (const bad of ["CHANNEL_ERROR", "TIMED_OUT", "CLOSED"]) {
      const d = subscribeStep(s, bad);
      expect(d.refetch).toBe(false);
      const r = subscribeStep(d.next, "SUBSCRIBED");
      expect(r.refetch).toBe(true);
      s = r.next;
    }
  });
  it("drop before first subscribe then SUBSCRIBED does not refetch twice-initial", () => {
    const d = subscribeStep({ subscribed: false, dropped: false }, "TIMED_OUT");
    expect(subscribeStep(d.next, "SUBSCRIBED").refetch).toBe(false);
  });
});

describe("withCounts", () => {
  it("overrides totals with server counts, keeps top rules", () => {
    const base = computeStats(rows, now);
    const s = withCounts(base, { allow: 1000, ask: 20, block: 3 });
    expect(s).toMatchObject({ total: 1023, allow: 1000, ask: 20, block: 3 });
    expect(s.topRules).toEqual(base.topRules);
  });
  it("null counts keep loaded stats", () => {
    const base = computeStats(rows, now);
    expect(withCounts(base, null)).toEqual(base);
  });
});

describe("a11y markup", () => {
  it("StatsPanel dl only contains div > dt + dd", () => {
    const html = renderToStaticMarkup(<StatsPanel stats={computeStats(rows, now)} />);
    const dl = html.match(/<dl[^>]*>(.*?)<\/dl>/s)![1];
    expect(dl).not.toMatch(/<span/);
  });
});

describe("EventDetail demo gating", () => {
  it("source only uses demo rows behind the demo flag", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync("components/dashboard/EventDetail.tsx", "utf8");
    expect(src).toMatch(/if \(!demo\) \{\s*setState\(\{ kind: "offline" \}\)/);
    expect(src).toContain("Demo data");
    expect(src).not.toMatch(/error\.message/);
  });
});
