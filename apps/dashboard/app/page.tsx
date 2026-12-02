import Link from "next/link";
import { CopyCommand } from "@/components/landing/CopyCommand";
import { HeroBackdrop } from "@/components/landing/HeroBackdrop";
import { HowItWorks } from "@/components/landing/HowItWorks";
import { MobileMenu } from "@/components/landing/MobileMenu";
import { SmoothScroll } from "@/components/landing/SmoothScroll";
import { Motion } from "@/components/landing/v3/Motion";
import { replay } from "@/components/landing/replay";
import { CaseFile } from "@/components/landing/v2/CaseFile";
import { Evidence } from "@/components/landing/v2/Evidence";
import { HumanLoop } from "@/components/landing/v2/HumanLoop";
import { Install } from "@/components/landing/v2/Install";
import { Manifesto } from "@/components/landing/v2/Manifesto";
import { PolicyCode } from "@/components/landing/v2/PolicyCode";
import { ScrollFx } from "@/components/landing/v2/ScrollFx";
import { LiveChapter } from "@/components/landing/v2/Slots";
import { Verdicts } from "@/components/landing/v2/Verdicts";
import { WhyItHappens } from "@/components/landing/v2/WhyItHappens";
import { BootScreen, GridBackground, SectionLabel, Stat, Terminal, Ticker } from "@/components/ui";
import { site } from "@/lib/site";

const BOOT = ["agentgate v0.1", "loading policy… ok", "hook online ✓"];

function external(href: string) {
  return href.startsWith("http");
}

export default function Home() {
  return (
    <>
      <BootScreen lines={BOOT} />
      <SmoothScroll />
      <ScrollFx />
      <Motion />
      <GridBackground />
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:bg-text focus:px-3 focus:py-2 focus:text-bg"
      >
        Skip to content
      </a>

      <header className="relative z-50 border-b border-line bg-bg">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-6 px-5 py-1 sm:px-8">
          <Link
            href="/"
            className="relative z-50 flex min-h-11 items-center gap-2.5 font-display text-lg font-bold tracking-tight"
          >
            <span aria-hidden className="grid h-5 w-5 grid-cols-3 gap-px">
              <span className="bg-allow" />
              <span className="bg-ask" />
              <span className="bg-block" />
            </span>
            <span>
              {site.name}{" "}
              <span className="font-mono text-[11px] font-normal tracking-label text-label">
                {site.version}
                <span className="max-sm:hidden"> · by {site.team}</span>
              </span>
            </span>
          </Link>
          <nav aria-label="Primary" className="hidden md:block">
            <ul className="flex items-center gap-7">
              {site.nav.map((n) => (
                <li key={n.label}>
                  <a
                    href={n.href}
                    {...(external(n.href) ? { target: "_blank", rel: "noreferrer" } : {})}
                    className="ag-label relative inline-flex min-h-11 items-center transition-colors after:absolute after:inset-x-0 after:bottom-2.5 after:h-px after:origin-left after:scale-x-0 after:bg-text after:transition-transform hover:text-text hover:after:scale-x-100 focus-visible:text-text"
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
          <MobileMenu items={site.nav} meta={`${site.name} ${site.version} · ${site.coords}`} />
        </div>
      </header>

      <main id="main">
        <div className="relative isolate">
          <HeroBackdrop />
          <section
            id="product"
            className="relative mx-auto grid max-w-7xl gap-12 px-5 pb-20 pt-14 sm:px-8 lg:grid-cols-[1.05fr_1fr] lg:gap-14 lg:pt-20"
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
                  data-magnetic
                  data-cursor="OPEN"
                  className="ag-label border border-line px-4 py-3.5 text-text transition-colors hover:border-text hover:bg-text hover:text-bg active:scale-95"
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
            <a
              href="#case-file"
              className="ag-label absolute bottom-5 left-1/2 hidden -translate-x-1/2 items-center gap-2 hover:text-text lg:flex"
            >
              Read the incident report{" "}
              <span aria-hidden className="ag-cue inline-block">
                ↓
              </span>
            </a>
          </section>
        </div>

        <Ticker items={site.incidents} />

        <CaseFile />
        <Evidence />
        <WhyItHappens />

        <section
          aria-labelledby="how"
          data-chapter="night"
          className="ag-night border-t-2 border-text"
        >
          <HowItWorks />
        </section>

        <Verdicts />
        <LiveChapter />
        <HumanLoop />
        <PolicyCode />
        <Install />
        <Manifesto />
      </main>

      <footer className="border-t border-line bg-bg/80">
        <div className="mx-auto grid max-w-7xl gap-10 px-5 py-12 sm:px-8 md:grid-cols-[2fr_1fr]">
          <nav aria-label="Footer index">
            <p className="ag-label mb-5">Index</p>
            <ol className="grid gap-x-10 gap-y-1 sm:grid-cols-2">
              {[
                { label: "Product", href: "#product" },
                { label: "Case files", href: "#case-file" },
                { label: "Playground", href: "#playground" },
                { label: "Slack approvals", href: "#slack" },
                { label: "Install", href: "#install" },
                { label: "Dashboard", href: "/dashboard" },
                { label: "GitHub", href: site.repo },
                { label: "Security policy", href: `${site.repo}/blob/main/SECURITY.md` },
                { label: "Changelog", href: `${site.repo}/blob/main/CHANGELOG.md` },
              ].map((l, i) => (
                <li key={l.label} className="border-b border-line">
                  <a
                    href={l.href}
                    className="group flex min-h-11 items-center gap-4 font-display text-xl tracking-tight hover:text-text"
                  >
                    <span className="font-mono text-xs text-label tabular-nums">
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
          <div className="flex flex-col justify-end gap-2 font-mono text-xs uppercase tracking-label text-label md:items-end">
            <p>
              {site.name} {site.version}
            </p>
            <p>{site.coords}</p>
            <p>MIT licensed</p>
          </div>
        </div>
        <div className="mx-auto max-w-7xl border-t border-line px-5 py-12 sm:px-8">
          <p className="ag-label">Credits</p>
          <p
            data-split
            className="mt-4 font-cond text-4xl font-bold uppercase leading-[0.95] sm:text-6xl lg:text-7xl"
          >
            Built by <span className="text-block">{site.team}</span>
          </p>
          <p className="mt-5 max-w-4xl font-display text-xl leading-snug text-text sm:text-2xl">
            {site.members.map((m) => m.name).join(" · ")}, {site.event}
          </p>
          <ul className="mt-6 flex flex-wrap gap-3">
            {site.members.map((m) => (
              <li key={m.gh}>
                <a
                  href={`https://github.com/${m.gh}`}
                  target="_blank"
                  rel="noreferrer"
                  data-cursor="GITHUB"
                  className="ag-label inline-flex min-h-11 items-center gap-2 border border-line px-3 text-text transition hover:-translate-y-0.5 hover:border-text active:translate-y-0"
                >
                  @{m.gh} ↗
                </a>
              </li>
            ))}
            <li>
              <span className="ag-label inline-flex min-h-11 items-center px-3">
                {site.name} {site.version}
              </span>
            </li>
          </ul>
        </div>
      </footer>
    </>
  );
}
