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

## Required gates

Follow scratch `staging-pilot/RELEASE-PLAN.md` and its hosted privacy runbook. First provision isolated synthetic staging without production credentials/consumers. Install exact lockfile on a runner with capacity, use supported CI Node, rerun full CI/build and production dependency audit on actual candidate head. Independently review candidate and exact-head checks. Verify signed project-scoped dashboard before migration; database owner checks migration history, grants and publication. Only then apply migration in authorized isolated staging, verify both client roles denied REST and Realtime access, and signed reads/service writes continue working. Use forward migration if older migration already ran.

Organizer clearance (#129 is a request, not approval), owner approval, independent review and hosted evidence remain mandatory before any applicable production action. #74/#88 enforcement and approval timing gates remain open. PR alerts are not a merge gate or enforcement proof. Do not enable receiver or deploy this combined candidate without separate authorization.
