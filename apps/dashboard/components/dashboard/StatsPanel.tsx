import { Card } from "@/components/ui";
import type { Stats } from "@/lib/feed";

const CARDS = [
  { key: "total", label: "Total actions", tone: "text-text" },
  { key: "allow", label: "Allowed", tone: "text-allow" },
  { key: "ask", label: "Asked", tone: "text-ask" },
  { key: "block", label: "Blocked", tone: "text-block" },
] as const;

/** DSH-3: last-24h counts + top 5 rules. */
export function StatsPanel({ stats }: { stats: Stats }) {
  const max = stats.topRules[0]?.count ?? 1;
  return (
    <div className="grid gap-px border border-line bg-line lg:grid-cols-[2fr_1fr]">
      <dl className="grid grid-cols-2 gap-px bg-line sm:grid-cols-4">
        {CARDS.map((c) => (
          <div key={c.key} className="flex flex-col gap-3 bg-surface p-4">
            <dt className="ag-label">{c.label}</dt>
            <dd className={`font-display text-4xl font-semibold tabular-nums ${c.tone}`}>
              {stats[c.key].toLocaleString("en-US")}
            </dd>
            <span className="ag-label text-muted">last 24h</span>
          </div>
        ))}
      </dl>
      <Card label="Top rules · 24h" className="border-0">
        {stats.topRules.length === 0 ? (
          <p className="text-sm text-muted">No rules triggered yet.</p>
        ) : (
          <ol className="flex flex-col gap-2 text-sm">
            {stats.topRules.map((r, i) => (
              <li key={r.rule} className="grid grid-cols-[1.5rem_1fr_auto] items-center gap-2">
                <span className="tabular-nums text-muted">{String(i + 1).padStart(2, "0")}</span>
                <span className="relative truncate">
                  <span
                    aria-hidden
                    className="absolute inset-y-0 left-0 bg-text/10"
                    style={{ width: `${(r.count / max) * 100}%` }}
                  />
                  <span className="relative px-1">{r.rule}</span>
                </span>
                <span className="tabular-nums">{r.count}</span>
              </li>
            ))}
          </ol>
        )}
      </Card>
    </div>
  );
}
