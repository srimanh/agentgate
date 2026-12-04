# AgentGate — three-person team handoff

**15 slides · 1,394 spoken words · target 10:50 within 10–12 minutes · 15-minute slot leaves 4:10 for transitions and questions.** Four-minute references are retired. Unchecked means pending, not passed.

## Team credit and confirmed speaking roles

| Member                      | Historical contribution supported by brief                                                     | Confirmed presentation duty                                                    |
| --------------------------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Sriman                      | Major technical lead: development, integration and release coordination; no percentage claimed | Not presenting or recording; no live role or handover                          |
| Abhinivesh (Abhi)           | Staging infrastructure and deployment confirmed                                                | Slides 1–7 + 15; optional slide-5 CLI overlay, opening and close               |
| Deva                        | No separate development contribution supplied; do not infer from speaking role                  | Slides 8–14; event trail, architecture, engineering, evidence, team and future |

Team names and presenters are confirmed: Abhi and Deva present; Sriman receives engineering credit. No additional development attribution for Deva is supplied or needed in narration. Speaking duties do not establish feature ownership.

## Files and sequence

- `FINAL-PRESENTATION-SCRIPT.md`: complete live narration, timings, handovers and five judge questions/answers.
- `VIDEO-SCRIPT.md`: separate recorded narration, scenes and capture directions.
- `PRESENTATION-SCRIPT.md`: entry point; no competing short version.
- Exact `SLIDE-OUTLINE.md` sequence: 1 title → 2 hypothetical incident → 3 traffic lights → 4 checkpoint → 5 playground block → 6 ask example → 7 state machine → 8 dashboard event → 9 architecture → 10 engineering → 11 stack → 12 evidence → 13 team → 14 future → 15 close.
- Two presenters only: Abhi hands to Deva after slide 7; Deva hands back after slide 14. Sriman is credited on slide 13, not a speaker. Deck notes/outline speaker labels must reflect this latest correction before rehearsal; slide order stays unchanged. No completed setup capture is claimed.

## Evidence ledger — do not upgrade without proof

| Item                         | Supported status / evidence                                                                                                                     |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Public package               | `agentgate-guard@0.1.0`; executable `agentgate`; https://www.npmjs.com/package/agentgate-guard/v/0.1.0                                          |
| Repository                   | https://github.com/srimanh/agentgate                                                                                                            |
| Latest application candidate | `b436a92caf757d64de8224ae47e014159d90f2d0`; required CI and Vercel previews reported passed; not proof canonical staging points here            |
| Later documentation          | `07e4e6a` / `41303b3`; intended deployment source reported as `41303b3` on `staging/onboarding-readiness`; verify actual deployment SHA         |
| Combined Node 22 result      | **1,955 passed**, 1,586 package + 369 dashboard; retained `evidence/ci-node22.log`                                                              |
| Production dependency audit  | **0 vulnerabilities**, `evidence/production-audit.json`; not a full security audit                                                              |
| Next build                   | Successful; `evidence/dashboard-build.log`                                                                                                      |
| Stack                        | TypeScript, Node 22, YAML policy, Next.js 16, React 19, Tailwind 3, Vitest 2, Supabase Postgres, signed Slack callbacks, Vercel, GitHub Actions |
| Staging                      | Isolated Supabase staging confirmed. Abhi fixing fork-main deployment source to intended candidate; deployed URL/SHA verification pending       |
| Canonical URL                | `https://agentgate-staging.vercel.app`; earlier `/setup` reported 404. Recheck; do not publish as working without evidence                      |
| Hosted privacy               | **Unverified**. Synthetic-only owner confirmation and signed endpoints are not complete privacy proof                                           |
| Production                   | Unchanged; no production merge in this deliverable work                                                                                         |
| Event/organizer clearance    | Unconfirmed; do not imply approval                                                                                                              |
| Setup                        | Manual pilot guidance, not organization identity, OAuth, memberships or invitations                                                             |
| Status API                   | Configuration status, not proof of connection                                                                                                   |
| Captures                     | Existing genuine product screenshots are **historical**, not latest deployment, privacy or customer evidence                                    |

## Before rehearsal — Abhi + Deva

- [ ] Check team slide names and credits: Sriman led engineering integration; Abhi handled staging setup/deployment; Deva presents without invented development attribution.
- [ ] Confirm slide 11 stack, slide 12 evidence, slide 13 team; all 15 notes must match scripts and two-presenter allocation.
- [ ] Rehearse 1,394 spoken words near 130 words/minute; target 10:50 including brief transitions, never use obsolete four-minute target.
- [ ] Label incident hypothetical; no fabricated incident, adoption, savings, customer metrics or winning guarantee.
- [ ] Keep future capabilities explicitly future: organizations, sign-in, OAuth, invitations, tenant isolation and broader host coverage.
- [ ] Keep implementation claims bounded: local YAML matching and JSON hook responses; minimum local/server deadline; pending/unexpired atomic decisions; raw-body Slack signature/timestamp checks; signed dashboard sessions with service key server-side.
- [ ] Do not describe unsupported paths or API fallback-to-ask as universal fail-closed enforcement.
- [ ] Retain evidence files and exact candidate association; CI/build/audit do not prove production readiness.

