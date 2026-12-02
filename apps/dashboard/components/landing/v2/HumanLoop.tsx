import { SLACK_RULE, VERDICT_EXAMPLES } from "@/lib/landing-rules";
import { FileTag, Headline, Note, PaperChapter } from "./Paper";

/** Chapter 08 (paper): Slack approval story with a phone mock that plays Approve → green row. */
export function HumanLoop() {
  return (
    <PaperChapter id="slack" labelledBy="loop">
      <div className="mx-auto grid max-w-7xl gap-14 px-5 py-20 sm:px-8 lg:grid-cols-[1fr_auto] lg:gap-20 lg:py-28">
        <div>
          <FileTag code="HUMAN_IN_LOOP">Slack approvals</FileTag>
          <Headline id="loop" className="mt-8">
            A human stays
            <br />
            in the loop.
          </Headline>
          <div className="mt-8 max-w-xl space-y-5 text-xl leading-relaxed">
            <p>
              When an action is risky but legitimate, AgentGate doesn’t guess. It pauses the agent
              and asks the person on call, in the channel your team already lives in.
            </p>
            <p>
              They see the exact command, the rule that fired and the repo. One tap. If nobody
              answers in time, the answer is <strong>no</strong>.
            </p>
          </div>
          <ul className="mt-10 grid max-w-xl border-2 border-line sm:grid-cols-3">
            {[
              ["120s", "default timeout → deny"],
              ["1 tap", "approve or deny"],
              ["100%", "decisions logged"],
            ].map(([k, v]) => (
              <li
                key={k}
                className="border-line p-4 max-sm:[&:not(:last-child)]:border-b-2 sm:[&:not(:last-child)]:border-r-2"
              >
                <p className="font-cond text-3xl font-bold">{k}</p>
                <p className="ag-tag mt-1 text-label">{v}</p>
              </li>
            ))}
          </ul>
        </div>

        <figure data-fx="seq" className="relative mx-auto w-full max-w-[400px] lg:w-[400px]">
          <Note className="absolute -left-4 -top-10 -rotate-6 max-sm:left-0">
            the on-call engineer, 2:14am
          </Note>
          <div className="rounded-[2.6rem] border-[12px] border-[#111] bg-[#111] shadow-[12px_12px_0_0_#97192c]">
            <div className="ag-night overflow-hidden rounded-[1.8rem] font-mono text-[14px]">
              <div className="flex items-center justify-between px-5 pb-1 pt-3 text-[11px] text-muted">
                <span>2:14</span>
                <span aria-hidden className="h-4 w-16 rounded-full bg-black" />
                <span>5G ▮▮▮</span>
              </div>
              <div className="flex items-center justify-between border-b border-line px-5 py-3">
                <span className="text-text"># eng-oncall</span>
                <span className="ag-label">slack</span>
              </div>
              <div className="space-y-4 p-5">
                <div className="flex gap-3">
                  <span
                    aria-hidden
                    className="grid h-9 w-9 shrink-0 grid-cols-3 gap-px border border-line p-1.5"
                  >
                    <span className="bg-allow" />
                    <span className="bg-ask" />
                    <span className="bg-block" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-text">
                      AgentGate <span className="ag-label">app · 2:14 am</span>
                    </p>
                    <p className="mt-1 font-bold text-ask">⏸ Approval needed</p>
                    <p className="mt-1 text-muted">claude-code wants to run:</p>
                  </div>
                </div>
                <pre className="overflow-hidden whitespace-pre-wrap break-all border-l-2 border-ask bg-surface px-3 py-2.5 text-[13px] text-text">
                  {VERDICT_EXAMPLES.ask.input}
                </pre>
                <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[12px]">
                  <dt className="text-muted">rule</dt>
                  <dd className="text-text">{SLACK_RULE}</dd>
                  <dt className="text-muted">target</dt>
                  <dd className="text-text">{VERDICT_EXAMPLES.ask.target}</dd>
                  <dt className="text-muted">repo</dt>
                  <dd className="text-text">acme/api</dd>
                  <dt className="text-muted">timeout</dt>
                  <dd className="text-text">120s → deny</dd>
                </dl>
                <div className="grid grid-cols-2 gap-2">
                  <span
                    data-press
                    className="border border-allow bg-allow px-3 py-2.5 text-center font-bold text-bg"
                  >
                    Approve
                  </span>
                  <span className="border border-line px-3 py-2.5 text-center text-muted">
                    Deny
                  </span>
                </div>
                <p
                  data-done
                  className="flex items-center gap-2 border border-allow/40 bg-allow/10 px-3 py-2.5 text-allow"
                >
                  <span aria-hidden>✓</span> Approved by on-call · agent resumed
                </p>
              </div>
            </div>
          </div>
          <figcaption className="ag-tag mt-5 text-center text-label">
            fig. 03 · approval flow · illustrative mockup
          </figcaption>
        </figure>
      </div>
    </PaperChapter>
  );
}
