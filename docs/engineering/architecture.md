# Architecture

```
Claude Code ──PreToolUse hook──► agentgate CLI ──► engine.decide(action, policy)
                                      │                   │
                                      │            allow / ask / block
                                      ▼
                          POST /api/events ──► Supabase (events) ──realtime──► Dashboard
                          POST /api/approvals ──► Slack buttons ──► /api/slack/actions
```

| Module | File | Pure? |
|---|---|---|
| Contract | `src/types.ts` | yes |
| Policy load + validation | `src/policy.ts` | IO at edge |
| SQL rules | `src/engine/sql.ts` | yes |
| Shell rules | `src/engine/shell.ts` | yes |
| Secrets rules | `src/engine/secrets.ts` | yes |
| Loop breaker | `src/engine/budget.ts` | state injected |
| Orchestration | `src/engine/index.ts` | yes |
| Claude Code adapter | `src/cli/hook.ts` | `evaluateHook` pure, `runHook` IO |

### Dashboard API (`apps/dashboard`)

| Route | File | Notes |
|---|---|---|
| `POST /api/events` | `app/api/events/route.ts` | Auth: `x-agentgate-key` vs `AGENTGATE_PROJECT_KEY` (constant-time). Body ≤ 16KB, validated by pure `lib/events.ts#parseEvent` (unknown keys dropped, `input` truncated to 4000 chars). Inserts into `events` with project `AGENTGATE_PROJECT` (default `default`). 201 `{id}` / 400 / 401 / 413 / 500 / 503. |

Dashboard tests: `npm test -w dashboard` (Vitest, `serverDb` mocked).

**Principles:** pure engine, IO at the edges; decision order block → ask → allow; fail safe.
See `docs/engineering/adr/` for decisions.
