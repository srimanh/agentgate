import { SHIPPED_RULES, VERDICT_EXAMPLES as EX } from "@/lib/landing-rules";

const STEPS = [
  {
    n: "01",
    title: "The agent asks",
    body: "Your coding agent (Claude Code, Cursor, Codex) decides to run something: a shell command, a database query, or an MCP call. MCP is the plug that lets agents use outside tools like GitHub or Supabase.",
  },
  {
    n: "02",
    title: "The hook catches it",
    body: "A hook is a tiny checkpoint the agent must pass before any tool runs. AgentGate sits there. Nothing has executed yet.",
  },
  {
    n: "03",
    title: "The policy checks it",
    body: "Your policy is a short list of rules in agentgate.yaml. The command is matched against every rule, on your machine, in milliseconds. No network call.",
  },
  {
    n: "04",
    title: "The gate answers",
    body: "Allow, ask a human, or block. The agent only continues on allow, or after a person says yes.",
  },
] as const;

/** Rules the scanner flashes through. The last one is the one that matches. */
const SCAN = [
  "sql.no-drop",
  "sql.no-truncate",
  "shell.git-push-force",
  "shell.terraform-destroy",
  "secrets.exfiltration",
  EX.block.rule,
] as const satisfies readonly (typeof SHIPPED_RULES)[number][];

/**
 * Night chapter: a pinned (lg+) four-step scene driven by v4/Scenes (`.at-N`, `--p`).
 * A command travels down the pipeline, the hook lights up, rules scan, the verdict stamps.
 * Server HTML is the final state (everything lit), so no-JS / reduced motion see it all.
 */
export function HowItWorks() {
  return (
    <div data-scene data-steps={4} className="v4-scene v4-how relative">
      <div className="scene-stage">
        <div className="mx-auto grid w-full max-w-7xl grid-cols-1 gap-10 px-5 py-16 sm:px-8 lg:h-full lg:grid-cols-[1fr_1.1fr] lg:items-center lg:gap-16 lg:py-10">
          <div className="flex min-w-0 flex-col">
            <p className="ag-label flex items-center gap-3">
              <span className="bg-text px-1.5 py-0.5 text-bg">[HOW_IT_WORKS]</span>
              <span>Four steps, every time</span>
              <span aria-hidden className="h-px flex-1 bg-line" />
            </p>
            <h2
              id="how"
              className="mt-6 font-cond text-[2.6rem] font-bold uppercase leading-[0.92] sm:text-6xl"
            >
              Every action passes the gate first.
            </h2>
            <div aria-hidden className="mt-6 h-1 w-full bg-line">
              <div className="how-bar h-full origin-left bg-block" />
            </div>
            <ol className="mt-2">
              {STEPS.map((s, i) => (
                <li
                  key={s.n}
                  className={`how-step how-step-${i} grid grid-cols-[4.5rem_1fr] gap-x-4 border-b border-line py-3`}
                >
                  <span className="how-num font-cond text-5xl font-bold leading-none tabular-nums">
                    {s.n}
                  </span>
                  <span>
                    <span className="block font-cond text-xl font-bold uppercase sm:text-2xl">
                      {s.title}
                    </span>
                    <span className="how-body block text-sm leading-relaxed text-muted sm:text-[15px]">
                      <span className="block">{s.body}</span>
                    </span>
                  </span>
                </li>
              ))}
            </ol>
          </div>

          <div
            className="how-panel relative min-w-0 border border-line bg-surface p-5 font-mono text-[13px] sm:p-7"
            aria-label="Example: one command passing through the gate"
            role="img"
          >
            <span className="ag-label absolute right-4 top-3 tabular-nums" aria-hidden>
              <span className="how-stage-n" />
            </span>
            {/* pipeline rail + travelling packet */}
            <span aria-hidden className="absolute bottom-24 left-[2.15rem] top-16 w-px bg-line" />
            <span aria-hidden className="how-rail absolute left-[2.15rem] top-16 w-px bg-block" />
            <span aria-hidden className="how-packet absolute left-[1.8rem] h-3 w-3 bg-block" />

            <div className="relative space-y-5 pl-10">
              <div className="how-box how-box-0">
                <p className="ag-label">01 · agent wants to run</p>
                <p className="mt-2 break-all text-base text-text">$ {EX.block.input}</p>
              </div>
              <div className="how-box how-box-1 border-2 border-dashed border-line px-3 py-2.5">
                <p className="flex items-center justify-between gap-3">
                  <span className="text-text">02 · hook: agentgate check</span>
                  <span className="how-caught ag-label bg-ask px-1.5 text-[#111]">caught</span>
                </p>
                <p className="mt-1 text-muted">execution paused · nothing has run</p>
              </div>
              <div className="how-box how-box-2 border border-line bg-bg px-3 py-2.5">
                <p className="ag-label">03 · policy: matching rules</p>
                <ul className="mt-2 grid grid-cols-1 gap-1 sm:grid-cols-2">
                  {SCAN.map((r, i) => (
                    <li
                      key={r}
                      className={`how-rule how-rule-${i} flex items-center gap-2 px-1.5 py-0.5 ${
                        i === SCAN.length - 1 ? "how-hit" : ""
                      }`}
                    >
                      <span aria-hidden className="how-tick w-3 text-center">
                        {i === SCAN.length - 1 ? "●" : "·"}
                      </span>
                      {r}
                    </li>
                  ))}
                </ul>
              </div>
              <div className="how-box how-box-3">
                <p className="ag-label">04 · verdict</p>
                <div className="how-stamp mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 border-2 border-block bg-block/10 px-4 py-3">
                  <span className="font-cond text-5xl font-bold leading-none tracking-wide text-block">
                    BLOCK
                  </span>
                  <span className="text-text">[{EX.block.rule}] · never runs</span>
                </div>
                <ul className="mt-3 space-y-1 text-[12px]">
                  <li className="flex min-w-0 gap-3">
                    <span className="w-12 shrink-0 font-bold text-allow">ALLOW</span>
                    <code className="truncate text-muted">$ {EX.allow.input}</code>
                  </li>
                  <li className="flex min-w-0 gap-3">
                    <span className="w-12 shrink-0 font-bold text-ask">ASK</span>
                    <code className="truncate text-muted">
                      $ {EX.ask.input} → Slack [{EX.ask.rule}]
                    </code>
                  </li>
                </ul>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
