# AgentGate — team handoff

Use with `PRESENTATION-SCRIPT.md`. Goal: a clear four-minute story, one safe policy demonstration, and honest evidence. **Unchecked means pending, not passed.**

## Five-person split

| Role                          | Owner                      | Before presenting                                                                                     | During presentation                                                    |
| ----------------------------- | -------------------------- | ----------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Story and timing              | Sriman                     | Rehearse 15 slides in four minutes; approve claims and fallback wording                               | Narrate; keep time; choose fallback when needed                        |
| Staging and deployment        | Abhi                       | Deploy candidate in Vercel project `agentgate-staging`; record deployed SHA and verification evidence | Confirm go/no-go before start; no on-stage deploy                      |
| CLI and policy demo           | Teammate 3 — [assign name] | Prepare isolated synthetic project, pinned package, initialized policy, verified block result         | Run only the policy-test command on slide 8                            |
| Approval and dashboard demo   | Teammate 4 — [assign name] | Rehearse signed Slack flow and dashboard state; sanitize captures                                     | Operate verified synthetic flow, or show labeled diagram/local capture |
| Evidence and stage operations | Teammate 5 — [assign name] | Collect links, test artifacts, privacy review and organizer response; prepare offline deck            | Advance slides, monitor timing, keep fallback ready                    |

## Current evidence — do not upgrade claims without proof

- Public npm package `agentgate-guard@0.1.0` verified; executable name is `agentgate`.
- Latest candidate supplied for this handoff: `b436a92`, staging/onboarding-readiness; CI passed. Deployment of that candidate is **not confirmed** here.
- Final Node22 combined CI rerun on tree equivalent to `b436a92`: **1,955 tests passed** (1,586 package + 369 dashboard). Local log: `/tmp/agentgate-final-ci.log`. Production dependency audit: **0 vulnerabilities**, `/tmp/agentgate-final-audit.json`.
- Six-step setup is pilot configuration, **not** actual identity, organization accounts, or OAuth onboarding.
- Signed dashboard reads and decision guards are implemented. Signed Slack workflow is implemented; new hosted staging end-to-end behavior is **unverified**.
- Source approval default: **900 seconds**. Published `0.1.0` default: **120 seconds**, requiring explicit configuration for 900 seconds.
- Staging Supabase project: `cyhrczlxfpyzbbtoigzj`; owner confirms synthetic-only data. This statement is **not hosted privacy proof**.
- Abhi is deploying in Vercel project `agentgate-staging`. Canonical URL `https://agentgate-staging.vercel.app` was last reported **404 at `/setup`**. Do not describe it as the latest working deployment.
- Hosted privacy proof: **pending**. Organizer approval: **not confirmed**. Neither is implied by package publication or CI.

## Link and evidence sheet

Replace placeholders with actual evidence; never invent a URL or confirmation.

| Item                                   | Link / record                                                                        |
| -------------------------------------- | ------------------------------------------------------------------------------------ |
| Public package                         | https://www.npmjs.com/package/agentgate-guard/v/0.1.0                                |
| Repository                             | https://github.com/srimanh/agentgate                                                 |
| Candidate commit                       | https://github.com/srimanh/agentgate/commit/b436a92caf757d64de8224ae47e014159d90f2d0 |
| Candidate CI                           | [CI run URL, SHA, completion time]                                                   |
| Final combined 1,955-test report       | `/tmp/agentgate-final-ci.log` (Node22)                                               |
| Final production dependency audit      | `/tmp/agentgate-final-audit.json` (zero vulnerabilities)                             |
| Vercel candidate deployment            | [deployment URL, deployed SHA, timestamp — pending]                                  |
| Canonical site                         | https://agentgate-staging.vercel.app — unverified; last `/setup` result 404          |
| Synthetic-data owner confirmation      | [confirmation location and date]                                                     |
| Hosted privacy checks                  | [evidence location — pending]                                                        |
| Slack/dashboard rehearsal              | [sanitized evidence, request ID, deployment SHA, timestamp — pending]                |
| Organizer response                     | [response location — not confirmed]                                                  |
| Final slides / offline export          | [file or URL]                                                                        |
| Safe CLI recording / dashboard capture | [file or URL, version and date]                                                      |

## Readiness checklist

### Story and evidence — Sriman + Teammate 5

