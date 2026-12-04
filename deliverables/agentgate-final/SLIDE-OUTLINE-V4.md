# AgentGate / V4 / 20-slide outline

Total: 680 seconds. Two presenters: Abhinivesh and Deva; Sriman credited lead, not speaking.

Visual system: cream editorial paper, ink panels, coral/yellow/lime decision accents. Approximate Pillow previews, NOT native PowerPoint rendering. Fonts: Avenir Next, Georgia, Courier New.

## 01 / Your agent can act. Your policy should decide. / 30s

The safety checkpoint
Open on the moment before execution. AgentGate is a policy checkpoint for supported AI-agent tool hooks, not an operating-system sandbox.

## 02 / A code freeze did not stop the agent. / 35s

Reported incident
The Register reported on July 21, 2025 that Replit’s coding agent deleted a production database during a code freeze, according to SaaStr founder Jason Lemkin. Attribute the account; do not claim an independently audited root cause or that AgentGate would certainly prevent it.

## 03 / The gap sits between instruction and action. / 35s

Incident sequence
Reported sequence, not forensic reconstruction. Code freeze, destructive database action, then recovery discussion and public apology. AgentGate targets the pre-execution decision point; no prevention guarantee.

## 04 / Three people inherit one risky command. / 30s

Human cost
Explain developer uncertainty, reviewer interruption and owner accountability. These are product motivations, not measured customer outcomes.

## 05 / Access answers “can.” Policy answers “should.” / 30s

Permissions ≠ policy
A tool permission grants capability. AgentGate evaluates an individual proposed action against configured policy and returns a decision. Neither replaces database permissions, backups or isolation.

## 06 / One useful pause. Before the tool runs. / 35s

Our checkpoint
Trace a supported host hook into local policy evaluation and back to the host decision. Ask requests can enter the approval service. Unsupported or bypassed paths are outside this checkpoint.

## 07 / Routine work moves. Risk gets a decision. / 35s

Three outcomes
Allow when no matching rule requires intervention. Ask when human context matters. Block forbidden patterns. Decisions depend on configured coverage, not omniscient intent detection.

## 08 / A small file makes the boundary explicit. / 40s

Policy as code
Illustrative configuration using the current Policy schema. Current approval setting is explicitly 900 seconds, unlike the original 0.1.0 120-second behavior. This is not a deployment screenshot.

## 09 / Concrete checks. Not a promise to catch everything. / 40s

Rule coverage
Explain configured SQL checks, shell blocking, secret-related file and domain rules, and repeat budget. Examples illustrate coverage, not a claim every obfuscation or host path is blocked.

## 10 / See the command. Understand the stop. / 35s

Real product / playground
Genuine historical repository playground capture. Offline UI evidence, not proof of live host installation or current Slack connectivity. The oversized annotation communicates the meaning without requiring screenshot microtext.

## 11 / A request has a lifetime. Not endless consent. / 40s

Human approval
Pending approvals can become approved, denied or expired. The earlier client or server deadline wins. Atomic finalization rejects late and duplicate decisions. API fallback behavior remains configuration-dependent.

## 12 / The event tells the whole decision story. / 35s

Visible accountability
Genuine historical synthetic demo record. Explain the command, matched rule and approval trail. This is not a private customer record or proof of production adoption.

## 13 / Local decision. Connected human judgment. / 40s

Architecture
TypeScript CLI evaluates YAML locally. Ask can call the approval API and Slack. Postgres stores approval and event state. Dashboard reads server-side behind signed sessions. Avoid implying all actions need cloud round trips.

## 14 / Security lives at the edges. / 35s

Trust boundaries
Slack signatures cover the raw request body with timestamp checks. Dashboard sessions are signed and reads remain server-side. Service-role credentials are not sent to the browser. This is boundary design, not security certification.

## 15 / Time and concurrency change correctness. / 40s

Edge-case engineering
The client uses the earlier local or server deadline. Atomic pending and expiry checks ensure only a valid first decision finalizes. Explicit 900-second configuration must align client, server and init; host hook timeout includes margin. No universal fail-closed claim.

## 16 / Each layer has a job. / 30s

Real stack
Verified manifest stack: TypeScript CLI, Next 16, React 19, Tailwind 3, Supabase Postgres, Slack, Vercel, GitHub Actions and Vitest. Node 22 is the verification runtime; root engines allow Node 20 and later.

## 17 / Proof in the repository. Scope in the footnote. / 35s

Engineering evidence
Supplied verified engineering snapshot: 1,955 tests on Node 22, zero production dependency audit findings and passing build. Not rerun by this generator, not a security certification. Staging bypass login and signed status return 200 with no-store; Slack remains off, host privacy unverified and production unchanged.

## 18 / Three contributors. One shared checkpoint. / 25s

Team
Credit confirmed work only. Sriman led development, integration and release coordination, and is not speaking. Abhinivesh handled staging setup and deployment. Deva is credited without an invented historical role. Presenter assignments stay in scripts, not on public slides.

## 19 / Make shared trust a product capability. / 30s

Next chapter
Organization OAuth, membership, tenant keys, invites and pairing are future work, not shipped. Next milestone is to verify hosted privacy and finish a clean end-to-end connected demonstration before expanding organizational scope.

## 20 / AI can propose. Your policy should decide. / 25s

Close
Close with three concrete behaviors: allow routine work, ask when context matters and block forbidden actions. Invite questions on the policy file, approval lifetime and event trail. Avoid universal prevention claims.

## Provenance and validation

Product images: genuine historical docs/product/screenshots captures, copied/scaled into assets/v4/product*. No private customer data. Incident evidence: genuine Register article header crop supplied by source researcher and embedded on slide 2; current webpage capture of historical report, not a 2025 screenshot. Rollback later worked. Source: https://www.theregister.com/2025/07/21/replit_saastr_vibe_coding_incident/
Illustrative policy schema: packages/agentgate/src/types.ts. Explicit 900s client/server/init agreement, not original published agentgate-guard@0.1.0 default of 120s. API fallback configuration-dependent. Host path coverage limited to installed supported hooks.
20 slides and speaker notes; shape bounds asserted. Pillow contact sheet visually inspected after build; screenshot crops tightened after first inspection. No obvious overlaps in approximate storyboard. Pillow font mapping differs from PowerPoint and cannot validate native text layout. No installs, servers or original V3 edits.
