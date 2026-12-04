# AgentGate — presentation entry point

**15 slides · 1,385 spoken words · target 10:50 within 10–12 minutes.** Reserve remaining 4:10 in 15-minute slot for transitions and questions. Judge answers are outside narration.

- [Live narration, timings and judge answers](FINAL-PRESENTATION-SCRIPT.md)
- [Recording narration and capture directions](VIDEO-SCRIPT.md)
- [Team credit, evidence and rehearsal checklist](TEAM-HANDOFF.md)
- [Package status and release gates](READ-ME-FIRST.md)

## Exact deck order

Title → hypothetical incident → traffic lights → checkpoint → playground block → ask example → state machine → dashboard event → architecture → engineering → stack → evidence → team → future → close.

Optional non-executing CLI overlay belongs on slide 5 only, not dashboard slide 8. No completed setup screenshot is claimed. `SLIDE-OUTLINE.md` controls slide order; verify deck notes use latest speaker correction.

## Two presenters; three project members

- Abhinivesh (Abhi): slides 1–7 + 15. Confirmed contribution: staging setup/deployment.
- [NAME]: slides 8–14. Confirm name and actual contribution before public presentation/export.
- Sriman: major technical lead, development, integration and release coordination. **Not speaking, recording, or taking a live presentation role.**

Handover after slide 7 to [NAME], after slide 14 to Abhi. Speaking assignments are suggestions, not historical attribution; no invented percentages.

## Boundaries

- Quoted SQL in `agentgate test` is non-executing; no database connection or destructive live action. Rehearse optional overlay first; otherwise use historical playground capture.
- Historical images and synthetic event data are not current hosted/privacy proof. No live approval mutation without full synthetic rehearsal.
- Supplied `b436a92` evidence: 1,955 passing tests, zero production dependency audit findings, passing build. Snapshot, not security certification.
- Staging isolation confirmed; hosted privacy, event clearance and deployment source update unverified. Production unchanged.
- Organization identity, OAuth, invites and tenancy remain future work. Host coverage and API fallback are bounded, not universally fail-closed.
