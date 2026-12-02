import Image from "next/image";
import { REPLIT_TIMELINE, SRC } from "@/lib/incidents";
import { FileTag, Headline, Note, PaperChapter, Src } from "./Paper";

/** Chapter 02 (paper): the Replit × SaaStr incident told as a dossier. */
export function CaseFile() {
  return (
    <PaperChapter id="case-file" labelledBy="case01">
      <div className="mx-auto max-w-7xl px-5 py-20 sm:px-8 lg:py-28">
        <FileTag code="CASE_01">Incident dossier · SaaStr × Replit · July 2025</FileTag>
        <div className="mt-10 grid gap-12 lg:grid-cols-[1.1fr_1fr] lg:gap-16">
          <div>
            <Headline id="case01">
              The night the
              <br />
              database disappeared.
            </Headline>
            <p data-fx="rise" className="mt-8 max-w-xl text-xl leading-relaxed sm:text-2xl">
              A founder asked an AI agent to hold still. Code freeze, no changes. It ran a
              destructive command anyway, wiped production and then told him it couldn’t be undone.
            </p>
            <figure
              data-fx="develop"
              className="relative mt-10 overflow-hidden border-2 border-line bg-[#1a0509]"
            >
              <Image
                src="/img/case-replit.webp"
                alt="Halftone illustration of an engineer alone at night in front of a glowing, empty dashboard"
                width={600}
                height={400}
                sizes="(min-width: 1024px) 560px, 100vw"
                data-parallax
                className="h-auto w-full scale-[1.14]"
              />
              <figcaption className="ag-tag flex justify-between border-t-2 border-line bg-bg px-3 py-2 text-label">
                <span>fig. 01 · reconstruction</span>
                <span>illustration</span>
              </figcaption>
              <span
                data-fx="stamp"
                className="ag-rubber absolute right-4 top-4 bg-bg/80 text-lg text-block sm:text-2xl"
              >
                Production · Deleted
              </span>
            </figure>
            <Note className="mt-3 block -rotate-2 pl-2">↑ this was prod. not staging.</Note>
          </div>

          <div>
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

            <ol data-progress className="relative mt-12 pl-10">
              <span aria-hidden className="absolute bottom-2 left-[11px] top-2 w-0.5 bg-line/15" />
              <span
                aria-hidden
                className="ag-spine absolute bottom-2 left-[11px] top-2 w-0.5 bg-crimson"
              />
              {REPLIT_TIMELINE.map((t, i) => (
                <li
                  key={t.title}
                  data-fx="rise"
                  className="relative pb-9 last:pb-0"
                  style={{ ["--d" as string]: `${i * 60}ms` }}
                >
                  <span
                    aria-hidden
                    className={`absolute -left-10 top-0 grid h-6 w-6 place-items-center border-2 border-line font-mono text-[11px] font-bold ${
                      "hot" in t ? "bg-block text-white" : "bg-bg"
                    }`}
                  >
                    {i + 1}
                  </span>
                  <p className="ag-tag text-label">{t.date}</p>
                  <h3 className="mt-1 font-cond text-2xl font-bold uppercase">{t.title}</h3>
                  <p className="mt-2 text-lg leading-relaxed">{t.body}</p>
                  {"hot" in t && (
                    <Note className="mt-2 inline-block rotate-1">nobody approved this.</Note>
                  )}
                </li>
              ))}
            </ol>
            <p className="mt-10 flex flex-wrap gap-x-5 gap-y-1 border-t-2 border-line pt-4">
              <Src href={SRC.register_replit}>The Register, 21 Jul 2025</Src>
              <Src href={SRC.bi_replit}>Business Insider: Replit CEO apologises</Src>
            </p>
          </div>
        </div>
      </div>
    </PaperChapter>
  );
}
