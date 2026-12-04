# AgentGate — final slide outline

15 slides · 650 seconds / 10m 50s suggested narration · 15-minute slot leaves 4m 10s for transitions + Q&A.

Screenshots: genuine historical repository captures, cropped with Pillow. No customer metrics or private records. Screenshot 8 is a synthetic demo event; other images are public product UI or empty state. Historical imagery is not proof of current hosted deployment/privacy.

Two presenters: Abhinivesh slides 1–7 + 15; [NAME] slides 8–14. Sriman is credited technical lead, not a speaker. Three project contributors; speaking allocations do not assert historical contributions. Replace [NAME] and contribution placeholder before presenting.

## 01. AgentGate — 35s

**Beat:** Safety gate for AI coding agents.
Open with the product promise: a safety gate between an AI coding agent and the commands it wants to run. The screenshots are genuine historical product captures, not proof of today’s hosted deployment. This pitch demonstrates the concept and implementation while keeping that distinction explicit.

## 02. “Clean up the test data.” — 40s

**Beat:** The moment of risk.
Use a hypothetical story, not a customer anecdote. A developer gives a reasonable instruction. The agent chooses a destructive command. The gap is between what the person meant and what the tool will execute. Backups and reviews matter, but intervention before execution is the opportunity.

## 03. Not every command needs a meeting. — 45s

**Beat:** Three outcomes.
Explain traffic lights in everyday language. Allow routine work. Ask a person about context-dependent risk. Block forbidden actions. These are policy decisions, not a claim that the system understands every possible dangerous command. Coverage depends on configured rules and supported host hooks.

## 04. A checkpoint. Before execution. — 45s

**Beat:** Where it sits.
Read left to right. Supported agent hosts send a proposed tool action into the local hook. The policy engine checks it. The hook returns the host’s expected JSON decision. An ask can involve the approval API and Slack. AgentGate is not a universal operating-system sandbox; unsupported or bypassed host paths need separate controls.

## 05. Try the dangerous command. See why. — 50s

**Beat:** Show the policy.
Use this screenshot as the reliable offline demonstration. It is a historical playground capture, showing a shell command matched to a blocking rule and a safer suggestion. The browser playground is not proof that a host hook is installed or that Slack and the hosted API are connected. Explain the reason, not just the red label.

## 06. Risky does not always mean forbidden. — 45s

**Beat:** The human checkpoint.
Continue with force-push as a second example. Rewriting shared history may be intentional, so the policy asks rather than blindly allowing or permanently blocking it. The approval path gives a person the command, context and rule. Do not describe this historical sample event as a live approval during the presentation.

## 07. One request. One final decision. — 50s

**Beat:** Approval is a state machine.
An ask creates a pending approval. The local wait uses the earlier local or server deadline, so the server cannot extend the client’s allowed wait. The database decision checks pending state and expiry atomically, preventing late or duplicate decisions from winning. API failure behavior must follow configured fallback; do not call every outage fail-closed.

## 08. The decision leaves a trail. — 40s

**Beat:** Visible accountability.
Show the full historical event detail. It connects the command, target, rule and sample approval timeline so a reviewer can understand what happened. The all-zero-style event ID and demo context are sample data. This screenshot is not a claim of production adoption, customer analytics or current deployment connectivity.

## 09. Local speed. Connected judgment. — 50s

**Beat:** Behind the product.
Explain the architecture without reading every technology. The TypeScript CLI and YAML policy evaluate locally. Only the ask path needs the Node approval API and Slack. Supabase Postgres stores approval state and events. The Next dashboard reads on the server behind signed sessions. Service-role credentials are not sent to the browser. Public playground and authenticated dashboard are different surfaces.

## 10. The hard part is the edge cases. — 50s

**Beat:** Engineering beneath the demo.
Focus on implementation work rather than buzzwords: deterministic policy matching and host response contracts; deadline-aware approval polling; atomic finalization; Slack signatures over the raw request body with timestamp checks; signed dashboard sessions and server-side reads. These boundaries are why a small product requires substantial engineering. They are not a blanket security guarantee.

