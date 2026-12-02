import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { FeedTable } from "@/components/dashboard/FeedTable";
import { StatsPanel } from "@/components/dashboard/StatsPanel";
import { demoEvents } from "@/lib/demo";
import { computeStats } from "@/lib/feed";

describe("dashboard components", () => {
  const now = Date.parse("2024-01-02T00:00:00Z");
  const rows = demoEvents(now);

  it("FeedTable links rows to detail and colours verdicts", () => {
    const html = renderToStaticMarkup(<FeedTable rows={rows} fresh={new Set([rows[0].id])} />);
    expect(html).toContain(`href="/dashboard/events/${rows[0].id}"`);
    expect(html).toContain('data-verdict="block"');
    expect(html).toContain('data-verdict="allow"');
    expect(html).toContain('data-verdict="ask"');
    expect(html.match(/ag-row-in/g)).toHaveLength(1);
  });

  it("StatsPanel shows counts and top rules", () => {
    const html = renderToStaticMarkup(<StatsPanel stats={computeStats(rows, now)} />);
    expect(html).toContain(">10<");
    expect(html).toContain("sql.no-drop");
  });

  it("StatsPanel empty state", () => {
    const html = renderToStaticMarkup(<StatsPanel stats={computeStats([], now)} />);
    expect(html).toContain("No rules triggered yet.");
  });
});
