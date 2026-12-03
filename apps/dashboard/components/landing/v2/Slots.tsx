import { PlaygroundLazy } from "@/components/landing/PlaygroundLazy";
import { BypassLog, ComparisonTable } from "@/components/landing/ProofLog";

function Tag({ code, children }: { code: string; children: React.ReactNode }) {
  return (
    <p className="ag-label flex items-center gap-3">
      <span className="bg-text px-1.5 py-0.5 text-bg">[{code}]</span>
      <span>{children}</span>
      <span aria-hidden className="h-px flex-1 bg-line" />
    </p>
  );
}

const H2 = "font-cond text-[2.6rem] font-bold uppercase leading-[0.92] sm:text-6xl lg:text-7xl";

/** Playground (#96): real engine + default policy, lazy chunk. */
export function PlaygroundSlot() {
  return (
    <div id="playground" className="scroll-mt-4">
      <Tag code="LIVE_ENGINE">Playground</Tag>
      <div className="mt-8 flex flex-wrap items-end justify-between gap-6">
        <h2 id="playground-h" data-split className={H2}>
          Try to break it.
        </h2>
        <p className="max-w-sm text-sm leading-relaxed text-muted">
          The real engine and default policy, compiled into this page. No data leaves your browser.
        </p>
      </div>
      <div className="mt-10">
        <PlaygroundLazy />
      </div>
      <a
        href="https://github.com/srimanh/agentgate/security/advisories/new"
        target="_blank"
        rel="noreferrer"
        className="ag-label mt-4 inline-flex min-h-11 items-center gap-2 text-text underline decoration-block underline-offset-4 hover:decoration-text"
      >
        Found a bypass? Report it ↗
      </a>
    </div>
  );
}

const night = (labelledBy: string, children: React.ReactNode, id?: string) => (
  <section id={id} aria-labelledby={labelledBy} data-chapter="night" className="ag-night">
    <div className="mx-auto max-w-7xl px-5 py-20 sm:px-8 lg:py-28 [&>*]:min-w-0">{children}</div>
  </section>
);

/** Night chapter: live playground. */
export function PlaygroundChapter() {
  return night("playground-h", <PlaygroundSlot />);
}

/** Night chapter: bypass log (#96). */
export function BypassChapter() {
  return night(
    "bypass-h",
    <div>
      <Tag code="BYPASS_LOG">Found in ourselves</Tag>
      <div className="mt-8 flex flex-wrap items-end justify-between gap-6">
        <h2 id="bypass-h" data-split className={H2}>
          10 bypasses. All fixed.
        </h2>
        <p className="max-w-sm text-sm leading-relaxed text-muted">
          Adversarial review on every engine PR. Each bypass was fixed before merge and is now a
          regression test.
        </p>
      </div>
      <BypassLog />
    </div>,
    "proof",
  );
}

/** Night chapter: honest comparison. */
export function CompareChapter() {
  return night(
    "compare-h",
    <div>
      <Tag code="COMPARISON">Honest comparison</Tag>
      <h2 id="compare-h" data-split className={`mt-8 ${H2}`}>
        Where AgentGate fits.
      </h2>
      <ComparisonTable />
    </div>,
  );
}
