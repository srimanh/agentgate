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
          <div data-fx="rise" className="mt-8 max-w-xl space-y-5 text-xl leading-relaxed">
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

        <figure data-fx="seq" className="relative mx-auto w-full max-w-[340px]">
          <Note className="absolute -left-6 -top-10 -rotate-6 max-sm:left-0">
            Priya, on call, 2:14am
          </Note>
          <div className="rounded-[2.4rem] border-[10px] border-[#111] bg-[#111] shadow-[10px_10px_0_0_#97192c]">
            <div className="ag-night overflow-hidden rounded-[1.7rem] font-mono text-[13px]">
              <div className="flex items-center justify-between border-b border-line px-4 py-3">
                <span className="text-text"># eng-oncall</span>
                <span className="ag-label">slack</span>
              </div>
              <div className="space-y-4 p-4">
                <div data-step="1" className="flex gap-3">
                  <span
                    aria-hidden
                    className="grid h-8 w-8 shrink-0 grid-cols-3 gap-px p-1.5 border border-line"
                  >
                    <span className="bg-allow" />
                    <span className="bg-ask" />
                    <span className="bg-block" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-text">
                      AgentGate <span className="ag-label">app</span>
                    </p>
                    <p className="mt-1 text-ask">⏸ Approval needed</p>
                    <p className="mt-1 text-muted">claude-code wants to run:</p>
                  </div>
                </div>
                <pre
                  data-step="2"
                  className="overflow-hidden whitespace-pre-wrap border-l-2 border-ask bg-surface px-3 py-2 text-text"
                >
                  npm run migrate -- --env=prod
                </pre>
                <p data-step="2" className="text-[12px] text-muted">
                  rule: production_targets · repo: acme/api
                </p>
                <div data-step="3" className="grid grid-cols-2 gap-2">
                  <span
                    data-press
                    className="border border-allow bg-allow px-3 py-2 text-center font-bold text-bg"
                  >
                    Approve
                  </span>
                  <span className="border border-line px-3 py-2 text-center text-muted">Deny</span>
                </div>
                <p
                  data-done
                  className="flex items-center gap-2 border border-allow/40 bg-allow/10 px-3 py-2 text-allow"
                >
                  <span aria-hidden>✓</span> Approved by Priya · ran in 0.8s
                </p>
              </div>
            </div>
          </div>
          <figcaption className="ag-tag mt-5 text-center text-label">
            fig. 03 · approval flow (illustrative)
          </figcaption>
        </figure>
      </div>
    </PaperChapter>
  );
}
