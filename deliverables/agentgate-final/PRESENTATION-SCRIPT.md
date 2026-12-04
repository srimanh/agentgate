# AgentGate — four-minute presentation script

**Theme:** Let agents move fast. Keep humans in control.

Rehearsal target: **4:00**, including screen changes. Spoken copy below is the pitch; operator notes are not spoken. Pre-open screens; never wait for a deployment during the pitch. Use only synthetic data. Links and current readiness live in `TEAM-HANDOFF.md`.

## 1 · Human control · 0:00–0:15

**Screen:** Title slide: “AgentGate: human control for AI coding agents.”

**Say:** “We give coding agents more power every day. But when an agent reaches for a risky action, who gets the final say? We built AgentGate to put that decision back in human hands.”

## 2 · Imagine this · 0:15–0:30

**Screen:** Clearly labeled **imagined scenario**: agent → database cleanup → destructive command. No company logos or incident statistics.

**Say:** “Imagine an agent cleaning up a development project. It interprets ‘remove old data’ as ‘drop this table.’ The intent sounds reasonable. The action is not. This is an imagined scenario, but it captures the problem we designed for.”

## 3 · The developer’s dilemma · 0:30–0:44

**Screen:** Two choices: “Approve everything manually” / “Grant broad access.”

**Say:** “Developers face an uncomfortable choice: inspect every action and lose momentum, or give the agent room to work and carry the risk. Teams need a middle path that keeps routine work moving.”

## 4 · The missing decision · 0:44–0:57

**Screen:** Highlight “Before action” between request and execution.

**Say:** “Isolation and logs are useful. Our focus is a different question: should this particular supported action proceed, need a person, or stop? That decision belongs before execution, not only in a report afterward.”

## 5 · Meet AgentGate · 0:57–1:12

**Screen:** Agent → configured AgentGate hook → policy decision.

**Say:** “AgentGate is a policy guard for supported AI coding-agent actions. With the hook configured, it evaluates intercepted requests against explicit rules. The goal is practical control at the point where an agent asks to act.”

## 6 · Allow. Ask. Block. · 1:12–1:28

**Screen:** Three labeled lanes, with text as well as color.

**Say:** “Allow keeps routine work moving. Ask brings a human into a decision that needs judgment. Block stops a request that violates policy. These are policy decisions, not a promise that we understand every command an agent could ever run.”

## 7 · How it fits together · 1:28–1:45

**Screen:** Hook → rules engine → allow / ask / block. Ask branch → signed approval workflow. Separate branch → dashboard records.

**Say:** “The hook passes supported requests to the rules engine. Rules determine the decision; AI explanations do not override them. The approval path adds human review, while the dashboard provides visibility. Signed dashboard reads and guarded decision endpoints support those workflows.”

## 8 · Safe CLI demonstration · 1:45–2:08

**Screen actions:** Switch to a pre-opened terminal in an isolated synthetic demo project with the pinned package installed and policy initialized. Run exactly:

```bash
npx --no-install agentgate test --sql "DROP TABLE users"
```

Show the actual policy result. Rehearse that the selected demo policy blocks this input. Never open a database console or execute SQL. This command supplies SQL **as text to the policy tester**. If the result differs, report that honestly and use a labeled recording of the rehearsed policy test.

**Say:** “Here is the dangerous-looking request, passed only as text into our policy tester—not sent to a database. AgentGate evaluates it against the demo policy and shows the block decision and reason. This demonstrates policy evaluation safely; it is not a live database attack or proof of every integration.”

## 9 · Human approval · 2:08–2:26

**Default screen:** Labeled architecture diagram: “Implemented Slack workflow; new hosted staging rehearsal pending.”

**Default say:** “For requests that need judgment, we implemented a signed Slack approval workflow. A reviewer can approve or deny through the guarded decision path. This diagram shows the flow; we are not presenting the new hosted staging deployment as verified.”

**Live alternative — only after end-to-end rehearsal passes:** Open a prepared synthetic pending request in the verified Slack workspace; designated reviewer clicks once; show matching final state. Do not execute a destructive action. Say: “This synthetic request needs review. Our reviewer makes the decision in Slack. Here is the matching recorded result in the dashboard.” Keep the same time budget. Do not imply this was rehearsed unless recorded in the handoff.

## 10 · Visibility for the team · 2:26–2:41

**Screen actions:** Open a rehearsed synthetic dashboard view. If hosted access is not verified, show a labeled local view or static capture; do not load the unverified canonical URL on stage.

**Say:** “The dashboard gives the team a shared view of requests and recorded decisions. Instead of asking what happened in someone’s terminal, reviewers can inspect the evidence. This is an operational view, not a compliance certification.”

## 11 · A pilot teams can try · 2:41–2:57

**Screen:** Six-step pilot setup, explicitly labeled “Pilot configuration — not organization identity or OAuth onboarding.”

**Say:** “We built a six-step pilot setup to help teams configure and try the workflow. It is a guided starting point, not a finished organization account system. Today’s pilot is about validating the policy and review loop with synthetic data.”

## 12 · What we can prove · 2:57–3:16

**Screen:** “Public npm: agentgate-guard@0.1.0 · CLI: agentgate · Candidate: b436a92 · CI evidence.” Use separate test-count rows, not a new aggregate badge.

**Say:** “The package is publicly available as agentgate-guard version zero point one point zero, with the agentgate CLI. Candidate b436a92 passed CI. Our final Node22 combined CI run passed 1,955 tests, and the production dependency audit reported zero vulnerabilities. Those checks support staging evaluation; they do not replace hosted privacy verification.”

**Operator note:** Final combined run is recorded at `/tmp/agentgate-final-ci.log`: 1,586 package plus 369 dashboard tests. Audit: `/tmp/agentgate-final-audit.json`. Do not call staging verified private or organizer-approved.

## 13 · Where this helps · 3:16–3:30

**Screen:** Three proposed pilot uses: SQL policy checks; supported shell-action review; shared review of recorded decisions.

**Say:** “We see useful pilots in reviewing supported shell actions, checking SQL against policy, and giving teammates a shared approval trail. Start with a narrow workflow, test the rules, and expand only where the integration is verified.”

## 14 · Where we go next · 3:30–3:47

**Screen:** Roadmap: organization accounts · OAuth · tenant isolation · invitations · observability. Footer: “Future work, not current guarantees.”

**Say:** “Our next step is making this pilot ready for broader teams: organization accounts, OAuth, tenant isolation, invitations, and stronger observability. We also need hosted staging and privacy verification. That work turns a focused guard into a more complete team product.”

## 15 · The ask · 3:47–4:00

**Screen:** “Bring one workflow. Define its rules. Keep humans in control.” Show only verified package/repository links; deployment link only after readiness checks.

**Say:** “Our ask is simple: bring us one agent workflow your team wants to trust. Help us test its boundaries and review process. Let agents do the work. Keep humans in control.”

---

## Stage guardrails

- No fabricated customer results, latency, adoption numbers, certifications, universal interception, or deployment claims.
- Describe slide 2 as imagined, not a sourced company incident.
- Public npm availability does not establish hosted readiness. Source defaults do not establish published-package defaults.
- Source uses a 900-second approval default. Published `0.1.0` needs explicit local `approval.timeout_seconds: 900`, rerunning `npx --no-install agentgate init`, and server `AGENTGATE_APPROVAL_TIMEOUT_SECONDS=900` plus restart/redeploy. Existing policies are not overwritten. Configuration alone does not prove hosted 900-second operation.
- Keep terminal text and dashboard synthetic. Never show tokens, connection strings, private Slack content, or real customer data.
