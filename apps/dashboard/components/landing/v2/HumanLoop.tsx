import { SlackPhone } from "@/components/landing/v3/SlackPhone";
import { FileTag, Headline, PaperChapter } from "./Paper";

/** Chapter 08 (paper): Slack approval story with a live, clickable phone mock. */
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
              [15, "min", "default timeout → deny"],
              [1, " tap", "approve or deny"],
              [100, "%", "decisions logged"],
            ].map(([n, u, v]) => (
              <li
                key={v}
                className="border-line p-4 max-sm:[&:not(:last-child)]:border-b-2 sm:[&:not(:last-child)]:border-r-2"
              >
                <p className="font-cond text-3xl font-bold tabular-nums">
                  <span data-count={n}>{n}</span>
                  {u}
                </p>
                <p className="ag-tag mt-1 text-label">{v}</p>
              </li>
            ))}
          </ul>
        </div>

        <SlackPhone />
      </div>
    </PaperChapter>
  );
}
