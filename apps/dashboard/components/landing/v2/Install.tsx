import Link from "next/link";
import { CopyCommand } from "@/components/landing/CopyCommand";
import { TRY } from "@/lib/landing-rules";
import { site } from "@/lib/site";

const STEPS = [
  {
    n: "01",
    t: "Build locally",
    c: site.install,
    d: `${site.installNotice} Run \`node packages/agentgate/dist/cli/index.js init\` in your repo.`,
  },
  {
    n: "02",
    t: "Mark production",
    c: "production_targets: [prod-db]",
    label: "in agentgate.yaml",
    d: "Tell the gate which databases and MCP servers are production. Writes there ask a human.",
  },
  {
    n: "03",
    t: "Try it",
    c: TRY.cmd,
    label: TRY.out,
    d: "Run any command or SQL through the gate without an agent and see the verdict and rule id.",
  },
] as const;

/** Chapter 10 (night): install in three steps + CTA. */
export function Install() {
  return (
    <section
      id="install"
      aria-labelledby="install-h"
      data-chapter="night"
      className="ag-night border-t-2 border-text"
    >
      <div className="mx-auto max-w-7xl px-5 py-20 sm:px-8 lg:py-28">
        <p className="ag-label flex items-center gap-3">
          <span className="bg-text px-1.5 py-0.5 text-bg">[INSTALL]</span>
          <span>About sixty seconds</span>
          <span aria-hidden className="h-px flex-1 bg-line" />
        </p>
        <h2
          id="install-h"
          data-split
          className="mt-8 font-cond text-[2.6rem] font-bold uppercase leading-[0.92] sm:text-6xl lg:text-7xl"
        >
          Put a gate in front of your agent <span className="text-allow">today.</span>
        </h2>
        <ol data-fx="stagger" className="mt-14 grid border border-line md:grid-cols-3">
          {STEPS.map((s) => (
            <li
              key={s.n}
              className="flex flex-col gap-4 border-line bg-surface p-6 transition-colors hover:bg-[#121214] max-md:[&:not(:last-child)]:border-b md:[&:not(:last-child)]:border-r"
            >
              <span className="font-cond text-6xl font-bold leading-none text-amber">{s.n}</span>
              <h3 className="font-cond text-2xl font-bold uppercase">{s.t}</h3>
              <p className="text-sm leading-relaxed text-muted">{s.d}</p>
              <div className="mt-auto border-t border-line pt-4 font-mono text-[13px]">
                {"label" in s && s.n === "02" && <p className="ag-label mb-1">{s.label}</p>}
                <code className="block break-words text-text">
                  {s.n === "02" ? "" : "$ "}
                  {s.c}
                </code>
                {"label" in s && s.n === "03" && <p className="mt-2 text-block">→ {s.label}</p>}
              </div>
            </li>
          ))}
        </ol>
        <div className="mt-10 flex flex-wrap items-center gap-4">
          <CopyCommand command={site.install} />
          <Link
            href="/dashboard"
            data-magnetic
            className="ag-label border border-text bg-text px-5 py-3.5 font-bold text-bg transition-colors hover:bg-transparent hover:text-text"
          >
            Open dashboard →
          </Link>
          <a
            href={site.repo}
            target="_blank"
            rel="noreferrer"
            data-magnetic
            data-cursor="STAR"
            className="ag-label border border-line px-5 py-3.5 text-text transition-colors hover:border-text"
          >
            Star on GitHub ↗
          </a>
        </div>
        <p className="mt-4 text-xs text-muted">{site.installNotice}</p>
      </div>
    </section>
  );
}
