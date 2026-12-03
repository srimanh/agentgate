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
import { BypassChapter, CompareChapter, PlaygroundChapter } from "@/components/landing/v2/Slots";
import { Verdicts } from "@/components/landing/v2/Verdicts";
import { WhyItHappens } from "@/components/landing/v2/WhyItHappens";
import { Footer } from "@/components/landing/v4/Footer";
import { Scenes } from "@/components/landing/v4/Scenes";
import { Statement } from "@/components/landing/v4/Statement";
import { Chapter } from "@/components/landing/v5/Stack";
import { GridBackground, SectionLabel, Stat, Terminal, Ticker } from "@/components/ui";
import { site } from "@/lib/site";

const H1 = "Your AI agent just tried to".split(" ");

function external(href: string) {
  return href.startsWith("http");
}

export default function Home() {
  return (
    <>
      <SmoothScroll />
      <ScrollFx />
      <Motion />
      <Scenes />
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
            <span>{site.name}</span>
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
            Open source · MIT
          </p>
          <MobileMenu items={site.nav} meta={`${site.name} · open source · MIT`} />
        </div>
      </header>

      <main id="main">
        <Chapter tone="night">
          <div className="relative isolate ag-night">
            <HeroBackdrop />
            <section
              id="product"
              className="relative mx-auto grid max-w-7xl gap-12 px-5 pb-20 pt-14 sm:px-8 lg:grid-cols-[1.05fr_1fr] lg:gap-14 lg:pt-20"
            >
              <div className="flex flex-col">
                <SectionLabel index="01">A safety gate for AI coding agents</SectionLabel>
                <h1 className="mt-8 font-display text-[2.6rem] font-semibold leading-[0.98] tracking-tightest sm:text-6xl xl:text-7xl">
                  {H1.map((w, i) => (
                    <span key={i}>
                      <span className="hero-w">
                        <span style={{ ["--i" as string]: i }}>{w}</span>
                      </span>{" "}
                    </span>
                  ))}
                  <code className="hero-fade whitespace-nowrap border-b-4 border-block font-mono text-[0.78em] font-bold tracking-tight text-block">
                    DROP TABLE users
                  </code>
                  .
                </h1>
                <p className="hero-fade mt-7 max-w-xl text-base leading-relaxed text-muted sm:text-lg">
                  AI coding agents now run real commands on real systems. AgentGate checks every
                  action before it runs. Safe ones go through (
                  <span className="text-allow">allow</span>
                  ), risky ones <span className="text-ask">wait for a human in Slack</span>,
                  dangerous ones are <span className="text-block">blocked</span>.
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
                <p className="hero-fade mt-3 text-xs text-muted">
                  {site.installNotice}{" "}
                  <a
                    href={`${site.repo}#quick-start`}
                    target="_blank"
                    rel="noreferrer"
                    className="underline hover:text-text"
                  >
                    Development setup ↗
                  </a>
                </p>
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
                What went wrong for real people{" "}
                <span aria-hidden className="ag-cue inline-block">
                  ↓
                </span>
              </a>
            </section>

            <Ticker items={site.incidents} />
          </div>
        </Chapter>

        <Chapter tone="paper" from="night">
          <CaseFile />
        </Chapter>
        <Chapter tone="paper">
          <Evidence />
        </Chapter>
        <Chapter tone="night" from="paper">
          <WhyItHappens />
        </Chapter>
        <Chapter tone="paper" from="night">
          <Statement />
        </Chapter>
        <Chapter tone="night" from="paper">
          <section aria-labelledby="how" data-chapter="night" className="ag-night">
            <HowItWorks />
          </section>
        </Chapter>
        <Chapter tone="paper" from="night">
          <Verdicts />
        </Chapter>
        <Chapter tone="paper">
          <HumanLoop />
          <PolicyCode />
        </Chapter>
        <Chapter tone="night" from="paper">
          <Install />
        </Chapter>
        <Chapter tone="night">
          <PlaygroundChapter />
        </Chapter>
        <Chapter tone="night">
          <BypassChapter />
        </Chapter>
        <Chapter tone="night">
          <CompareChapter />
        </Chapter>
        <Chapter tone="paper" from="night">
          <Manifesto />
        </Chapter>
        <Chapter tone="night" from="paper">
          <Footer />
        </Chapter>
      </main>
    </>
  );
}
