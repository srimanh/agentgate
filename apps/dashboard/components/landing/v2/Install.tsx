import Link from "next/link";
import { CopyCommand } from "@/components/landing/CopyCommand";
import { site } from "@/lib/site";

const STEPS = [
  {
    n: "01",
    t: "Install the hook",
    c: "npx agentgate init",
    d: "Adds a pre-tool hook for Claude Code and writes agentgate.yaml.",
  },
  {
    n: "02",
    t: "Mark production",
    c: "production_targets: [prod-db]",
    d: "Tell the gate which MCP servers are production. Writes there ask a human.",
  },
  {
    n: "03",
    t: "Connect Slack",
    c: "agentgate approval --slack",
    d: "Approvals land in your on-call channel. Every decision lands in the dashboard.",
  },
] as const;

/** Chapter 10 (night): install in three steps + CTA. */
export function Install() {
  return (
    <section id="install" aria-labelledby="install-h" className="ag-night border-t-2 border-text">
      <div className="mx-auto max-w-7xl px-5 py-20 sm:px-8 lg:py-28">
        <p className="ag-label flex items-center gap-3">
          <span className="bg-text px-1.5 py-0.5 text-bg">[INSTALL]</span>
          <span>About sixty seconds</span>
          <span aria-hidden className="h-px flex-1 bg-line" />
        </p>
        <h2
          id="install-h"
          data-fx="rise"
          className="mt-8 font-cond text-[2.6rem] font-bold uppercase leading-[0.92] sm:text-6xl lg:text-7xl"
        >
          Put a gate in front of your agent <span className="text-allow">today.</span>
        </h2>
        <ol data-fx="stagger" className="mt-14 grid border border-line md:grid-cols-3">
          {STEPS.map((s) => (
            <li
              key={s.n}
              className="flex flex-col gap-4 border-line bg-surface p-6 max-md:[&:not(:last-child)]:border-b md:[&:not(:last-child)]:border-r"
            >
              <span className="font-cond text-6xl font-bold leading-none text-amber">{s.n}</span>
              <h3 className="font-cond text-2xl font-bold uppercase">{s.t}</h3>
              <p className="text-sm leading-relaxed text-muted">{s.d}</p>
              <code className="mt-auto block truncate border-t border-line pt-4 text-[13px] text-text">
                $ {s.c}
              </code>
            </li>
          ))}
        </ol>
        <div className="mt-10 flex flex-wrap items-center gap-4">
          <CopyCommand command={site.install} />
          <Link
            href="/dashboard"
            className="ag-label border border-text bg-text px-5 py-3.5 font-bold text-bg transition-colors hover:bg-transparent hover:text-text"
          >
            Open dashboard →
          </Link>
          <a
            href={site.repo}
            target="_blank"
            rel="noreferrer"
            className="ag-label border border-line px-5 py-3.5 text-text transition-colors hover:border-text"
          >
            Star on GitHub ↗
          </a>
        </div>
      </div>
    </section>
  );
}
