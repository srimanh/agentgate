import type { FeedFilter } from "@/lib/feed";
import { cn } from "@/components/ui";

const VERDICTS = ["all", "allow", "ask", "block"] as const;
const TOOLS = ["all", "sql", "shell", "http", "file"] as const;
const tone = { all: "text-text", allow: "text-allow", ask: "text-ask", block: "text-block" };

export function FeedFilters({
  value,
  onChange,
}: {
  value: Required<FeedFilter>;
  onChange: (f: Required<FeedFilter>) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <fieldset className="flex border border-line">
        <legend className="sr-only">Verdict</legend>
        {VERDICTS.map((v) => (
          <button
            key={v}
            type="button"
            aria-pressed={value.verdict === v}
            onClick={() => onChange({ ...value, verdict: v })}
            className={cn(
              "ag-label border-r border-line px-3 py-1.5 last:border-r-0 hover:text-text focus-visible:outline focus-visible:outline-1 focus-visible:outline-ask",
              value.verdict === v && cn("bg-text/10", tone[v]),
            )}
          >
            {v}
          </button>
        ))}
      </fieldset>
      <label className="flex items-center gap-2">
        <span className="ag-label">Tool</span>
        <select
          value={value.tool}
          onChange={(e) =>
            onChange({ ...value, tool: e.target.value as FeedFilter["tool"] & string })
          }
          className="border border-line bg-surface px-2 py-1 text-sm uppercase focus:outline focus:outline-1 focus:outline-ask"
        >
          {TOOLS.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
      </label>
      <label className="flex min-w-[14rem] flex-1 items-center gap-2 border border-line bg-surface px-2 focus-within:outline focus-within:outline-1 focus-within:outline-ask">
        <span aria-hidden className="text-muted">
          /
        </span>
        <span className="sr-only">Search</span>
        <input
          type="search"
          value={value.search}
          onChange={(e) => onChange({ ...value, search: e.target.value })}
          placeholder="search command, user, rule, target"
          className="w-full bg-transparent py-1.5 text-sm placeholder:text-muted focus:outline-none"
        />
      </label>
    </div>
  );
}