## Before rehearsal — Abhi

- [ ] Record actual deployed URL, SHA, branch and timestamp. Verify intended source rather than assuming a Vercel preview or docs head is canonical deployment.
- [ ] Check `/setup`, dashboard routes and canonical routing. Do not deploy or change production on stage.
- [ ] Confirm synthetic-only data; inspect Slack, terminal and screenshots for secrets/private records.
- [ ] Record hosted authorization/privacy checks, including unauthorized reads and decisions rejected. Keep gaps visible.
- [ ] Record organizer response if required. No implied clearance or public-hosted readiness without evidence.
- [ ] Keep credentials out of deck, audio, terminal capture and handoff.

## Optional slide-5 CLI preparation — Abhi

These are **pre-event preparation instructions**, not commands executed by the document author. Prepare only in an isolated disposable demo directory, never a real database project.

```bash
npm install -D --save-exact --ignore-scripts agentgate-guard@0.1.0
npx --no-install agentgate init
```

- [ ] Set `approval.timeout_seconds: 900` explicitly in local `agentgate.yaml`; existing policies are not overwritten.
- [ ] Rerun `npx --no-install agentgate init` after configuration to refresh generated hooks.
- [ ] Set server `AGENTGATE_APPROVAL_TIMEOUT_SECONDS=900`, then restart/redeploy server.
- [ ] Published 0.1.0 defaults to 120 seconds; source defaults to 900. Configuration alone does not prove real-host or hosted 900-second operation. Check host timeout limits separately.
- [ ] Rehearse exact non-executing command with chosen demo policy:

```bash
npx --no-install agentgate test --sql "DROP TABLE users"
```

- [ ] Confirm actual verdict and reason. Never fabricate output. If unexpected, fix policy offline or show an honest labeled recording.
- [ ] Keep SQL as quoted text to `agentgate test`; never paste into database console, migration, shell execution or live agent tool call.
- [ ] Explain: no SQL execution, no database connection; reversible local policy test, not end-to-end host-interception proof.

## Approval and dashboard — Abhi + Deva

- [ ] On intended actual deployment, rehearse synthetic ask creation, signed Slack delivery, authorized approve/deny, and matching final dashboard state.
- [ ] Record sanitized request ID, timestamp, deployed SHA and result. Rehearse expiry and rejected invalid/unauthorized decisions separately.
- [ ] Do not wait 15 minutes on stage or claim runtime verified from config alone.
- [ ] **No live approval mutation without complete rehearsal.** Slide 6 uses historical ask example; slide 7 explains state machine. Slide 8 remains historical event detail, not CLI demo. Slide 9 is architecture.
- [ ] Never approve a real destructive action for demonstration.
- [ ] Historical capture label remains visible: “Historical product capture — not latest deployment/privacy proof.” Use no private user data.
- [ ] Verify policy verdict remains distinct from final human outcome in narration and visible record.

## Go/no-go five minutes before start

| Condition                                                               | Safe action                                                                                                |
| ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| CLI test rehearsed, expected real output                                | Run only policy-only command                                                                               |
| CLI unreliable                                                          | Labeled real recording; no improvised commands                                                             |
| Full hosted synthetic approval rehearsal complete and evidence retained | Keep current deck's historical ask example; additional synthetic flow only if separately planned and timed |
| Any approval step unverified                                            | Diagram; no live mutation                                                                                  |
| Hosted dashboard/privacy unverified                                     | Historical labeled synthetic capture; no live-readiness claim                                              |
| Deployment mismatch, broken canonical URL or unknown SHA                | Omit hosted URL; use repository/package links                                                              |
| Additional development attribution requested                             | Use only confirmed evidence; current narration needs no extra attribution                                  |
| Privacy/organizer clearance missing                                     | No privacy assurance, approval claim or public-hosted readiness claim                                      |

## Fill before final export

- Third member: **Deva**; presents slides 8–14. No separate development contribution supplied.
- Final deck: `AgentGate-Final-Pitch.pptx`; optional PDF: **[not supplied]**
- Actual staging URL / SHA / timestamp: **[pending verification]**
- Hosted privacy evidence: **[pending]**
- Approval rehearsal evidence: **[pending]**
- Organizer response: **[unconfirmed]**
- Narration rehearsal duration: **[record actual]**

Strong close: invite a bounded synthetic pilot. Never turn pending checkbox into spoken success.
