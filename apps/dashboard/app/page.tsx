import Link from "next/link";
import { CopyCommand } from "@/components/landing/CopyCommand";
import { replay } from "@/components/landing/replay";
import {
  Badge,
  BootScreen,
  Card,
  GridBackground,
  SectionLabel,
  Stat,
  Terminal,
  Ticker,
} from "@/components/ui";
import { site } from "@/lib/site";

const BOOT = ["agentgate v0.1", "loading policy… ok", "packs armed: core ✓", "hook online ✓"];

const VERDICTS = [
  {
    v: "allow" as const,
    title: "Allow",
    body: "Safe, read-only and in-policy actions run with zero friction.",
  },
  {
    v: "ask" as const,
    title: "Ask",
    body: "Risky actions pause and ping a human in Slack for one-tap approval.",
  },
  {
    v: "block" as const,
    title: "Block",
    body: "Destructive or exfiltrating actions are denied before they execute.",
  },
];

function external(href: string) {
  return href.startsWith("http");
}

export default function Home() {
  return (
    <>
      <BootScreen lines={BOOT} />
      <GridBackground />
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:bg-text focus:px-3 focus:py-2 focus:text-bg"
      >
        Skip to content
      </a>

      <header className="border-b border-line bg-bg/80">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-6 px-5 py-4 sm:px-8">
          <Link
            href="/"
            className="flex items-center gap-2.5 font-display text-lg font-bold tracking-tight"
          >
            <span aria-hidden className="grid h-5 w-5 grid-cols-3 gap-px">
              <span className="bg-allow" />
              <span className="bg-ask" />
              <span className="bg-block" />
            </span>
            {site.name}
          </Link>
          <nav aria-label="Primary" className="hidden md:block">
            <ul className="flex items-center gap-7">
              {site.nav.map((n) => (
                <li key={n.label}>
                  <a
                    href={n.href}
                    {...(external(n.href) ? { target: "_blank", rel: "noreferrer" } : {})}
                    className="ag-label transition-colors hover:text-text"
                  >
                    {n.label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
          <p className="ag-label hidden items-center gap-2 lg:flex">
            <span aria-hidden className="h-1.5 w-1.5 animate-pulse bg-allow" />
            hook online · {site.version}
          </p>
          <a
            href="/dashboard"
            className="ag-label border border-line px-3 py-1.5 hover:text-text md:hidden"
          >
            Dashboard
          </a>
        </div>
      </header>

      <main id="main">
        <section
          id="product"
          className="mx-auto grid max-w-7xl gap-12 px-5 pb-16 pt-14 sm:px-8 lg:grid-cols-[1.05fr_1fr] lg:gap-14 lg:pt-24"
        >
          <div className="flex flex-col">
            <SectionLabel index="01">Runtime firewall for AI agents</SectionLabel>
            <h1 className="mt-8 font-display text-[2.6rem] font-semibold leading-[0.98] tracking-tightest sm:text-6xl xl:text-7xl">
              Your AI agent just tried to{" "}
              <code className="whitespace-nowrap border-b-4 border-block font-mono text-[0.78em] font-bold tracking-tight text-block">
                DROP TABLE users
              </code>
              .
            </h1>
            <p className="mt-7 max-w-xl text-base leading-relaxed text-muted sm:text-lg">
              AgentGate checks every agent action before it runs:{" "}
              <span className="text-allow">allow</span>,{" "}
              <span className="text-ask">ask a human in Slack</span>, or{" "}
              <span className="text-block">block</span>.
            </p>
            <div className="mt-9 flex flex-wrap items-center gap-4">
              <CopyCommand command={site.install} />
              <Link
                href="/dashboard"
                className="ag-label border border-line px-4 py-3.5 text-text transition-colors hover:border-text"
              >
                Open dashboard →
              </Link>
            </div>
            <dl className="mt-auto flex flex-wrap gap-x-6 gap-y-2 border-t border-line pt-5 max-lg:mt-12">
              {site.metrics.map((m) => (
                <Stat key={m.label} label={m.label} value={m.value} />
              ))}
            </dl>
          </div>

          <div id="replay" className="flex flex-col gap-3">
            <SectionLabel index="02">Live replay</SectionLabel>
            <Terminal lines={replay} />
            <p className="ag-label">Works with Claude Code · Cursor · Codex</p>
          </div>
        </section>

        <Ticker items={site.incidents} />

        <section aria-labelledby="verdicts" className="mx-auto max-w-7xl px-5 py-20 sm:px-8">
          <SectionLabel index="03">Three verdicts</SectionLabel>
          <h2
            id="verdicts"
            className="mt-6 max-w-2xl font-display text-3xl font-semibold tracking-tightest sm:text-4xl"
          >
            One gate. Three answers. Every action.
          </h2>
          <div className="mt-10 grid gap-px border border-line bg-line md:grid-cols-3">
            {VERDICTS.map((x, i) => (
              <article key={x.v} className="bg-bg p-6">
                <div className="flex items-center justify-between">
                  <Badge verdict={x.v}>{x.title}</Badge>
                  <span className="ag-label tabular-nums">0{i + 1}</span>
                </div>
                <p className="mt-6 text-sm leading-relaxed text-muted">{x.body}</p>
              </article>
            ))}
          </div>
          <Card label="policy.yaml" index="core" className="mt-10 max-w-xl">
            <pre className="overflow-x-auto text-[13px] leading-relaxed text-muted">
              <code>
                <span className="text-text">sql.no-drop</span>:{"  "}
                <span className="text-block">block</span>
                {"\n"}
                <span className="text-text">sql.select</span>:{"   "}
                <span className="text-allow">allow</span>
                {"\n"}
                <span className="text-text">prod.*</span>:{"       "}
                <span className="text-ask">ask</span> → slack:#eng-oncall
              </code>
            </pre>
          </Card>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto grid max-w-7xl gap-10 px-5 py-12 sm:px-8 md:grid-cols-[2fr_1fr]">
          <nav aria-label="Footer index">
            <p className="ag-label mb-5">Index</p>
            <ol className="grid gap-x-10 gap-y-3 sm:grid-cols-2">
              {[
                { label: "Product", href: "#product" },
                { label: "Playground", href: "#replay" },
                { label: "Dashboard", href: "/dashboard" },
                { label: "GitHub", href: site.repo },
                { label: "Security policy", href: `${site.repo}/blob/main/SECURITY.md` },
                { label: "Changelog", href: `${site.repo}/blob/main/CHANGELOG.md` },
              ].map((l, i) => (
                <li key={l.label} className="border-b border-line pb-3">
                  <a
                    href={l.href}
                    className="group flex items-baseline gap-4 font-display text-xl tracking-tight hover:text-text"
                  >
                    <span className="font-mono text-[11px] text-muted tabular-nums">
                      {String(i + 1).padStart(2, "0")}
                    </span>
                    <span className="transition-transform group-hover:translate-x-1">
                      {l.label}
                    </span>
                  </a>
                </li>
              ))}
            </ol>
          </nav>
          <div className="flex flex-col justify-end gap-2 font-mono text-[11px] uppercase tracking-label text-muted md:items-end">
            <p>
              {site.name} {site.version}
            </p>
            <p>{site.coords}</p>
            <p>MIT licensed</p>
          </div>
        </div>
      </footer>
    </>
  );
}
