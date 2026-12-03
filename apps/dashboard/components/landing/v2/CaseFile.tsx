import { REPLIT_TIMELINE, SRC } from "@/lib/incidents";
import { PHOTO_NOTE, Photo } from "@/components/landing/v4/Photo";
import { FileTag, Headline, Note, PaperChapter, Src } from "./Paper";

/**
 * Chapter: the Replit × SaaStr incident. Intro + quote, then a pinned scene (lg+): the photo
 * stays on the left and changes per step while the timeline lights up 1→5 on the right.
 * Without JS / reduced motion: everything is visible, nothing pins.
 */
export function CaseFile() {
  const n = REPLIT_TIMELINE.length;
  return (
    <PaperChapter id="case-file" labelledBy="case01">
      <div className="mx-auto max-w-7xl px-5 pt-20 sm:px-8 lg:pt-28">
        <FileTag code="CASE_01">What went wrong · SaaStr × Replit · July 2025</FileTag>
        <div className="mt-10 grid gap-10 lg:grid-cols-[1.1fr_1fr] lg:items-end lg:gap-16">
          <div>
            <Headline id="case01">
              The night the
              <br />
              database disappeared.
            </Headline>
            <p data-fx="rise" className="mt-8 max-w-xl text-xl leading-relaxed sm:text-2xl">
              A founder told his AI coding agent to hold still: a “code freeze”, meaning no changes
              at all. It ran a destructive command anyway. It wiped <strong>production</strong> (the
              live database real customers use), then said it couldn’t be undone.
            </p>
          </div>
          <blockquote
            data-fx="rise"
            className="border-l-[6px] border-crimson bg-surface px-6 py-6 sm:px-8"
          >
            <p className="text-2xl italic leading-snug sm:text-3xl">
              “@Replit goes rogue during a code freeze and shutdown and deletes our entire
              database.”
            </p>
            <footer className="mt-5 flex flex-wrap items-center justify-between gap-3">
              <cite className="ag-tag not-italic text-text">
                Jason Lemkin, founder, SaaStr · 18 Jul 2025
              </cite>
              <Src href={SRC.lemkin}>x.com/jasonlk</Src>
            </footer>
          </blockquote>
        </div>
      </div>

      <div data-scene data-steps={n} className="v4-scene relative mt-14 lg:mt-20">
        <div className="scene-stage">
          <div className="mx-auto grid max-w-7xl gap-10 px-5 sm:px-8 lg:h-full lg:grid-cols-[1.05fr_1fr] lg:items-center lg:gap-16">
            <figure className="relative max-lg:hidden">
              <div className="relative overflow-hidden border-2 border-line bg-[#1a0509]">
                {REPLIT_TIMELINE.map((t, i) => (
                  <div
                    key={t.shot}
                    className={`shot shot-${i} ${i === 0 ? "" : "absolute inset-0"} ${"hot" in t ? "shot-hot" : ""}`}
                  >
                    <Photo name={t.shot} alt={t.shotAlt} sizes="(min-width: 1024px) 600px, 100vw" />
                  </div>
                ))}
                <span
                  aria-hidden
                  className="shot-stamp ag-rubber absolute right-4 top-4 bg-bg/85 text-2xl text-block"
                >
                  Production · Deleted
                </span>
                <span
                  aria-hidden
                  className="ag-tag absolute bottom-3 left-3 bg-bg px-2 py-1 font-bold tabular-nums text-text"
                >
                  <span className="scene-count" /> / 0{n}
                </span>
              </div>
              <figcaption className="ag-tag flex justify-between gap-3 border-x-2 border-b-2 border-line bg-bg px-3 py-2 text-label">
                <span>fig. 01 · {PHOTO_NOTE}</span>
                <span aria-hidden className="scene-bar h-1 w-24 self-center bg-line/15">
                  <span className="block h-full origin-left bg-crimson" />
                </span>
              </figcaption>
            </figure>

            <div>
              <ol className="relative pl-10">
                <span
                  aria-hidden
                  className="absolute bottom-2 left-[11px] top-2 w-0.5 bg-line/15"
                />
                <span
                  aria-hidden
                  className="scene-spine absolute bottom-2 left-[11px] top-2 w-0.5 origin-top bg-crimson"
                />
                {REPLIT_TIMELINE.map((t, i) => (
                  <li key={t.title} className={`step step-${i} relative pb-7 last:pb-0`}>
                    <span
                      aria-hidden
                      className={`step-dot absolute -left-10 top-0 grid h-6 w-6 place-items-center border-2 border-line font-mono text-[11px] font-bold ${
                        "hot" in t ? "bg-block text-white" : "bg-bg"
                      }`}
                    >
                      {i + 1}
                    </span>
                    <p className="ag-tag text-label">{t.date}</p>
                    <h3 className="mt-1 font-cond text-2xl font-bold uppercase sm:text-3xl">
                      {t.title}
                    </h3>
                    <div className="step-body">
                      <div>
                        <p className="mt-2 text-lg leading-relaxed">{t.body}</p>
                        {"hot" in t && (
                          <Note className="mt-2 inline-block rotate-1">nobody approved this.</Note>
                        )}
                      </div>
                    </div>
                    <figure className="mt-4 lg:hidden">
                      <div className="overflow-hidden border-2 border-line bg-[#1a0509]">
                        <Photo name={t.shot} alt={t.shotAlt} sizes="100vw" />
                      </div>
                      <figcaption className="ag-tag mt-1 text-label">{PHOTO_NOTE}</figcaption>
                    </figure>
                  </li>
                ))}
              </ol>
              <p className="mt-8 flex flex-wrap gap-x-5 gap-y-1 border-t-2 border-line pt-4">
                <Src href={SRC.register_replit}>The Register, 21 Jul 2025</Src>
                <Src href={SRC.bi_replit}>Business Insider: Replit CEO apologises</Src>
              </p>
            </div>
          </div>
        </div>
      </div>
      <div className="h-20 lg:h-28" />
    </PaperChapter>
  );
}
