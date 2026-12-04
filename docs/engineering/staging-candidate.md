# Reviewed dashboard staging candidate

Preparation only; not production approval. Base: `167f4f68fff97130b1ad3a28d37a152972c44f00` (`origin/main`). Branch: `staging/reviewed-dashboard-candidate`.

## Integrated manifest

Non-force, non-fast-forward merges, in this order:

| PR | Exact source head |
| --- | --- |
| #119 private dashboard reads | `e302a50744769b1535bbb327dc26b0a86475bf8d` |
| #120 dependencies / Next proxy | `aa69f75d8085e6add473079d80eed77fa1fb55b9` |
| #130 approval labels | `6ab424027c51e4e8ef846970ce57645e842c35ed` |
| #131 disabled-by-default GitHub receiver | `d3b5d4370e386849d218c74d3ca714e5f1309b04` |
| #132 landing/install copy | `2015220a5b715e88948e538793db3daf63d0af4d` |

Integration merge head before this evidence document: `bdf92665165007a0560ec5611f732ef35d17073b`.
Only conflict: #130's ApprovalsPanel documentation versus #119's authenticated reads. Kept authenticated-read wording and Slack-review guidance. No executable conflict resolution. Auto-merges retain signed reads, connection propagation, disabled approval buttons and policy-versus-approval labels. Receiver remains 404 unless `GITHUB_PR_PILOT_ENABLED` is exactly `true`; no configuration was enabled.

Excluded #116, #112, #128 and all other drafts/handoffs. No production writes, deployment, migration application or main merge.

## Local evidence and limits

Existing dependencies only; no installs (approximately 839 MiB disk free). Node `v25.9.0`, TypeScript `5.9.3`, Vitest `2.1.9`.

- `npm test`: exit 0; 1,586 package tests + 310 dashboard tests, 33 files total.
- Separate `npm test --workspace=dashboard`: exit 0; 310 tests, including signed reads, labels, receiver and landing coverage.
- `npm run typecheck`: exit 0, both workspaces.
- `git diff --check origin/main`: exit 0.
- Dependency validation **fails**: installed Next `15.5.29`, but #120 requires `^16.5.0` and lockfile pins `16.5.0`. Installed Next's nested PostCSS is `8.4.31`; candidate lockfile requires `8.5.23`. Root PostCSS is `8.5.34` in both. `npm ls next --workspace=dashboard` exits 1 (`ELSPROBLEMS`).
- Thus these are source checks against stale dependencies, NOT validation of #120's upgraded runtime, proxy routing or security fixes. Build intentionally not attempted with incompatible Next; no clean-install/build/audit claim. No hosted ACL, Realtime, browser, Slack or live Claude verification performed.

Local logs: `/tmp/agentgate-candidate-all-tests.log`, `/tmp/agentgate-candidate-dashboard-tests.log`, `/tmp/agentgate-candidate-typecheck.log` (not committed).

## Fresh Node 22 verification (supersedes stale-dependency limits above)

Parent reran checks on candidate `ae906b1f88038c196a33624352577f442b515881` after removing only generated build cache to recover disk space:

- Node 22; `npm ci --ignore-scripts`: passed using exact lockfile.
- Full `npm run ci`: passed formatting, lint, typechecks, 1,586 package tests and 310 dashboard tests (1,896 total).
- `npm run build`: passed package build and Next.js **16.5.0** production build, including proxy and signed-read routes.
- `npm audit --omit=dev --audit-level=moderate`: passed, **zero production dependency vulnerabilities**.
- Socket-only disposable PostgreSQL **14 and 18**: `supabase/test/private-dashboard-acl.sh` passed on both. Verified table/column privilege revocation, preserved service writes and unrelated publication entries, migration idempotence, refusal/rollback for inherited grants, inherited service privileges and broad publication cases. No existing database touched; disposable clusters removed by test cleanup.

