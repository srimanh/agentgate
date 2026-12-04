import Link from "next/link";
import { Badge } from "@/components/ui";
import { eventHref, truncate, type FeedEvent } from "@/lib/feed";
import { clock } from "./format";

/** DSH-1: console-styled feed. Rows marked `fresh` slide in via CSS (`.ag-row-in`). */
export function FeedTable({
  rows,
  fresh,
  demo = false,
}: {
  rows: FeedEvent[];
  fresh: Set<string>;
  demo?: boolean;
}) {
  return (
    <div className="overflow-x-auto border border-line bg-surface">
      <table className="w-full min-w-[860px] border-collapse text-left text-sm">
        <thead>
          <tr className="border-b border-line">
            {["Time", "User", "Tool", "Command", "Policy verdict", "Rule", "Target"].map((h) => (
              <th key={h} scope="col" className="ag-label px-3 py-2 font-normal">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((e) => (
            <tr
              key={e.id}
              className={`group relative border-b border-line/70 hover:bg-text/[0.03] ${
                fresh.has(e.id) ? `ag-row-in ag-row-${e.decision}` : ""
              }`}
            >
              <td className="whitespace-nowrap px-3 py-2 tabular-nums text-muted">
                {clock(e.created_at)}
              </td>
              <td className="whitespace-nowrap px-3 py-2">{e.user}</td>
              <td className="px-3 py-2 uppercase text-muted">{e.tool}</td>
              <td className="max-w-[28rem] px-3 py-2">
                <Link
                  href={eventHref(e.id, demo)}
                  className="block truncate text-text after:absolute after:inset-0 focus-visible:outline-none group-focus-within:underline"
                  title={e.input}
                >
                  <span aria-hidden className="text-muted">
                    ${" "}
                  </span>
                  {truncate(e.input, 80)}
                </Link>
              </td>
              <td className="px-3 py-2">
                <Badge verdict={e.decision}>{e.decision}</Badge>
              </td>
              <td className="whitespace-nowrap px-3 py-2 text-muted">{e.rule}</td>
              <td className="max-w-[12rem] truncate px-3 py-2 text-muted">{e.target ?? "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
