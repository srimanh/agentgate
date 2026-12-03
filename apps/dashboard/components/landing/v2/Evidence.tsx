import { CASES } from "@/lib/incidents";
import { CASE_STOPS } from "@/lib/landing-rules";
import { Tilt } from "@/components/landing/v3/Tilt";
import { PHOTO_NOTE, Photo } from "@/components/landing/v4/Photo";
import { FileTag, Headline, PaperChapter } from "./Paper";

/** Chapter 03 (paper): evidence board, one card per incident. */
export function Evidence() {
  return (
    <PaperChapter labelledBy="evidence" className="border-t-0">
      <div className="mx-auto max-w-7xl px-5 pb-24 sm:px-8">
        <div className="border-t-2 border-line pt-16">
          <FileTag code="EVIDENCE">It wasn’t a one-off</FileTag>
          <div className="mt-8 flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
            <Headline id="evidence">
              Four more files.
              <br />
              Same pattern.
            </Headline>
            <p data-fx="rise" className="max-w-md text-lg leading-relaxed">
              Different tools, different companies. Every time, an AI agent had the keys to
              something real, and nothing stood between its decision and the damage.
            </p>
          </div>
        </div>
        <ul className="mt-12 grid border-2 border-line sm:grid-cols-2 lg:grid-cols-4">
          {CASES.map((c, i) => (
            <Tilt
              as="li"
              key={c.id}
              data-fx={i < 2 ? "slide-l" : "slide-r"}
              style={{ ["--d" as string]: `${(i < 2 ? 1 - i : i - 2) * 120}ms` }}
              className="group relative flex flex-col border-line bg-bg max-sm:[&:not(:last-child)]:border-b-2 sm:max-lg:[&:nth-child(-n+2)]:border-b-2 sm:max-lg:odd:border-r-2 lg:[&:not(:last-child)]:border-r-2"
            >
              <p className="ag-tag flex justify-between border-b-2 border-line px-4 py-2.5">
                <span className="font-bold">[{c.id}]</span>
                <span className="text-label">{c.date}</span>
              </p>
              <div data-fx="develop" className="ag-tilt-img relative overflow-hidden bg-[#1a0509]">
                <Photo
                  name={c.img}
                  alt={c.alt}
                  sizes="(min-width: 1024px) 300px, (min-width: 640px) 50vw, 100vw"
                />
                <span className="ag-tag absolute bottom-0 left-0 bg-bg/90 px-2 py-0.5 text-[10px] text-label sm:text-[10px]">
                  {PHOTO_NOTE}
                </span>
              </div>
              <div className="flex flex-1 flex-col gap-4 p-5">
                <h3 className="font-cond text-2xl font-bold uppercase leading-[1.02]">{c.title}</h3>
                <p className="text-[17px] leading-relaxed">{c.impact}</p>
                <div className="mt-auto flex flex-col items-start gap-4 pt-2">
                  <a
                    href={c.src}
                    target="_blank"
                    rel="noreferrer"
                    data-cursor="OPEN"
                    className="ag-tag inline-flex min-h-6 items-center gap-1 text-label underline decoration-1 underline-offset-4 after:absolute after:inset-0 after:z-10 after:content-[''] hover:text-text group-hover:text-text"
                  >
                    src: {c.srcLabel} ↗<span className="sr-only"> (opens {c.title})</span>
                  </a>
                  <span
                    data-fx="stamp"
                    style={{ ["--d" as string]: `${150 + i * 80}ms` }}
                    className={`ag-rubber text-[13px] ${CASE_STOPS[c.stop].verdict === "block" ? "text-block" : "text-ask"}`}
                  >
                    {CASE_STOPS[c.stop].verdict === "block" ? "Blocked" : "Paused"} by:{" "}
                    <span className="font-mono normal-case">{CASE_STOPS[c.stop].rule}</span>
                  </span>
                  <span className="ag-tag mt-1 text-label">{CASE_STOPS[c.stop].when}</span>
                </div>
              </div>
            </Tilt>
          ))}
        </ul>
        <p className="ag-tag mt-4 text-label">
          The stamp names the AgentGate rule that would block or pause that action, under the
          condition printed below it (each one is checked against the real engine). Photos are
          illustrative stock photos, not from the incidents (credits in the repo).
        </p>
      </div>
    </PaperChapter>
  );
}
