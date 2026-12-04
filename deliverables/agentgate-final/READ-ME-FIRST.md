# AgentGate — submission pack

- `AgentGate-Final-Pitch.pptx`: 15 editable widescreen slides, presenter notes included. Structure validated; no rendered visual inspection completed.
- `PRESENTATION-SCRIPT.md`: four-minute narration, screen actions and honest fallback paths.
- `TEAM-HANDOFF.md`: five-person roles and release/demo readiness checklist.
- `SLIDE-OUTLINE.md`: editable text version.
- `evidence/`: final Node22 combined CI (1,955 passed), production audit (zero vulnerabilities), and successful dashboard build. These do not prove hosted privacy or production readiness.

## Deployment status

Candidate: b436a92caf757d64de8224ae47e014159d90f2d0, branch `staging/onboarding-readiness`.
PR: https://github.com/srimanh/agentgate/pull/137

Abhi's intended staging site: https://agentgate-staging.vercel.app — last checked `/setup` and `/api/setup/status` returned404. Do not submit as confirmed candidate deployment yet. Abhi must provide resulting branch Preview URL and deployed SHA.

Existing candidate Preview: https://agentgate-kku3-git-staging-onboarding-r-a37104-srimans-projects.vercel.app/setup — last unauthenticated fetch redirected to login; authenticated application/database operation not verified.

## Boundaries

Synthetic-only staging isolation confirmed by owner. Staging tests authorized in user conversation. No production merge/deployment performed. Event clearance remains unconfirmed. Supabase schema, REST/Realtime privacy and end-to-end Slack rehearsal remain pending; secure authenticated project access is not available to this assistant. Never put service keys or passwords in this pack.

Future improvements are explicitly labeled: individual identity, organization membership, OAuth connections, tenant credential isolation, invitations and pairing. Guided pilot setup does not implement these backend features.