## 11. Built with tools we can explain. — 40s

**Beat:** Real stack.
Versions are verified against repository manifests: Next 16, React 19 and Tailwind 3; Vitest 2 in the dashboard manifest. CI runs Node 22, while the root engine permits Node 20 and later. The CLI is TypeScript and Node with YAML policy. Supabase supplies Postgres, Slack supplies the approval interface, and Vercel and GitHub Actions cover hosting and CI.

## 12. Tested code. Honest deployment status. — 45s

**Beat:** Evidence, not promises.
These are supplied verified repository checks for tree b436a92, not numbers from the old screenshot: 1,955 tests, zero production dependency audit findings, and a passing build. They are a snapshot, not a security certification. Supabase staging isolation is confirmed. Hosted privacy, event clearance and the deployment source update are not yet verified; production remains unchanged.

## 13. Ownership made the system connect. — 40s

**Beat:** Three-person team.
Historical contribution statements are limited to confirmed facts. Sriman led major development, integration and release coordination. Abhinivesh handled staging setup and deployment. The third teammate’s name and actual contribution need confirmation; replace the editable placeholders before presenting. Exactly two presenters: Abhinivesh presents slides 1–7 and 15; [NAME] presents slides 8–14. Sriman is credited technical lead and is not presenting or participating in the recording. Speaking assignments do not imply historical ownership.

## 14. Earn trust before expanding scope. — 40s

**Beat:** Current boundary → next milestone.
Keep the scope honest. Historical screenshots demonstrate the interface. Current API status is not connected; isolated staging exists, but hosted privacy and clean event verification remain pending. The original published package is agentgate-guard 0.1.0 with executable agentgate, and its original 120-second behavior differs from explicit current 900-second client/server/init configuration. Org identity, OAuth, invites and tenancy are future work, not shipped features.

## 15. AI can propose. Your policy should decide. — 35s

**Beat:** The takeaway.
Close with the value: keep routine work fast, pause when judgment matters, stop forbidden operations. Ask judges to evaluate the clear policy decision, human checkpoint and visible event trail rather than a claim of universal safety. Invite questions. The planned 650-second talk is 10 minutes 50 seconds, leaving over three minutes in a fifteen-minute slot.

## Rebuild + provenance

Run `python3 deliverables/agentgate-final/build_pitch.py`. Existing python-pptx and Pillow required; no install/network/server. Sources: `docs/product/screenshots/`. Assets are cropped, never reconstructed screenshots. Hero crop intentionally excludes stale statistics, incident ticker and obsolete install command.

Verified stack: dashboard package manifest Next ^16.5.0, React ^19.0.0, Tailwind ^3.4.19, Vitest ^2.1.9; CI Node 22 (root engine >=20). Evidence snapshot 1,955 tests / zero production audit findings / build pass supplied in task brief for b436a92, not rerun by generator.

Package caveat: published `agentgate-guard@0.1.0`, executable `agentgate`, original 120s timeout; current client/server/init must explicitly agree on 900s. API fallback can be ask: no universal fail-closed claim. Host coverage depends on installed supported hooks. Staging isolation confirmed; hosted privacy, event clearance and source update unverified; production unchanged.

## Validation / preview limitation

Structural validation: 15 slides, 15 speaker-note sections, five embedded screenshot placements, all shapes within slide bounds. Slides 5, 6 and 8 include large plain-language decision callouts; screenshot text remains supporting detail. Architecture lower-card body boxes stay within card fills; source-level line-fit estimates only, not rendered text-fit verification. Visual rendering still needs PowerPoint/Keynote review. LibreOffice PDF export attempted, but `/opt/homebrew/bin/soffice` points to missing `/Applications/LibreOffice.app/Contents/MacOS/soffice`; no PDF produced. No installs or servers used.