- [ ] Rehearse all 15 slides within four minutes, including screen changes.
- [ ] Label the problem scenario “imagined”; no borrowed incident claims.
- [ ] Use allow / ask / block only for supported, configured interception paths; no universal coverage claim.
- [ ] Retain matching final combined test log when showing “1,955 tests passed.”
- [ ] Mark future work clearly: organization accounts, OAuth, tenant isolation, invitations, observability.
- [ ] Remove fabricated metrics, compliance claims, customer adoption, and unverified production-readiness language.
- [ ] Record organizer requirements and response. If approval is required but absent, do not represent the hosted pilot as approved or open it to participants.

### Deployment and privacy — Abhi + Teammate 5

- [ ] Record actual deployment URL, SHA and timestamp; match intended candidate rather than assuming latest.
- [ ] Open actual deployed `/setup` and required dashboard routes; record results. Separately recheck canonical routing before sharing it.
- [ ] Confirm synthetic-only fixtures; inspect visible dashboard, Slack messages and captures for secrets or personal data.
- [ ] Record hosted privacy checks, including unauthorized dashboard reads and decision attempts being rejected. Do not treat signed endpoints alone as complete privacy verification.
- [ ] Keep credentials out of slides, terminal history shown on stage, captures, and this handoff.
- [ ] Record known gaps. No hosted privacy claim until evidence supports it; synthetic-only status alone is insufficient.

### Published-package configuration — Teammate 3 + Abhi

Use an isolated demo directory, not a real database project. Prepare before the pitch:

```bash
npm install -D --save-exact --ignore-scripts agentgate-guard@0.1.0
npx --no-install agentgate init
```

- [ ] Set `approval.timeout_seconds: 900` explicitly in local `agentgate.yaml`; initialization does not overwrite an existing policy.
- [ ] Rerun `npx --no-install agentgate init` after configuration so generated hook configuration is refreshed.
- [ ] Set server `AGENTGATE_APPROVAL_TIMEOUT_SECONDS=900`; restart/redeploy the server.
- [ ] Verify relevant host request-timeout limits and actual approval behavior before claiming a 900-second hosted window. Configuration is not runtime proof.
- [ ] Record package version and selected demo policy. Do not claim published `0.1.0` inherits source defaults.

### Safe CLI demonstration — Teammate 3

- [ ] Rehearse exactly this policy-only command with the selected demo policy:

```bash
npx --no-install agentgate test --sql "DROP TABLE users"
```

- [ ] Verify actual block decision and displayed rule/reason. Do not fabricate terminal output.
- [ ] Keep input as a quoted argument to `agentgate test`; never paste it into a database console, migration, or execution tool.
- [ ] Explain this proves policy evaluation, not an end-to-end database enforcement test.
- [ ] Prepare a sanitized recording labeled with its version/date if terminal operation fails.

### Slack and dashboard — Teammate 4 + Abhi

- [ ] On the actual candidate deployment, create a synthetic ask request through the intended supported path.
- [ ] Verify signed Slack delivery, authorized approve/deny handling, and matching dashboard final state. Rehearse both decisions before choosing one for the pitch.
- [ ] Confirm forged/invalid signatures and unauthorized decision attempts are rejected; record sanitized evidence.
- [ ] Rehearse expiry behavior separately; do not wait 15 minutes on stage or claim that runtime was tested unless it was.
- [ ] Use no real destructive action. If any stage remains unverified, slide 9 stays a diagram, not a live claim.
- [ ] Prepare a clearly labeled local dashboard view or static capture if hosted access is unavailable.

## Go/no-go five minutes before presenting

| Condition                                                    | Show                                                                                           |
| ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| Safe CLI test rehearsed                                      | Live policy-only CLI test                                                                      |
| CLI not reliable                                             | Labeled recording; no improvised commands                                                      |
| Hosted Slack + decision + dashboard rehearsal fully verified | Prepared synthetic live flow, within 18 seconds                                                |
| Any hosted approval step unverified                          | Architecture diagram with “implemented; hosted rehearsal pending” label                        |
| Hosted dashboard not verified                                | Labeled local view or static capture                                                           |
| Canonical URL still broken or deployment mismatch            | Omit deployment link from closing slide; use verified package/repository links                 |
| Privacy evidence or required organizer approval missing      | No claim of approval, privacy assurance, or public hosted readiness; keep demo local/synthetic |

**Presenter rule:** Never turn a pending checkbox into a spoken success. The strong close is an invitation to test one bounded workflow, not a claim that every agent action is already safe.
