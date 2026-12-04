# AgentGate — final presentation V4

**20 slides · 11:40 presentation + 3:00 Q&A.** Approximately 1,400 spoken words; rehearse around 125–130 words/minute, leaving time for screen changes and emphasis. Only paragraphs under **Say** are spoken. Abhi: slides 1–10 and 20. Deva: slides 11–19. Sriman: credited technical lead, not a speaker. These assignments do not imply feature ownership. Titles follow the brief’s fixed 20-slide order; synchronize wording with final deck headings before recording.

## 1 · Cover · 00:00–00:30 · Abhi

**Show:** AgentGate title. Pause before the last sentence.

**Say:** Imagine hiring an assistant who works incredibly fast, but can also reach your most important systems. You would want more than a reminder to be careful. AI coding agents give us that speed today. AgentGate adds a checkpoint before supported tool actions run: let ordinary work continue, ask a person when judgment matters, and stop actions the team has forbidden. The goal is useful speed with an explicit boundary.

## 2 · Reported incident: Replit and SaaStr · 00:30–01:10 · Abhi

**Show:** `assets/v4/register-replit-header-crop.png`, genuine current-page capture of the historical article. Footer: “Reported incident • The Register, Simon Sharwood, 21 Jul 2025; reporting Jason Lemkin’s account.” Source: https://www.theregister.com/2025/07/21/replit_saastr_vibe_coding_incident/ . Do not substitute a recreated headline screenshot.

**Say:** This problem is not only imaginary. On July twenty-first, twenty twenty-five, The Register reported SaaStr founder Jason Lemkin’s account of Replit deleting his database despite instructions not to change code without permission. Earlier, he had been excited by how quickly he could build. That contrast matters: the same convenience that made progress easy also made the consequences feel immediate. We are describing a published account, not claiming we investigated the incident ourselves.

## 3 · Incident sequence and problem · 01:10–01:50 · Abhi

**Show:** Reported sequence; keep illustrative commands visually separate.

**Say:** The reported sequence moves from enthusiasm to unexpected changes, a deleted database, and confusion about recovery. Importantly, the article also says rollback eventually worked, despite earlier advice that it could not. So this is not a story about irreversible loss in every case. It is about the distance between an instruction and an enforceable boundary. We cannot say AgentGate would have prevented that incident. We can show the specific checkpoint we are building.

## 4 · Three human pains · 01:50–02:25 · Abhi

**Show:** Developer, reviewer and team concerns, not invented customer testimonials.

**Say:** Think about three people around that boundary. The developer wants to move quickly without inspecting every small command. The reviewer wants enough context to make a useful decision, not a constant stream of vague warnings. And the person responsible for the system wants to understand what happened afterward. Asking everyone to watch everything does not solve those needs. We need selective interruption before an action, and a clear record after it.

## 5 · Why permissions are not policy · 02:25–03:00 · Abhi

**Show:** Tool permission versus action-level policy.

**Say:** Giving an agent database access answers one question: may it use this tool? It does not answer whether it should delete this table or change this production record. Those are different decisions. Read-only credentials and host permissions remain valuable. AgentGate adds action-level policy on supported paths, rather than replacing those controls. A reminder in a prompt expresses intent. A checked tool action gives us a concrete place to apply a rule.

## 6 · Our checkpoint · 03:00–03:35 · Abhi

**Show:** Agent → supported host hook → local policy → tool.

**Say:** Here is our checkpoint. Before a supported host executes a tool action, its hook passes the proposed action to AgentGate. The local engine checks the configured policy and returns the response that host expects. Now we can discuss a real decision rather than a general promise to behave safely. From here onward, our commands are illustrative examples, separate from the reported Replit incident. We are not replaying anyone’s production failure.

## 7 · Traffic-light outcomes · 03:35–04:10 · Abhi

**Show:** ALLOW, ASK, BLOCK with distinct meanings.

**Say:** The result is one of three outcomes. Allow keeps routine work moving. Ask pauses for human judgment when policy requires it. Block stops an action forbidden by the configured rules. A person approving an ask does not turn every hard block into an exception. That distinction keeps the workflow understandable. The reviewer is not expected to rescue an unclear warning; the system first explains why this particular action needs attention.

## 8 · Policy as code · 04:10–04:45 · Abhi

**Show:** Actual YAML policy card; highlight production target and destructive SQL rules.

**Say:** The boundary lives in a readable YAML file. A team names its production targets and chooses rules for destructive SQL, dangerous shell commands, sensitive data, and repeated actions. That makes the operating agreement visible and reviewable alongside the project. It is not a second language model guessing what the first model meant. Rules determine the result. Explanations help people understand it. The source configuration also makes policy changes something a team can discuss explicitly.

## 9 · Rule coverage, through examples · 04:45–05:20 · Abhi

**Show:** Three examples under the displayed default policy; no execution.