Logs: `/tmp/agentgate-candidate-clean-{install,ci,build,audit}.log`, `/tmp/agentgate-candidate-pg14.log`, `/tmp/agentgate-candidate-pg18.log`.

These results supersede the earlier stale-install runtime limitation. They do not cover hosted Supabase REST/Realtime, real Slack delivery, browser/Claude host behavior, or excluded approval UI/Slack branches. No production actions performed.

## Guarded approval readiness branch (local integration only)

Branch `staging/guarded-approval-readiness` starts at verified candidate `7f6f282` and adds non-fast-forward merges of:

- #133 exact head `9c65fe1917b1d745c8c2e060f4db9571c6513dd5` (merge `bde7fb8`), including its prerequisite Slack race/deadline fixes.
- #134 exact head `4b573afa5b77a964dcbfdf921260ecd88591f669` (merge `7ef73cd`), including #116's authenticated route and same-origin JSON follow-up `811ef4a`.

Read review conversations for #116/#133/#134 before integration. #116's requested origin/JSON guards and rejection tests are included; #133/#134 had no posted code-review blockers at inspection. This is not independent approval.

Resolved #130/#134 panel/test conflicts by enabling decisions **only** alongside the guarded route, preserving #119's `connected` propagation and supplied event rows, authenticated project reads, and #130's policy-verdict labels. Added regression coverage for connection controls/supplied events and retained policy-label assertions. Removed obsolete read-only/Slack-only guidance from the interactive panel. The shared password identifies source `dashboard`, not an individual actor.

Security inspection: route verifies signed session, same-origin POST (rejects absent/wrong origin and non-same-origin fetch metadata), JSON content type, UUID, bounded 4 KiB body and action before shared decision helper. Helper retains server-controlled project filtering, conditional pending updates and deadline cutoff; refreshes read persisted project-scoped state after races. Slack retains signed raw-body verification/replay window and response URL validation; durable decisions precede ACK, bounded card refresh runs through Next `after`. Forwarded host/protocol handling depends on trusted deployment proxy headers; hosted proxy/session/origin behavior still needs isolated verification. Never trust arbitrary forwarded headers on an untrusted direct deployment.

Node **v22.22.2**, existing exact-lockfile dependencies only, no installs:

- `npm run ci`: exit 0; formatting, lint, typecheck; **1,586 package + 339 dashboard = 1,925 tests**, 34 files.
- `npm run build`: exit 0; package and Next **16.5.0** production build includes `/api/approvals/[id]/decide` and proxy.
- `npm audit --omit=dev --audit-level=moderate`: exit 0, **zero vulnerabilities**.
- `git diff --check`: exit 0.

Logs: `/tmp/agentgate-guarded-{ci,build,audit}.log`. Earlier candidate PostgreSQL 14/18 ACL evidence is inherited, not rerun; this integration changes no migrations. No live database writes, hosted tests, main merge, PR creation or deployment performed. Existing pilot untouched. Remote mandatory approval/host enforcement (#74/#88) remains separate and unverified by these local dashboard/Slack tests; neither ACK nor dashboard success proves a host blocked execution. All required gates below still apply.

## Required gates

Follow scratch `staging-pilot/RELEASE-PLAN.md` and its hosted privacy runbook. First provision isolated synthetic staging without production credentials/consumers. Install exact lockfile on a runner with capacity, use supported CI Node, rerun full CI/build and production dependency audit on actual candidate head. Independently review candidate and exact-head checks. Verify signed project-scoped dashboard before migration; database owner checks migration history, grants and publication. Only then apply migration in authorized isolated staging, verify both client roles denied REST and Realtime access, and signed reads/service writes continue working. Use forward migration if older migration already ran.

Organizer clearance (#129 is a request, not approval), owner approval, independent review and hosted evidence remain mandatory before any applicable production action. #74/#88 enforcement and approval timing gates remain open. PR alerts are not a merge gate or enforcement proof. Do not enable receiver or deploy this combined candidate without separate authorization.
