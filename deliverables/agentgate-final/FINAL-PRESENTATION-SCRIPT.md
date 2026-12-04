# AgentGate — live final presentation

**15 slides · 650 seconds / 10:50 · target 1,350–1,500 spoken words.** Timings include brief transitions; rehearse near 130 words/minute. Headings, bracketed directions and judge answers are not spoken. Exact order follows `SLIDE-OUTLINE.md`. Two presenters: Abhinivesh (Abhi) 1–7 + 15; [NAME] 8–14. Sriman is credited as major technical lead, not a presenter or recording participant. Speaking assignments do not assert historical feature ownership.

## 1 · AgentGate · 00:00–00:35 · Abhi

[Title. Historical captures are labeled throughout.]

AI coding agents turn short instructions into useful work. But the action they choose can carry more risk than the instruction suggests. AgentGate is a safety gate between a supported AI coding agent and the commands it proposes. It keeps routine work moving, asks for human judgment when policy requires it, and blocks forbidden actions. Today we will show the product and its engineering, using historical screenshots rather than claiming a verified live deployment.

## 2 · “Clean up the test data.” · 00:35–01:15 · Abhi

[Hypothetical incident, not customer anecdote.]

Imagine a developer says, “Clean up the test data.” The intention is reasonable. Now imagine the agent proposes a command that drops a table. The gap is between what the person meant and what the tool will execute. This is a hypothetical example, not a customer incident. Backups and code review still matter, but they answer different questions. Our opportunity is earlier: inspect the proposed action before execution. Who gets to decide whether that action belongs inside the boundary the team intended?

## 3 · Not every command needs a meeting. · 01:15–02:00 · Abhi

[Traffic lights: ALLOW / ASK / BLOCK.]

The answer should not be a meeting for every command. AgentGate uses three policy outcomes. Allow means routine work can continue. Ask means a person needs to review a context-dependent request. Block means the configured policy forbids the action. These are distinct decisions, not three colors for the same warning. A reviewer handles an ask; approval is not an override for every hard block. This gives developers speed, reviewers a focused checkpoint, and teams an understandable boundary. Coverage still depends on configured rules and supported host hooks, not perfect understanding of every dangerous command.

## 4 · A checkpoint. Before execution. · 02:00–02:45 · Abhi

[Read checkpoint diagram left to right.]

Here is where that boundary sits. A supported agent host sends a proposed tool action into a local hook. The policy engine checks it and returns the JSON decision expected by that host. An ask can involve the approval API and Slack. Tool permission answers whether an agent may use a tool. Operational policy asks whether this particular action should proceed. AgentGate focuses on that second question. It is not an operating-system sandbox. Unsupported or bypassed host paths need separate controls, and correct hook installation must be verified before relying on enforcement.

## 5 · Try the dangerous command. See why. · 02:45–03:35 · Abhi

[Default: historical playground blocking screenshot. Optional rehearsed CLI overlay only here: `npx --no-install agentgate test --sql "DROP TABLE users"`. Never use SQL console.]

This historical playground capture is our reliable offline demonstration. It shows a proposed shell command matched to a blocking rule, with a reason and a safer suggestion. Notice the explanation, not just the red label: the user should understand which boundary was crossed. The playground does not prove a host hook is installed or that Slack and the hosted API are connected. An optional local CLI overlay tests quoted SQL text against policy without executing SQL or connecting to a database. That is policy evaluation evidence, not an end-to-end interception claim. We keep the actual output and never invent a successful result.

## 6 · Risky does not always mean forbidden. · 03:35–04:20 · Abhi

[Historical force-push ask example. Abhi continues to slide 7.]

Now consider force-push. Rewriting shared history can be intentional, but it can also disrupt other developers. A team may choose ask rather than automatic permission or permanent rejection. The review request gives a person the command, its context, and the matching rule. That person can decide whether the proposed action makes sense here. This historical sample illustrates the human checkpoint; it is not a live approval happening during our presentation. The important distinction is that the policy identifies a need for judgment, while the reviewer supplies that judgment. Next, let us see how the resulting decision stays consistent.

## 7 · One request. One final decision. · 04:20–05:10 · Abhi

[Approval state machine, not live mutation. After narration: “Over to [NAME] for the event trail.”]

An ask creates a pending approval, not permission to proceed. The local wait uses the earlier of the client's deadline and the server expiry, so a server response cannot extend the client's allowed wait. At the database boundary, a decision checks pending state and expiry atomically. That prevents a late answer or competing response from winning after the request is already final. These edge cases matter because a reviewer may click twice or respond after a delay. API failure behavior follows configured fallback; we do not call every outage fail-closed. No live approval mutation is needed to explain this state machine.

## 8 · The decision leaves a trail. · 05:10–05:50 · [NAME]

[Full historical event screenshot; synthetic sample label. No CLI overlay.]

The event view makes the outcome inspectable. It connects the proposed command, target, matching rule, and sample approval timeline. A reviewer can distinguish the original policy verdict from the later human outcome: ask is not itself approved. The all-zero-style event identifier and demo context here are synthetic sample data. This historical screenshot demonstrates the interface, not production adoption, customer analytics, or current deployment connectivity. A useful event trail explains what happened, but a screenshot alone cannot prove that today's hosted authorization and privacy checks have passed.

