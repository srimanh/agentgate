# Task tracker

Generated from `scripts/issues.json` by `node scripts/generate-tasks.mjs`. Do not edit by hand.
Requirements: [PRD](../product/PRD.md). Board: [GitHub issues](https://github.com/srimanh/agentgate/issues).

## How to work through your list

1. Work top to bottom. Rows are ordered by day, then priority.
2. Do not start an issue until everything in "Depends on" is merged.
3. Finish all P0 issues before starting any P1.
4. Branch: `feat/<story-id>-short-name`, for example `feat/eng-2-tautological-where`.
5. Open a pull request with `Closes #<issue>`. Keep it to one issue.

## Summary

| Owner | Total | P0 | P1 | P2 |
|---|---|---|---|---|
| Sriman (@srimanh) | 19 | 11 | 5 | 3 |
| Abhinivesh (@ABHISA888) | 10 | 7 | 2 | 1 |
| Deva Harsheni (@Harsheni10160) | 9 | 7 | 2 | 0 |
| **Total** | **38** | 25 | 9 | 4 |

## Sriman (@srimanh)

Rules engine, events API, realtime, dashboard UI. Reviews all pull requests.

| # | Issue | Story | Title | Priority | Size | Day | Depends on |
|---|---|---|---|---|---|---|---|
| 1 | [#1](https://github.com/srimanh/agentgate/issues/1) | `SETUP-1` | Create repo, enable branch protection and CODEOWNERS | P0 | S | 1 | - |
| 2 | [#7](https://github.com/srimanh/agentgate/issues/7) | `ENG-1` | Harden DROP / TRUNCATE detection | P0 | S | 1 | - |
| 3 | [#8](https://github.com/srimanh/agentgate/issues/8) | `ENG-2` | Treat tautological WHERE clauses as no WHERE | P0 | M | 1 | - |
| 4 | [#9](https://github.com/srimanh/agentgate/issues/9) | `ENG-3` | Catch commands wrapped in bash -c / sh -c / eval | P0 | M | 1 | - |
| 5 | [#13](https://github.com/srimanh/agentgate/issues/13) | `ENG-6` | Friendly policy errors with line numbers | P0 | S | 1 | - |
| 6 | [#10](https://github.com/srimanh/agentgate/issues/10) | `ENG-4` | Extend secret exfiltration checks | P0 | M | 2 | - |
| 7 | [#12](https://github.com/srimanh/agentgate/issues/12) | `ENG-5` | Resolve production targets from MCP config | P0 | M | 2 | - |
| 8 | [#20](https://github.com/srimanh/agentgate/issues/20) | `API-1` | POST /api/events: validate and store decisions | P0 | M | 2 | SETUP-2 |
| 9 | [#21](https://github.com/srimanh/agentgate/issues/21) | `API-2` | Realtime events for the dashboard | P0 | S | 2 | API-1 |
| 10 | [#36](https://github.com/srimanh/agentgate/issues/36) | `DSH-1` | Live activity feed | P0 | M | 2 | API-2 |
| 11 | [#37](https://github.com/srimanh/agentgate/issues/37) | `DSH-2` | Event detail view | P0 | M | 2 | DSH-1 |
| 12 | [#15](https://github.com/srimanh/agentgate/issues/15) | `ENG-7` | Persist loop counter across hook processes | P1 | M | 3 | - |
| 13 | [#16](https://github.com/srimanh/agentgate/issues/16) | `ENG-8` | Flag prompt injection in untrusted content | P1 | L | 3 | - |
| 14 | [#18](https://github.com/srimanh/agentgate/issues/18) | `ENG-9` | AI explanation for blocked actions | P1 | M | 3 | API-1 |
| 15 | [#38](https://github.com/srimanh/agentgate/issues/38) | `DSH-3` | Summary stats | P1 | S | 3 | DSH-1 |
| 16 | [#39](https://github.com/srimanh/agentgate/issues/39) | `DSH-4` | Pending approvals panel | P1 | M | 3 | API-3 |
| 17 | [#19](https://github.com/srimanh/agentgate/issues/19) | `ENG-10` | Map rules to OWASP LLM Top 10 | P2 | S | 3 | - |
| 18 | [#40](https://github.com/srimanh/agentgate/issues/40) | `DSH-5` | Rules viewer | P2 | S | 3 | - |
| 19 | [#41](https://github.com/srimanh/agentgate/issues/41) | `DSH-6` | Export audit log as CSV | P2 | S | 3 | API-1 |

## Abhinivesh (@ABHISA888)

CLI, Claude Code hook, MCP proxy, approvals API, Supabase, demo database.

| # | Issue | Story | Title | Priority | Size | Day | Depends on |
|---|---|---|---|---|---|---|---|
| 1 | [#2](https://github.com/srimanh/agentgate/issues/2) | `SETUP-2` | Provision Supabase project and apply schema | P0 | S | 1 | - |
| 2 | [#25](https://github.com/srimanh/agentgate/issues/25) | `CLI-1` | Verify init end to end with real Claude Code | P0 | M | 1 | - |
| 3 | [#26](https://github.com/srimanh/agentgate/issues/26) | `CLI-2` | Review default rules template | P0 | S | 1 | - |
| 4 | [#27](https://github.com/srimanh/agentgate/issues/27) | `CLI-3` | Hook latency budget and resilience | P0 | S | 1 | - |
| 5 | [#42](https://github.com/srimanh/agentgate/issues/42) | `DEMO-1` | Seed demo production database | P0 | S | 1 | SETUP-2 |
| 6 | [#23](https://github.com/srimanh/agentgate/issues/23) | `API-3` | Approvals API: create and poll | P0 | M | 2 | SETUP-2 |
| 7 | [#31](https://github.com/srimanh/agentgate/issues/31) | `CLI-ASK` | Hook waits for human approval on ask | P0 | M | 2 | API-3 |
| 8 | [#28](https://github.com/srimanh/agentgate/issues/28) | `CLI-4` | MCP proxy: agentgate proxy -- <server> | P1 | L | 3 | - |
| 9 | [#29](https://github.com/srimanh/agentgate/issues/29) | `CLI-5` | Improve agentgate test output | P1 | S | 3 | - |
| 10 | [#30](https://github.com/srimanh/agentgate/issues/30) | `CLI-6` | agentgate status | P2 | S | 3 | - |

## Deva Harsheni (@Harsheni10160)

Slack app, Vercel, demo scripts, slides and recorded backup.

| # | Issue | Story | Title | Priority | Size | Day | Depends on |
|---|---|---|---|---|---|---|---|
| 1 | [#4](https://github.com/srimanh/agentgate/issues/4) | `SETUP-3` | Create Slack app with bot token and interactivity | P0 | S | 1 | SETUP-4 |
| 2 | [#6](https://github.com/srimanh/agentgate/issues/6) | `SETUP-4` | Connect Vercel for dashboard preview and production deploys | P0 | S | 1 | SETUP-1 |
| 3 | [#32](https://github.com/srimanh/agentgate/issues/32) | `SLK-1` | Approval message with Approve / Deny buttons | P0 | M | 2 | SETUP-3, API-3 |
| 4 | [#33](https://github.com/srimanh/agentgate/issues/33) | `SLK-2` | Handle button clicks securely | P0 | M | 2 | SLK-1 |
| 5 | [#43](https://github.com/srimanh/agentgate/issues/43) | `DEMO-2` | Script the Replit incident replay | P0 | M | 3 | DSH-1, CLI-1 |
| 6 | [#44](https://github.com/srimanh/agentgate/issues/44) | `DEMO-3` | Prompt injection demo | P0 | M | 3 | ENG-4 |
| 7 | [#45](https://github.com/srimanh/agentgate/issues/45) | `DEMO-5` | Slides and backup video | P0 | M | 3 | DEMO-2 |
| 8 | [#34](https://github.com/srimanh/agentgate/issues/34) | `SLK-3` | Alert on blocked actions | P1 | S | 3 | SLK-1 |
| 9 | [#35](https://github.com/srimanh/agentgate/issues/35) | `SLK-4` | Update message after a decision | P1 | S | 3 | SLK-2 |

## By day

### Day 1, 1 Dec

| Issue | Story | Title | Owner | Priority |
|---|---|---|---|---|
| [#1](https://github.com/srimanh/agentgate/issues/1) | `SETUP-1` | Create repo, enable branch protection and CODEOWNERS | Sriman | P0 |
| [#2](https://github.com/srimanh/agentgate/issues/2) | `SETUP-2` | Provision Supabase project and apply schema | Abhinivesh | P0 |
| [#4](https://github.com/srimanh/agentgate/issues/4) | `SETUP-3` | Create Slack app with bot token and interactivity | Deva Harsheni | P0 |
| [#6](https://github.com/srimanh/agentgate/issues/6) | `SETUP-4` | Connect Vercel for dashboard preview and production deploys | Deva Harsheni | P0 |
| [#7](https://github.com/srimanh/agentgate/issues/7) | `ENG-1` | Harden DROP / TRUNCATE detection | Sriman | P0 |
| [#8](https://github.com/srimanh/agentgate/issues/8) | `ENG-2` | Treat tautological WHERE clauses as no WHERE | Sriman | P0 |
| [#9](https://github.com/srimanh/agentgate/issues/9) | `ENG-3` | Catch commands wrapped in bash -c / sh -c / eval | Sriman | P0 |
| [#13](https://github.com/srimanh/agentgate/issues/13) | `ENG-6` | Friendly policy errors with line numbers | Sriman | P0 |
| [#25](https://github.com/srimanh/agentgate/issues/25) | `CLI-1` | Verify init end to end with real Claude Code | Abhinivesh | P0 |
| [#26](https://github.com/srimanh/agentgate/issues/26) | `CLI-2` | Review default rules template | Abhinivesh | P0 |
| [#27](https://github.com/srimanh/agentgate/issues/27) | `CLI-3` | Hook latency budget and resilience | Abhinivesh | P0 |
| [#42](https://github.com/srimanh/agentgate/issues/42) | `DEMO-1` | Seed demo production database | Abhinivesh | P0 |

### Day 2, 2 Dec

| Issue | Story | Title | Owner | Priority |
|---|---|---|---|---|
| [#10](https://github.com/srimanh/agentgate/issues/10) | `ENG-4` | Extend secret exfiltration checks | Sriman | P0 |
| [#12](https://github.com/srimanh/agentgate/issues/12) | `ENG-5` | Resolve production targets from MCP config | Sriman | P0 |
| [#20](https://github.com/srimanh/agentgate/issues/20) | `API-1` | POST /api/events: validate and store decisions | Sriman | P0 |
| [#21](https://github.com/srimanh/agentgate/issues/21) | `API-2` | Realtime events for the dashboard | Sriman | P0 |
| [#23](https://github.com/srimanh/agentgate/issues/23) | `API-3` | Approvals API: create and poll | Abhinivesh | P0 |
| [#31](https://github.com/srimanh/agentgate/issues/31) | `CLI-ASK` | Hook waits for human approval on ask | Abhinivesh | P0 |
| [#32](https://github.com/srimanh/agentgate/issues/32) | `SLK-1` | Approval message with Approve / Deny buttons | Deva Harsheni | P0 |
| [#33](https://github.com/srimanh/agentgate/issues/33) | `SLK-2` | Handle button clicks securely | Deva Harsheni | P0 |
| [#36](https://github.com/srimanh/agentgate/issues/36) | `DSH-1` | Live activity feed | Sriman | P0 |
| [#37](https://github.com/srimanh/agentgate/issues/37) | `DSH-2` | Event detail view | Sriman | P0 |

### Day 3, 3 Dec

| Issue | Story | Title | Owner | Priority |
|---|---|---|---|---|
| [#43](https://github.com/srimanh/agentgate/issues/43) | `DEMO-2` | Script the Replit incident replay | Deva Harsheni | P0 |
| [#44](https://github.com/srimanh/agentgate/issues/44) | `DEMO-3` | Prompt injection demo | Deva Harsheni | P0 |
| [#45](https://github.com/srimanh/agentgate/issues/45) | `DEMO-5` | Slides and backup video | Deva Harsheni | P0 |
| [#15](https://github.com/srimanh/agentgate/issues/15) | `ENG-7` | Persist loop counter across hook processes | Sriman | P1 |
| [#16](https://github.com/srimanh/agentgate/issues/16) | `ENG-8` | Flag prompt injection in untrusted content | Sriman | P1 |
| [#18](https://github.com/srimanh/agentgate/issues/18) | `ENG-9` | AI explanation for blocked actions | Sriman | P1 |
| [#28](https://github.com/srimanh/agentgate/issues/28) | `CLI-4` | MCP proxy: agentgate proxy -- <server> | Abhinivesh | P1 |
| [#29](https://github.com/srimanh/agentgate/issues/29) | `CLI-5` | Improve agentgate test output | Abhinivesh | P1 |
| [#34](https://github.com/srimanh/agentgate/issues/34) | `SLK-3` | Alert on blocked actions | Deva Harsheni | P1 |
| [#35](https://github.com/srimanh/agentgate/issues/35) | `SLK-4` | Update message after a decision | Deva Harsheni | P1 |
| [#38](https://github.com/srimanh/agentgate/issues/38) | `DSH-3` | Summary stats | Sriman | P1 |
| [#39](https://github.com/srimanh/agentgate/issues/39) | `DSH-4` | Pending approvals panel | Sriman | P1 |
| [#19](https://github.com/srimanh/agentgate/issues/19) | `ENG-10` | Map rules to OWASP LLM Top 10 | Sriman | P2 |
| [#30](https://github.com/srimanh/agentgate/issues/30) | `CLI-6` | agentgate status | Abhinivesh | P2 |
| [#40](https://github.com/srimanh/agentgate/issues/40) | `DSH-5` | Rules viewer | Sriman | P2 |
| [#41](https://github.com/srimanh/agentgate/issues/41) | `DSH-6` | Export audit log as CSV | Sriman | P2 |

## Dependency order

```
SETUP-1 -> SETUP-4 -> SETUP-3 -> SLK-1 -> SLK-2 -> SLK-4
SETUP-2 -> API-1 -> API-2 -> DSH-1 -> DSH-2 -> DEMO-2
SETUP-2 -> API-3 -> CLI-ASK
SETUP-2 -> DEMO-1
ENG-4 -> DEMO-3
```

