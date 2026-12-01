# Day 2 plan (2 Dec 2026)

**Milestone:** Day 2 – Approvals and live dashboard
**Exit check:** an agent action is saved to Supabase and appears live on the dashboard; a production write pauses, a Slack button approves it, and the action runs.
**Board:** https://github.com/users/srimanh/projects/5

## Morning: finish carry-over

| Issue | Owner | Done when |
|---|---|---|
| #2 / PR #58 Supabase | Abhinivesh | Secret key rotated and shared by DM; region confirmed; Sriman adds env vars to Vercel and merges |
| #25 CLI-1 init in real Claude Code | Abhinivesh | Screenshot of a block inside Claude Code |
| #26 CLI-2 default rules commented | Abhinivesh | Every key commented; template test passes |
| #27 CLI-3 hook latency | Abhinivesh | Benchmark recorded; plan to reduce cold start (lazy-load SQL parser) |
| #42 DEMO-1 seed demo DB | Abhinivesh | 1,000 users + reset script |
| #4 SETUP-3 Slack app | Deva | Bot posts to `#agentgate`; interactivity URL set to `/api/slack/actions` |

## Day 2 issues

| Order | Issue | Owner | Depends on |
|---|---|---|---|
| 1 | #10 ENG-4 Secret exfiltration variants | Sriman | none |
| 2 | #12 ENG-5 Production targets from config | Sriman | none |
| 3 | #20 API-1 POST /api/events stores decisions | Sriman | #2 env vars in Vercel |
| 4 | #21 API-2 Realtime feed | Sriman | API-1 |
| 5 | #36 DSH-1 Live activity feed | Sriman | API-2 (build on mock data first) |
| 6 | #37 DSH-2 Event detail page | Sriman | DSH-1 |
| 7 | #23 API-3 Approvals API | Abhinivesh | #2 |
| 8 | #31 CLI-ASK Hook waits for approval | Abhinivesh | API-3 |
| 9 | #32 SLK-1 Approval message with buttons | Deva | #4, API-3 |
| 10 | #33 SLK-2 Verified button handling | Deva | SLK-1 |

## Integration point
Once API-1, API-3, CLI-ASK and SLK-1/2 merge, run the end-to-end check together:
1. Agent attempts a production write.
2. Hook creates an approval; Slack shows Approve/Deny.
3. Click Approve; the agent continues; dashboard shows the event and approver.

## Working agreements
- Draft PR early; one issue per PR; `npm run ci` before push.
- Secrets by DM only; Sriman adds them to Vercel.
- Only Sriman merges. Issues close via `Closes #N`.
- Security-sensitive PRs get two independent reviews.
