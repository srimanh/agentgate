import { SRC } from "@/lib/incidents";

const NUMS = [
  {
    v: 11,
    suffix: "×",
    label: "Instructions ignored",
    body: "Lemkin says he told the agent eleven times, in ALL CAPS, not to do it. Instructions are suggestions to a model.",
    src: SRC.register_replit,
    srcLabel: "The Register",
  },
  {
    v: 2863,
    suffix: "",
    label: "Live keys sitting in public",
    body: "Researchers scanning websites found 2,863 live Google API keys that also unlock Gemini. Agents read the same files.",
    src: SRC.gemini,
    srcLabel: "The Register / Truffle Security",
  },
  {
    v: 46000,
    suffix: "%",
    label: "Bill increase in 48 hours",
    body: "From $180 a month to $82,314.44. Nothing paused the spend, nothing asked a human.",
    src: SRC.gemini,
    srcLabel: "The Register",
  },
] as const;

/** Chapter 04 (night): three count-up numbers (land on exact source values) + the OpenAI CISO quote. */
export function WhyItHappens() {
  return (
    <section
      aria-labelledby="why"
      data-chapter="night"
      className="ag-night relative border-t-2 border-text"
    >
      <div className="mx-auto max-w-7xl px-5 py-20 sm:px-8 lg:py-28">
        <p className="ag-label flex items-center gap-3">
          <span className="bg-text px-1.5 py-0.5 text-bg">[ROOT_CAUSE]</span>
          <span>Why it keeps happening</span>
          <span aria-hidden className="h-px flex-1 bg-line" />
        </p>
        <h2
          id="why"
          data-fx="rise"
          className="mt-8 max-w-4xl font-cond text-[2.6rem] font-bold uppercase leading-[0.92] sm:text-6xl lg:text-7xl"
        >
          Agents have the keys. <span className="text-block">Nobody checks the door.</span>
        </h2>
        <dl className="mt-16 grid border-t border-line md:grid-cols-3">
          {NUMS.map((n) => (
            <div
              key={n.label}
              className="flex flex-col-reverse justify-end gap-4 border-line py-10 md:pr-8 max-md:[&:not(:last-child)]:border-b md:[&:not(:first-child)]:border-l md:[&:not(:first-child)]:pl-8"
            >
              <dt>
                <span className="block font-mono text-xs uppercase tracking-label text-text">
                  {n.label}
                </span>
                <span className="mt-3 block text-sm leading-relaxed text-muted">{n.body}</span>
                <a
                  href={n.src}
                  target="_blank"
                  rel="noreferrer"
                  className="ag-label mt-3 inline-flex min-h-6 items-center underline underline-offset-4 hover:text-text"
                >
                  src: {n.srcLabel} ↗
                </a>
              </dt>
              <dd className="flex items-baseline font-cond text-7xl font-bold leading-none tabular-nums text-amber sm:text-8xl">
                <span data-count={n.v}>{n.v.toLocaleString("en-US")}</span>
                {n.suffix && <span className="ml-1 font-mono text-3xl text-muted">{n.suffix}</span>}
              </dd>
            </div>
          ))}
        </dl>
        <figure
          data-fx="rise"
          className="mt-10 grid gap-6 border border-line bg-surface p-6 sm:p-10 lg:grid-cols-[auto_1fr]"
        >
          <span aria-hidden className="font-serif text-8xl leading-[0.6] text-crimson">
            “
          </span>
          <div>
            <blockquote className="font-serif text-2xl leading-snug text-text sm:text-3xl">
              Prompt injection remains a frontier, unsolved security problem, and our adversaries
              will spend significant time and resources to find ways to make ChatGPT agent fall for
              these attacks.
            </blockquote>
            <figcaption className="mt-6 flex flex-wrap items-center justify-between gap-3">
              <span className="ag-label text-text">Dane Stuckey, CISO, OpenAI · Oct 2025</span>
              <a
                href={SRC.ciso}
                target="_blank"
                rel="noreferrer"
                className="ag-label inline-flex min-h-6 items-center underline underline-offset-4 hover:text-text"
              >
                src: via simonwillison.net ↗
              </a>
            </figcaption>
            <p className="mt-6 border-t border-line pt-5 font-serif text-lg leading-relaxed text-muted">
              If the model can’t be trusted to refuse, the action has to be checked{" "}
              <em className="text-text">outside</em> the model, every time, before it runs.
            </p>
          </div>
        </figure>
      </div>
    </section>
  );
}
