import { Badge } from "@/components/ui";
import { INCIDENTS } from "@/lib/proof";

/** WEB-3: real incidents, each with its public source and the rule that stops it. */
export function IncidentWall() {
  return (
    <ol className="mt-12 grid border-l border-t border-line sm:grid-cols-2 lg:grid-cols-3">
      {INCIDENTS.map((x, i) => (
        <li
          key={x.title}
          className="flex flex-col gap-4 border-b border-r border-line bg-bg/80 p-5 sm:p-6 lg:first:col-span-2"
        >
          <div className="flex items-center justify-between gap-3">
            <span className="ag-label tabular-nums">
              {String(i + 1).padStart(2, "0")} · {x.date}
            </span>
            <Badge verdict={x.verdict}>{x.verdict === "block" ? "blocked" : "asks human"}</Badge>
          </div>
          <h3 className="font-display text-2xl font-semibold tracking-tight">{x.title}</h3>
          <p className="text-sm leading-relaxed text-muted">{x.what}</p>
          <p className="mt-auto border-t border-line pt-4 font-mono text-xs leading-relaxed text-text">
            <span className="ag-label mr-2">stopped by</span>
            {x.stoppedBy}
          </p>
          <a
            href={x.source}
            target="_blank"
            rel="noreferrer"
            className="ag-label inline-flex min-h-11 items-center underline decoration-line underline-offset-4 transition-colors hover:text-text"
          >
            Source: {x.sourceLabel} ↗
          </a>
        </li>
      ))}
    </ol>
  );
}
