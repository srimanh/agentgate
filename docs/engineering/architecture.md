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
| Rule packs (data + evaluator) | `src/packs/*.ts` | yes |
| Explain (pack/rule/safer alternative) | `src/engine/explain.ts` | yes |
| Orchestration | `src/engine/index.ts` | yes |
| Claude Code adapter | `src/cli/hook.ts` | `evaluateHook` pure, `runHook` IO |

### Dashboard API (`apps/dashboard`)

| Route | File | Notes |
|---|---|---|
| `POST /api/events` | `app/api/events/route.ts` | Auth: `x-agentgate-key` vs `AGENTGATE_PROJECT_KEY` (constant-time). Body ≤ 16KB, validated by pure `lib/events.ts#parseEvent` (unknown keys dropped, `input` truncated to 4000 chars). Inserts into `events` with project `AGENTGATE_PROJECT` (default `default`). 201 `{id}` / 400 / 401 / 413 / 500 / 503. |
| `POST /api/approvals` | `app/api/approvals/route.ts` | Auth & ≤ 16KB check matching `/api/events`. Requires `decision === "ask"`, ignores client `id`/`project`/`status`/`decidedBy`/`decidedAt`, inserts `events` (`ask`) then `approvals` (`pending`), computes `expiresAt` using `AGENTGATE_APPROVAL_TIMEOUT_SECONDS` (bounded int `1–86400`, default `120`), and calls Slack notifier seam (`SLK-1`). Returns `201` `{id, eventId, status, expiresAt}` or `502` with `{error, id, eventId, status, expiresAt}` if Slack notification fails (approval stays pollable). |
| `GET /api/approvals/:id` | `app/api/approvals/[id]/route.ts` | Constant-time `x-agentgate-key` auth, UUID check (`400`), project-scoped lookup via `events!inner(project)` (`404` if missing or cross-project), `Cache-Control: no-store`. If `pending` past timeout, performs conditional `UPDATE ... WHERE status='pending'` -> `expired` and re-reads on `0` rows so concurrent `SLK-2` decisions win. |
| `POST /api/auth/login` | `app/api/auth/login/route.ts` | Dashboard password gate (`DSH-7`). Constant-time comparison against `DASHBOARD_PASSWORD`; issues HTTP-only HMAC-SHA256 session cookie signed with `DASHBOARD_SESSION_SECRET` (8h expiry). Validates `next` to prevent open redirects. |
| `POST /api/auth/logout` | `app/api/auth/logout/route.ts` | Clears the dashboard session cookie with matching attributes. |

**Dashboard password gate (`DSH-7`):**
- `middleware.ts` protects `/dashboard` and `/dashboard/*` only, redirecting unauthenticated requests to `/login?next=...`. `/`, `/login`, `/events/*` (Slack deep-link redirect to `/dashboard/events/:id`), and all `/api/*` routes remain excluded so CLI (`x-agentgate-key`) and Slack (HMAC signature) authentication stay independent.
- Deployment requires both `DASHBOARD_PASSWORD` and `DASHBOARD_SESSION_SECRET` (a strong, independently generated secret; never reuse `DASHBOARD_PASSWORD` for signing).

**Approvals caveats & Issue #31 notes:**
- Two separate PostgREST inserts (`events` then `approvals`) are **not atomic**; on approval insert failure the audit `events` row is intentionally preserved and `500` returned.
- No unique/idempotency key exists in `schema.sql`, so duplicate `POST /api/approvals` requests create duplicate `events`/`approvals` rows.
- Because `approvals` has no `expires_at` column in `schema.sql`, changing `AGENTGATE_APPROVAL_TIMEOUT_SECONDS` alters the deadline for already-pending approvals.
- Single shared `AGENTGATE_PROJECT_KEY` provides deployment-level auth (not multi-tenant isolation inside one server), and RLS enables public `SELECT` for the showcase dashboard.
- `CLI-ASK` (Issue #31) must treat `/api/approvals` failures as approval-critical (fail safe to local `ask`, never swallow errors like best-effort `/api/events`).
- Slack button interactions acknowledge the stored decision (including already-decided or expired clicks), then refresh the card via `response_url` in a bounded Next.js `after()` task (`SLK-4`). Dashboard decisions do not immediately edit the original Slack card.

Dashboard tests: `npm test -w dashboard` (Vitest, `serverDb` mocked).

**Principles:** pure engine, IO at the edges; decision order block → ask → allow; fail safe.
See `docs/engineering/adr/` for decisions.
