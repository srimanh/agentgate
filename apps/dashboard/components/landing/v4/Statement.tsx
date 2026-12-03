const LINES = [
  "AgentGate checks every action an AI agent tries to run.",
  "Safe ones go through.",
  "Dangerous ones are blocked.",
  "Risky ones wait for a human to approve in Slack.",
];

/**
 * Paper chapter: one big statement that fills word by word, grey → ink, as you scroll
 * (pinned on lg+). Each word gets `--i`; CSS compares it with `--p` from v4/Scenes.
 * Without JS the text is plain ink.
 */
export function Statement() {
  const words = LINES.flatMap((l, li) => l.split(" ").map((w) => ({ w, li })));
  const total = words.length;
  return (
    <section
      aria-labelledby="what"
      data-chapter="paper"
      className="ag-paper relative isolate font-serif"
    >
      <div aria-hidden className="ag-paper-tex pointer-events-none absolute inset-0 -z-10" />
      <div data-fill className="v4-fill relative" style={{ ["--n" as string]: total }}>
        <div className="fill-stage mx-auto flex max-w-6xl flex-col justify-center px-5 py-24 sm:px-8 lg:py-[8vh]">
          <p className="ag-tag flex items-center gap-3 text-label">
            <span className="bg-text px-1.5 py-0.5 text-bg">[WHAT_IT_IS]</span>
            <span>In one sentence</span>
            <span aria-hidden className="h-0.5 flex-1 bg-line" />
          </p>
          <h2
            id="what"
            className="mt-10 lg:mt-[4vh] font-cond text-[2.4rem] font-bold uppercase leading-[0.98] sm:text-6xl lg:text-[min(5.4rem,8vh)]"
          >
            {words.map(({ w, li }, i) => (
              <span key={i}>
                {i > 0 && words[i - 1].li !== li ? <br /> : i > 0 ? " " : null}
                <span
                  className={`fw ${li === 1 ? "fw-allow" : li === 2 ? "fw-block" : li === 3 ? "fw-ask" : ""}`}
                  style={{ ["--i" as string]: i }}
                >
                  {w}
                </span>
              </span>
            ))}
          </h2>
          <p className="mt-10 max-w-2xl text-xl lg:mt-[4vh] lg:text-[min(1.5rem,2.9vh)] leading-relaxed sm:text-2xl">
            It doesn’t ask the AI to behave. It sits <em>outside</em> the AI, in front of the keys,
            and checks the actual command before anything runs. Open source, free, and it works with
            the agent you already use.
          </p>
        </div>
      </div>
    </section>
  );
}
