# Day 1 report (1 Dec 2026)

**Milestone:** Day 1 – Core rules in Claude Code. **Status: closed.**
**Exit check:** `DROP TABLE users` sent through the Claude Code `PreToolUse` hook returns `deny` on `main`. Passed.

## Delivered

| Issue | Title | PR | Owner |
|---|---|---|---|
| #1 | SETUP-1 Repository and branch protection | n/a | Sriman |
| #6 | SETUP-4 Vercel deployment | #57 | Deva |
| #7 | ENG-1 DROP COLUMN / DROP INDEX | #50 | Sriman |
| #8 | ENG-2 Tautological WHERE (fail-closed) | #50 | Sriman |
| #9 | ENG-3 Wrapped shell commands | #48 | Sriman |
| #13 | ENG-6 Policy errors with line numbers | #49 | Sriman |

Production: https://agentgate-killswitch.vercel.app

## Metrics

| Metric | Start of day | End of day |
|---|---|---|
| Tests | 42 | 201 |
| Line coverage (engine) | 97% | 97.7% |
| Security bypasses found in review and fixed before merge | n/a | 6 |
| Pull requests merged | 0 | 4 |

## Process

- Every engine PR: builder agent (red-green TDD), then two independent reviews (quality and adversarial security), fixes, then owner merge.
- Bypasses caught in review included `sudo -u root bash -c "rm -rf /"`, `bash <(curl x)`, newline-separated commands inside `bash -c`, `DELETE ... WHERE NOT (1=0)`, `WHERE id=id`, and comment-split `ALTER TABLE ... DROP/**/COLUMN`.

## Carried over to Day 2

| Issue | Owner | State |
|---|---|---|
| #2 SETUP-2 Supabase | Abhinivesh | PR #58 approved; waiting on secret-key rotation and region confirmation |
| #25, #26, #27 CLI-1..3 | Abhinivesh | Planned for Day 2 morning |
| #42 DEMO-1 Seed demo DB | Abhinivesh | Planned for Day 2 morning |
| #4 SETUP-3 Slack app | Deva | Unblocked by Vercel URL |

## Follow-ups created

| Issue | Topic |
|---|---|
| #52 | ENG-11 Shell: long flags, grouping, `find -delete`, `+main` |
| #53 | ENG-12 SQL: CTE writes, `DELETE USING`, other DROP types, unparsed SQL asks |
| #54 | ENG-13 Policy: unknown keys, `max_repeats` bound |
| #55 | SEC-1 Restrict RLS reads and table grants |
| #56 | SEC-2 Upgrade Next.js (postcss advisories) |

## Lessons

1. Independent adversarial review found real bypasses in every engine PR. Keep two reviews per security change.
2. Fail closed: unknown SQL shapes and wrappers must ask or block, never allow.
3. Secret keys are shared by direct message only, never in group chat, issues or PRs. Rotate on any exposure.
4. Merge in dependency order and update branches between merges; branch protection requires up-to-date branches.
5. Issues close through `Closes #N` on merge, not manually.
