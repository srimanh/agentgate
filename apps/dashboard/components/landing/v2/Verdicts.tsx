import { VERDICT_EXAMPLES } from "@/lib/landing-rules";
import { BoxIcon, FileTag, Headline, PaperChapter } from "./Paper";

const V = [
  {
    word: "Allow",
    cls: "text-allow",
    icon: <path d="M5 12.5l4.5 4.5L19 7.5" />,
    body: "Reads, tests and in-policy changes run straight through. No friction, no prompts. Your agent stays fast.",
    ex: VERDICT_EXAMPLES.allow,
  },
  {
    word: "Ask",
    cls: "text-ask",
    icon: (
      <>
        <path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .9-1 1.7v.5" />
        <path d="M12 17.5v.5" />
      </>
    ),
    body: "Risky actions pause. A real person gets a Slack message with the exact command and one-tap Approve or Deny.",
    ex: VERDICT_EXAMPLES.ask,
  },
  {
    word: "Block",
    cls: "text-block",
    icon: (
      <>
        <circle cx="12" cy="12" r="7" />
        <path d="M7 17L17 7" />
      </>
    ),
    body: "Destructive or exfiltrating actions never execute. The agent is told why, and the attempt is logged.",
    ex: VERDICT_EXAMPLES.block,
  },
] as const;

/** Chapter 06 (paper): the three verdicts as case cards. */
export function Verdicts() {
  return (
    <PaperChapter labelledBy="verdicts">
      <div className="mx-auto max-w-7xl px-5 py-20 sm:px-8 lg:py-28">
        <FileTag code="RULING">How the gate answers</FileTag>
        <div className="mt-8 grid gap-6 lg:grid-cols-[1.3fr_1fr] lg:items-end">
          <Headline id="verdicts">
            One gate.
            <br />
            Three answers.
          </Headline>
          <p data-fx="rise" className="text-xl leading-relaxed">
            Not a chatbot asking itself to behave. A deterministic check in front of every tool call
            your agent makes.
          </p>
        </div>
        <ol data-fx="stagger" className="mt-14 grid grid-cols-1 gap-6 md:grid-cols-3">
          {V.map((v, i) => (
            <li
              key={v.word}
              className="relative flex min-w-0 flex-col border-2 border-line bg-bg shadow-[6px_6px_0_0_#111] transition-[transform,box-shadow] duration-200 hover:-translate-x-1 hover:-translate-y-1 hover:shadow-[10px_10px_0_0_#111]"
            >
              <div className="flex items-center justify-between border-b-2 border-line px-5 py-3">
                <span className="ag-tag font-bold">[VERDICT_0{i + 1}]</span>
                <span className={`ag-tag font-bold ${v.cls}`}>■ {v.word}</span>
              </div>
              <div className="flex flex-1 flex-col gap-5 p-6">
                <BoxIcon className={v.cls}>{v.icon}</BoxIcon>
                <h3 className={`font-cond text-5xl font-bold uppercase leading-none ${v.cls}`}>
                  {v.word}
                </h3>
                <p className="text-lg leading-relaxed">{v.body}</p>
                <div className="mt-auto border-t-2 border-dashed border-line pt-4 font-mono text-[13px]">
                  <code className="block truncate">$ {v.ex.input}</code>
                  <p className={`mt-1 ${v.cls}`}>
                    → {v.word.toUpperCase()} [{v.ex.rule}]
                  </p>
                </div>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </PaperChapter>
  );
}
