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

**Principles:** pure engine, IO at the edges; decision order block → ask → allow; fail safe.
See `docs/engineering/adr/` for decisions.
