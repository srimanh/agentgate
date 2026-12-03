# SolveX production change request

**State: requested, not approved.** Owner: Sriman. Parent: [#118](https://github.com/srimanh/agentgate/issues/118). This documentation PR records the scope for an organizer decision. It does not close the roadmap, grant clearance, or authorize its own merge. Keep the verified private demo on `0001c1091d761d2c8ed9c979ebe6067bb637f3aa`.

## Requested scope

Approve or decline **one conditional dashboard maintenance window**: [#119](https://github.com/srimanh/agentgate/pull/119) signed dashboard reads and table privacy, followed separately by [#120](https://github.com/srimanh/agentgate/pull/120) dashboard dependency upgrade. Production merge, generated deployment, migration, and read-only checks are in scope only if explicitly approved. Record the organizer, time window (IST), authorized production targets and actions, and any excluded step. Owner approval and organizer clearance are separate.

| Change | Head submitted for review                  | Existing evidence                                                                                                                                              |
| ------ | ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| #119   | `e302a50744769b1535bbb327dc26b0a86475bf8d` | Independent source review and current-head CI passed. Local PostgreSQL 14/18 and PostgREST checks passed; hosted Supabase verification is still open.          |
| #120   | `aa69f75d8085e6add473079d80eed77fa1fb55b9` | Current-head CI passed. Combined local build with #119 passed 1,863 tests and the production-dependency audit. Verify again against the actual post-#119 base. |

No clearance requested here for #88 production retest, runtime approval or policy rollouts, GitHub merge gates, public npm, NOAH changes, or teammate PRs. Those require separate decisions. A Vercel preview success is not evidence of hosted database privacy.

## Required before execution

1. Record explicit organizer approval in the approved event channel and link it here. If no decision, permission is narrower than requested, or the window expires, stop outside the authorized scope. Opening or reviewing this PR is not approval.
2. Confirm isolated Vercel/Supabase staging with synthetic data and no production credentials or Slack consumers. Verify signed-in dashboard reads and logout before migration, server-selected project scoping, and unauthenticated denial.
3. On isolated hosted staging, migrate and verify both client roles cannot read either private table through REST or receive insert/update/delete changes through Realtime. Verify server writes and signed reads still work. Capture results and exact commit; do not mislabel local checks as hosted.
4. Database owner checks production migration history, effective role grants and Realtime publication definitions and prepares recovery. If the migration version was already applied, prepare a forward migration rather than editing deployed history. Resolve inherited or broad publication access before running the migration. Keep demo data synthetic.
5. Verify independent review and green required checks on the exact head against current `main`. Changed heads require new verification. Confirm on-call owner and deployment order before touching production.

## Execution and stop conditions

1. Merge and deploy the compatible signed-read dashboard before applying the privacy migration. Verify signed reads. If deployment or signed reads fail, stop before the migration.
2. With database owner present and approval in window, apply the privacy migration. Verify production with approved read-only checks. If checks fail, stop the rollout and restrict access; use a compatible dashboard or forward fix. Do not restore anonymous reads or roll back to a dashboard that needs them. No synthetic production mutations are requested.
3. Rebase or update #120 without force push, re-review, and rerun required checks. Merge and verify separately only if still cleared. Record deployment references, checks, stop/rollback decisions, and the closure criteria satisfied. Moving to the next PR is not automatic.

If hosted access, review, or clearance does not arrive in time, use the unchanged private pilot for the showcase. Do not substitute that demo for production verification.
