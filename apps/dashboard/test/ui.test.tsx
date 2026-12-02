import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { Badge, Card, NumberTicker, SectionLabel, Stat, Terminal, Ticker } from "@/components/ui";

describe("ui components", () => {
  it("Badge renders verdict", () => {
    const html = renderToStaticMarkup(<Badge verdict="block">block</Badge>);
    expect(html).toContain('data-verdict="block"');
    expect(html).toContain("text-block");
  });

  it("Card renders label and index", () => {
    const html = renderToStaticMarkup(
      <Card label="policy" index="01">
        body
      </Card>,
    );
    expect(html).toContain("policy");
    expect(html).toContain("body");
  });

  it("SectionLabel and Stat render", () => {
    expect(renderToStaticMarkup(<SectionLabel index="01">Index</SectionLabel>)).toContain("01");
    expect(renderToStaticMarkup(<Stat label="p95" value="142ms" />)).toContain("142ms");
  });

  it("Ticker duplicates items for marquee, hiding the copy from AT", () => {
    const html = renderToStaticMarkup(<Ticker items={["a", "b"]} />);
    expect(html.match(/<li/g)).toHaveLength(4);
    expect(html).toContain('aria-hidden="true"');
  });

  it("Terminal static mode shows final state with verdicts", () => {
    const html = renderToStaticMarkup(
      <Terminal
        animate={false}
        lines={[
          { kind: "cmd", text: 'psql -c "DROP TABLE users"' },
          { kind: "verdict", verdict: "block", text: "sql.no-drop" },
        ]}
      />,
    );
    expect(html).toContain("DROP TABLE users");
    expect(html).toContain("DENIED · sql.no-drop");
  });

  it("NumberTicker server-renders the final value (no layout shift, crawlable)", () => {
    expect(renderToStaticMarkup(<NumberTicker value={375} />)).toContain("375");
  });
});
