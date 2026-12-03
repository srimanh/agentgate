import { site } from "@/lib/site";
import { FileTag, PaperChapter } from "./Paper";

/** Closing chapter (paper): project voice, no names. Open source, MIT, built in the open. */
export function Manifesto() {
  return (
    <PaperChapter labelledBy="manifesto">
      <div className="mx-auto max-w-4xl px-5 py-24 sm:px-8 lg:py-32">
        <FileTag code="OPEN_SOURCE">Built in the open</FileTag>
        <h2
          id="manifesto"
          data-split
          className="mt-10 font-cond text-5xl font-bold uppercase leading-[0.92] sm:text-7xl"
        >
          Open source. MIT. <span className="text-crimson">Built in the open.</span>
        </h2>
        <div data-fx="rise" className="mt-10 space-y-6 text-xl leading-[1.7] sm:text-2xl">
          <p>
            Coding agents are great. The stories above happened to careful people using good tools.
            The fix isn’t to trust the model more, or to stop using it. It’s a gate: small, boring,
            always on, and reviewed like any other code.
          </p>
          <p>
            Every rule is readable. Every bypass we find becomes a test. If you can break it, we
            want to know. If an action can’t be undone, a human should see it first.
          </p>
        </div>
        <div className="mt-12 flex flex-wrap items-center gap-4 border-t-2 border-line pt-8">
          <a
            href={site.repo}
            target="_blank"
            rel="noreferrer"
            data-magnetic
            data-cursor="STAR"
            className="ag-tag inline-flex min-h-11 items-center gap-2 border-2 border-line bg-text px-5 py-3 font-bold text-bg transition hover:-translate-y-0.5 hover:shadow-[4px_4px_0_0_#97192c]"
          >
            ★ Star on GitHub
          </a>
          <a
            href={`${site.repo}/blob/main/CONTRIBUTING.md`}
            target="_blank"
            rel="noreferrer"
            className="ag-tag inline-flex min-h-11 items-center border-2 border-line px-5 py-3 font-bold transition hover:-translate-y-0.5"
          >
            Contribute a rule ↗
          </a>
          <a
            href={`${site.repo}/security/advisories/new`}
            target="_blank"
            rel="noreferrer"
            className="ag-tag inline-flex min-h-11 items-center px-2 underline decoration-crimson underline-offset-4"
          >
            Report a bypass ↗
          </a>
        </div>
      </div>
    </PaperChapter>
  );
}