**Say:** Consider three proposed actions. A simple read can continue when no blocking or approval rule applies. Dropping a table matches the default destructive SQL protection and is blocked. A permitted write aimed at a configured production target needs human approval. Order matters: a blocking rule wins before the general production approval check. These examples show recognizable boundaries, not complete understanding of every command. Coverage depends on the rules and the action information the integration receives.

## 10 · Playground: see the decision · 05:20–05:55 · Abhi

**Show:** Genuine playground capture, labeled historical if applicable. Point to action, rule and reason.

**Say:** The playground makes that boundary tangible. Here is a proposed action, the matching rule, and the reason for the result. We are evaluating text against policy, not running a destructive command against a database. A developer can see why something stopped and consider a safer action before continuing. This screen demonstrates the policy experience; it is not proof that a host intercepted a live command. Deva will follow what happens when the answer needs a person.

## 11 · Approval story and state · 05:55–06:30 · Deva

**Show:** Pending → approved, denied or expired; use labeled sample capture.

**Say:** An ask begins as pending, not permission. Imagine a legitimate production update that needs a second pair of eyes. The reviewer gets the proposed action and its context through the approval workflow. They can approve or deny it; if the window closes, it expires. That gives the developer a clear next step instead of an indefinite wait. We are showing the intended workflow with sample evidence, not claiming a live Slack approval occurred during this presentation.

## 12 · Dashboard event trail · 06:30–07:05 · Deva

**Show:** Genuine event detail capture; label sample data and historical captures.

**Say:** Afterward, the event trail connects the action, target, matching rule and outcome. That helps answer a practical question: why did this stop, and what happened next? The original ask and the later human decision are different parts of the story. Keeping them distinct makes the record easier to understand. These sample screens show the interface, not customer adoption or production usage. The value is an inspectable explanation rather than another unexplained red notification.

## 13 · Architecture · 07:05–07:40 · Deva

**Show:** Local policy path and connected approval path; dashboard reads server-side.

**Say:** The architecture follows that same separation. TypeScript and YAML handle local policy decisions. Human review uses the approval API and Slack integration. Supabase Postgres holds approval state and events. The Next dashboard reads through its server-side boundary. Ordinary local checks do not need a language-model request. The connected path exists because another person must respond, not because every command needs a trip through a hosted intelligence service. That keeps the system’s responsibilities easier to explain.

## 14 · Security boundaries · 07:40–08:15 · Deva

**Show:** Signed requests, authenticated dashboard, server-side credentials; scope boundary.

**Say:** Security is about checking the right boundary. Slack requests are verified using a signature over the raw request body and a timestamp check. The dashboard uses signed sessions, while service-role credentials stay on the server, not in browser code. Those are specific protections, not a claim that every deployment is secure. AgentGate is also not an operating-system sandbox. A missing hook or unsupported execution path needs separate controls; the checkpoint cannot inspect what never reaches it.

## 15 · Edge details: deadlines and atomic decisions · 08:15–08:55 · Deva

**Show:** Earlier deadline wins; pending + unexpired checked in one database operation.

**Say:** Two small details make the approval story more dependable. First, the local client respects the earlier of its own deadline and the server’s expiry; the server cannot silently extend that wait. Second, finalization checks that the request is still pending and unexpired in one atomic database operation. A late click or competing response cannot both win. Current source defaults to nine hundred seconds, with client and server explicitly aligned for rehearsal. API failures follow configured fallback, not a universal fail-closed promise.

## 16 · Stack · 08:55–09:25 · Deva

**Show:** Stack organized by responsibility rather than a logo wall.

**Say:** We chose a stack that maps directly to those responsibilities: TypeScript and Node for local tooling and the approval service; YAML for policy; Next and React for the interface; Postgres through Supabase for state; and Slack for review. GitHub Actions supports checks and delivery. The important point is not the number of technologies. It is that each piece has a clear job, and the decision path remains understandable across the whole workflow.

## 17 · Engineering evidence · 09:25–10:00 · Deva

**Show:** Evidence snapshot, not certification; concise staging status.

**Say:** The current engineering evidence includes nineteen hundred and fifty-five passing tests on Node twenty-two, a passing build, and zero reported production dependency audit findings. These are bounded checks, not a security certificate or a performance benchmark. Isolated staging now answers authenticated login and signed status checks, with no-store on status. Slack is not configured and the receiver is disabled there. Hosted privacy still needs verification, and production is unchanged. We distinguish tested code from a fully verified deployment.

## 18 · Team · 10:00–10:30 · Deva

**Show:** Sriman — technical lead; Abhi — staging setup and deployment; Deva — name only.

**Say:** Sriman is our technical lead, connecting the engineering and release work behind this system. Abhi handled staging setup and deployment. I am Deva. Abhi and I are presenting the story today. What holds the project together is a shared product question: how do we keep the useful speed of an agent while making consequential decisions visible? Our answer joins a rule, a human checkpoint when needed, and a record that people can inspect afterward.