## 9 · Local speed. Connected judgment. · 05:50–06:40 · [NAME]

[Architecture: local evaluation, connected ask path, server-side dashboard reads.]

The architecture separates fast local decisions from connected human review. The TypeScript CLI evaluates YAML policy locally. Only the ask path needs the Node approval API and Slack. Supabase Postgres stores approval state and events. The Next dashboard reads on the server behind signed sessions, with service-role credentials kept out of the browser. The public playground and authenticated dashboard are different surfaces; trying a rule publicly does not grant access to event records. This separation makes the system easier to reason about. It also makes deployment verification important, because working local evaluation does not establish that every connected component is correctly configured.

## 10 · The hard part is the edge cases. · 06:40–07:30 · [NAME]

[Engineering boundaries, not blanket security guarantee.]

The substantial work is underneath the demonstration. Policy matching must be deterministic, and hook responses must satisfy each supported host's contract. Approval polling must respect deadlines. Final decisions must be atomic. Slack signatures are checked over the raw request body with timestamp validation, rather than trusting a button payload on its own. Dashboard access uses signed sessions and server-side reads. These controls address specific failure modes across component boundaries. They are why a small product requires more engineering than connecting screens. They are not a blanket security guarantee or a substitute for checking the actual deployment and supported host integration.

## 11 · Built with tools we can explain. · 07:30–08:10 · [NAME]

[Stack only; no setup screenshot or completed-onboarding claim.]

The stack uses tools we can explain and maintain. The CLI is TypeScript and Node with YAML policy. The web application uses Next 16, React 19, and Tailwind 3. Vitest 2 appears in the dashboard manifest. CI runs Node 22, while the root engine permits Node 20 and later. Supabase supplies Postgres, Slack provides the approval interface, and Vercel and GitHub Actions support hosting and delivery. These versions come from repository manifests rather than assumptions based on older screenshots. The technologies support the workflow; they are not the product's value by themselves.

## 12 · Tested code. Honest deployment status. · 08:10–08:55 · [NAME]

[Evidence snapshot for b436a92. [NAME] continues.]

The supplied verified repository checks for tree b436a92 report 1,955 passing tests, zero production dependency audit findings, and a passing build. These numbers are an evidence snapshot, not numbers copied from an old product screenshot and not a security certification. Isolated Supabase staging is confirmed. Hosted privacy, event clearance, and the deployment source update remain unverified; production is unchanged. We separate these facts because passing tests and a clean dependency audit do not prove live connectivity or access isolation. Our next step is verification of the intended deployment, not turning a pending checklist into a success claim.

## 13 · Ownership made the system connect. · 08:55–09:35 · [NAME]

[Replace [NAME] and [CONFIRMED CONTRIBUTION] before public presentation. Do not read unresolved placeholders.]

This is a three-person team effort. Sriman was our major technical lead, leading development, integration, and release coordination. He is not presenting or recording this pitch. Abhinivesh handled staging setup and deployment. I am [NAME], and my confirmed contribution was [CONFIRMED CONTRIBUTION]. We will confirm that introduction before presenting rather than inventing an attribution or percentage. Today's speaking assignments are suggestions, not a record of who built each feature. Clear ownership matters because the product crosses local tooling, approval services, and deployment boundaries. The team needs to know both who connects those pieces and which claims still need evidence.

## 14 · Earn trust before expanding scope. · 09:35–10:15 · [NAME]

[Current boundary versus future work. Handover to Abhi.]

Our current API status is not connected. Isolated staging exists, but hosted privacy and clean event verification remain pending. The published package is agentgate-guard version zero point one, with executable agentgate and its original 120-second timeout. A 900-second window needs explicit current client, server, and initialization configuration; host limits still apply. Organization identity, OAuth, invitations, and tenancy are future work, not shipped onboarding. Our priority is a rehearsed synthetic pilot with verified boundaries before expanding scope. Historical screenshots explain the interface; they cannot close these operational gaps for us.

## 15 · AI can propose. Your policy should decide. · 10:15–10:50 · Abhi

[Close on policy promise; repository/package links, no unverified hosted URL.]

Return to that first instruction: clean up the test data. Developers should not have to choose between agent speed and trusting every interpretation blindly. AgentGate makes a practical boundary explicit: keep routine work fast, pause when judgment matters, and stop forbidden operations on supported paths. Judge the policy decision, human checkpoint, and visible event trail, not a promise of universal safety. We invite a bounded synthetic pilot and your questions. AI can propose. Your policy should decide.

## Judge questions — outside narration

1. **Why not host permissions alone?** Tool access and action-level operating policy differ. AgentGate supplements supported host controls; it does not replace every control.
2. **Can it be bypassed?** Unsupported paths and incorrectly installed hooks are outside scope. Verify each integration; API fallback is not universally fail-closed.
3. **How are races and replay addressed?** Raw-body Slack signatures and timestamp checks, pending/unexpired atomic decisions, and the earlier local/server deadline address specific boundaries, not every possible attack.
4. **Is hosted production privacy proven?** No. Tests, build and dependency audit are bounded evidence. Hosted privacy, deployment source and event clearance remain separate checks; production unchanged.
5. **What is future work?** Organization identity, OAuth, invites and tenancy. Published 0.1.0 originally waits 120 seconds; a 900-second window requires explicit matching configuration and compatible host limits.
