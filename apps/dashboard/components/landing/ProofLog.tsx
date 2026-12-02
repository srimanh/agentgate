import { BYPASSES, COMPARISON, type Cell } from "@/lib/proof";

const CELL: Record<Cell, string> = { yes: "Yes", no: "No", partial: "Partial" };

const NOW: Record<string, string> = {
  block: "text-block border-block",
  ask: "text-ask border-ask",
  ignored: "text-allow border-allow",
};

/**
 * WEB-3/WEB-5: bypasses found by our own adversarial review, each linked to its fix.
 * Rows reveal one by one; hover/focus expands before → now (now = today's engine
 * verdict, checked by test/landing-v3.test.ts).
 */
export function BypassLog() {
  return (
    <ol data-fx="rows" className="mt-10 border-t border-line">
      {BYPASSES.map((b, i) => (
        <li
          key={b.input}
          tabIndex={0}
          style={{ ["--i" as string]: i }}
          aria-label={`Bypass ${i + 1}: ${b.input}. ${b.fix}. Now ${b.now.verdict.toUpperCase()}${b.now.rule ? ` by ${b.now.rule}` : ""}.`}
          className="ag-row group border-b border-line py-4 outline-none transition-colors hover:bg-surface focus-visible:bg-surface focus-visible:shadow-[inset_2px_0_0_var(--ag-ask)]"
        >
          <div className="grid grid-cols-1 gap-x-6 gap-y-1 md:grid-cols-[3rem_minmax(0,1.1fr)_minmax(0,1.4fr)_5rem] md:items-baseline">
            <span className="ag-label tabular-nums transition-colors group-hover:text-block">
              {String(i + 1).padStart(2, "0")}
            </span>
            <code className="break-all font-mono text-sm text-text">{b.input}</code>
            <span className="text-sm text-muted">{b.fix}</span>
            <a
              href={b.href}
              target="_blank"
              rel="noreferrer"
              className="ag-label relative z-10 inline-flex min-h-11 items-center tabular-nums underline decoration-line underline-offset-4 hover:text-text md:justify-end"
            >
              PR #{b.pr}
            </a>
          </div>
          <div className="ag-row-more" aria-hidden>
            <div>
              <p className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-3 font-mono text-xs md:pl-[4.5rem]">
                <span className="text-muted">
                  before: <s className="decoration-block decoration-2">slipped through</s>
                </span>
                <span className="text-muted">→</span>
                <span
                  className={`break-all border px-1.5 py-0.5 font-bold uppercase ${NOW[b.now.verdict]}`}
                >
                  now: {b.now.verdict === "ignored" ? "field ignored" : b.now.verdict}
                  {b.now.rule ? ` · ${b.now.rule}` : ""}
                </span>
              </p>
            </div>
          </div>
        </li>
      ))}
    </ol>
  );
}

/** WEB-3: honest feature comparison. Neutral text, no verdict colours. */
export function ComparisonTable() {
  const notes = COMPARISON.rows.filter((r) => r.note);
  return (
    <div className="mt-10">
      <div className="overflow-x-auto border border-line">
        <table className="w-full min-w-[640px] border-collapse text-left text-sm">
          <caption className="sr-only">AgentGate compared with similar tools</caption>
          <thead>
            <tr className="border-b border-line bg-surface">
              <th scope="col" className="ag-label p-4 font-normal">
                Capability
              </th>
              {COMPARISON.tools.map((t, i) => (
                <th
                  key={t}
                  scope="col"
                  className={`p-4 font-mono text-xs uppercase tracking-label ${i === 0 ? "text-text" : "text-muted"}`}
                >
                  {t}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {COMPARISON.rows.map((r) => (
              <tr key={r.label} className="border-b border-line last:border-0">
                <th scope="row" className="p-4 font-normal text-text">
                  {r.label}
                  {r.note && <sup className="ml-1 text-muted">*</sup>}
                </th>
                {r.values.map((v, i) => (
                  <td
                    key={i}
                    className={`p-4 font-mono text-xs uppercase tracking-label ${i === 0 ? "text-text" : "text-muted"}`}
                  >
                    {CELL[v]}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="mt-4 space-y-1 text-xs leading-relaxed text-muted">
        {notes.map((r) => (
          <li key={r.label}>* {r.note}</li>
        ))}
        <li>
          Inspired by the category pioneered by destructive_command_guard and Claw Patrol. Different
          trade-offs, same goal; spot an error? Open a PR.
        </li>
      </ul>
    </div>
  );
}