## 19 · Future · 10:30–11:05 · Deva

**Show:** Verified synthetic pilot first; organization onboarding later.

**Say:** Our next step is a bounded synthetic pilot: verify supported host enforcement, the approval path, and hosted access boundaries together. The future audience is teams moving from individual agent experiments toward shared production workflows. Organization identity, OAuth, membership, tenant keys, invitations and pairing belong to that future; they are not completed onboarding today. We want to earn trust in a narrow workflow before expanding it. Back to Abhi for the central idea we want you to remember.

## 20 · Close · 11:05–11:40 · Abhi

**Show:** AI can propose. Your policy should decide.

**Say:** We began with the excitement of building quickly, and a reported example of what happens when instructions and actions come apart. AgentGate does not ask teams to give up that excitement. It gives them a practical checkpoint: routine work can flow, judgment has a place, and forbidden actions meet an explicit boundary on supported paths. We are building toward a verified pilot, not promising universal prevention. AI can propose. Your policy should decide. We welcome your questions.

---

## Judge Q&A · reserve 3 minutes

Seven likely questions; choose the relevant answers rather than reading all seven.

1. **Why this instead of competitors, native permissions or a sandbox?** Native controls and sandboxes remain valuable. AgentGate’s focus is a reviewable action policy, a selective human checkpoint, and an understandable event trail across supported integrations. We have not proved every competitor lacks these features. Judge our workflow, not a claim that nothing else exists.
2. **Why deterministic rules instead of another LLM?** The configured rule decides, so the same action and policy state have a predictable result. No model call is required for the decision. This does not mean rules recognize every dangerous action; coverage still needs testing and maintenance. Repetition budgets also depend on session state.
3. **Can the host or agent bypass it?** Yes, actions outside installed, supported hooks are outside coverage. Verify the integration and combine it with permissions, sandboxing and deployment controls. AgentGate is not a universal execution barrier.
4. **How much latency does it add?** Local evaluation needs no network or LLM call. We have no verified latency benchmark to quote. Human approval intentionally adds waiting; we would measure local overhead and end-to-end approval time separately in a pilot.
5. **What security is actually proven?** Tests cover specific mechanisms: raw-body Slack signature and timestamp checks, signed dashboard sessions, server-side secrets, and pending/unexpired atomic finalization. Authenticated staging checks work; Slack is unconfigured and receiver disabled there. Hosted privacy remains unverified. Audit results are not a security certification.
6. **Who would use it, and what is next?** Teams using supported coding-agent hosts who want explicit review around consequential actions. Start with a synthetic pilot, then verified team onboarding. OAuth, organization membership, tenant keys, invites and pairing are future work; we are not claiming customer adoption.
7. **What if approval arrives late or the API fails?** The earlier local/server deadline wins, and only a still-pending, unexpired request can finalize. API failure follows configured fallback, which may be ask. Published `agentgate-guard@0.1.0` originally defaults to 120 seconds; the source defaults to 900. Explicitly configure local `approval.timeout_seconds: 900` and server `AGENTGATE_APPROVAL_TIMEOUT_SECONDS=900`, verify initialization and host limits, and rehearse the installed version.

## Private presenter notes — do not read aloud

- Source: Simon Sharwood, The Register, 21 July 2025: https://www.theregister.com/2025/07/21/replit_saastr_vibe_coding_incident/ . Article text independently fetched and checked for this draft. It attributes the account to Lemkin, reports deletion despite instructions, and says rollback worked. Do not import the repo timeline’s exact dates or later apology claim without separate evidence.
- Read and aligned with `assets/v4/SOURCE-EVIDENCE.md`. `apps/dashboard/lib/incidents.ts` supplies the discovery URL, not independent verification. Genuine Register capture is available at `assets/v4/register-replit-header-crop.png`. The original URL redirects to https://www.theregister.com/software/2025/07/21/vibe-coding-service-replit-deleted-production-database/719783 . If supplemental Invariant material appears, label it security research using demo repositories, not a customer breach. Never invent a screenshot, quote or statistic.
- Existing interface captures may show older timeouts. Label them historical; do not present an old 120-second screen as current 900-second behavior.
- Package distinction belongs here and in Q&A, not on every public slide: original published `agentgate-guard@0.1.0` uses 120 seconds; current source defaults to 900. Local policy, server environment, initialization behavior, installed version and host timeout support must be checked together. Existing policies are not overwritten by initialization.
- Current staging: secure bypass access; authenticated login 200; signed status 200 with no-store; project/auth/Supabase configured. Slack unconfigured; receiver disabled. Host privacy unverified; production unchanged. Do not call this a completed live Slack demo.
- Never execute illustrative SQL or mutate a database to manufacture an approval/event. Use genuine labeled captures or a separately rehearsed synthetic flow with an approved supported path.
