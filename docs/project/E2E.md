# Issue #88 (`E2E-1`): Live End-to-End Approval Verification

Verification ledger and reproduction guide for the production AgentGate human-in-the-loop approval workflow:

`simulated prod SQL write -> agentgate hook (ask) -> POST /api/approvals -> Slack #agentgate1 message -> human Approve / Deny / 120s expiry -> GET /api/approvals/:id -> agentgate hook decision -> Supabase & dashboard`

## Objective

Verify end-to-end against production (`https://agentgate-killswitch.vercel.app`) that a risky production database tool call:

1. Evaluates locally to `ask` (`prod.approval`) without executing real SQL.
2. Creates one remote `events` row and one `approvals` row and dispatches a Slack Block Kit approval card to `#agentgate1`.
3. Resolves cleanly from human Slack **Approve** (`allow`), human Slack **Deny** (`deny`), and 120-second inactivity expiration (`expired`), with zero duplicate rows.
4. Persists the event, decision, and reviewer (`decided_by`) cleanly for inspection in the dashboard.

## Production Environment & Approval Architecture

- **Production API & Dashboard**: `https://agentgate-killswitch.vercel.app`
- **Production Backend Supabase Project**: `twvyvceqphsyrlndpvwv`
- **Slack Channel / App**: `#agentgate1` (`@AgentGate`)
- **CLI Hook Client**: `packages/agentgate/dist/cli/index.js hook` (`packages/agentgate/src/cli/approval.ts`), polling `GET /api/approvals/:id` every `1000 ms` with a `120 s` policy deadline and `5000 ms` per-request timeout (`APPROVAL_REQUEST_TIMEOUT_MS`).
- **API Endpoints**:
  - `POST /api/approvals` (project key authenticated via `x-agentgate-key`): validates payload, inserts one event + one pending approval, and sends the Slack Block Kit card (`sendApproval()`). Never retried automatically by the CLI.
  - `POST /api/slack/actions`: verifies Slack v0 HMAC-SHA256 signatures (`X-Slack-Signature` + 5-minute replay window) and runs an atomic conditional update on `status = 'pending'`.
  - `GET /api/approvals/:id`: returns approval status (`pending`, `approved`, `denied`, `expired`) and lazily transitions overdue pending rows to `expired` with `decidedBy: null`, `decidedAt: null`.

### Safety Guarantees

- **The test uses simulated `PreToolUse` JSON without a Claude Code account. No actual SQL mutation was executed.**
- `scripts/e2e-approval.sh` runs `agentgate hook` locally in stdin/stdout mode against `mcp__prod-db__query` (`DELETE FROM users WHERE id = 999999999`), verifies `evaluateHook()` returns `ask` before network calls, validates exact JSON output (`allow` / `deny`) and rule prefix, and never prints or stores `AGENTGATE_PROJECT_KEY` or Supabase secrets.

## Reproduction Instructions

```bash
npm run build -w agentgate

# Approve scenario (click Approve in #agentgate1 within 120s)
AGENTGATE_PROJECT_KEY=<redacted> bash scripts/e2e-approval.sh --scenario approve

# Deny scenario (click Deny in #agentgate1 within 120s)
AGENTGATE_PROJECT_KEY=<redacted> bash scripts/e2e-approval.sh --scenario deny

# Timeout scenario (wait full 120s without clicking Approve or Deny)
AGENTGATE_PROJECT_KEY=<redacted> bash scripts/e2e-approval.sh --scenario timeout
```

`--scenario` defaults to `approve` for backward compatibility. Note that `apps/dashboard/.env.local` contains `AGENTGATE_PROJECT_KEY` locally for operator convenience and must never be committed.

## Recorded Live Execution Ledger

All checks below ran against `https://agentgate-killswitch.vercel.app` and were cross-checked via read-only Supabase anon (`RLS`) queries. Zero duplicate events or approvals were created in any run.

### 1. Live Approve Scenario — PASSED

- **Execution window**: `2026-12-03T05:33:43Z` → `2026-12-03T05:35:19Z` (`11:03:43–11:05:19 IST`)
- **Session ID**: `e2e-approval-20261203T053343Z-ffc23c`
- **Event ID**: `30f8d361-a830-4f04-96c6-b38e92285054` (`created_at: 2026-12-03T05:33:46.08981+00:00`, `decision: "ask"`, `rule: "prod.approval"`, `risk: "medium"`)
- **Approval ID**: `94cf9756-d95f-450c-8451-75c7638677b0` (`created_at: 2026-12-03T05:33:46.799038+00:00`)
- **Human action**: `abhinivesh.s.s76` clicked **Approve** in Slack `#agentgate1` (`decided_at: 2026-12-03T05:35:18.376+00:00`, DB `status: "approved"`)
- **Database duplicate check**: `eventCount = 1`, `approvalCount = 1`
- **CLI exit code**: `0`
- **Actual final CLI JSON**:

```json
{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"allow","permissionDecisionReason":"AgentGate [approval.approved]: Approved by abhinivesh.s.s76"}}
```

### 2. Earlier Live Deny Attempts (Preserved Honestly)

- **Attempt A — Accidental Approve click (`e2e-deny-20261203T063228Z-822e74`)**:
  - Event ID `136466bb-fed8-4544-826d-06a035f4fca8` (`2026-12-03T06:32:32.213359+00:00`), Approval ID `04c31129-e4db-4495-87d1-f119ed084c69`.
  - Human test execution mistake: operator accidentally clicked **Approve** instead of **Deny** on the Slack card (`status: "approved"`, `decided_by: "abhinivesh.s.s76"`, `decided_at: 2026-12-03T06:33:41.56+00:00`, `elapsed_s=72.84`).
  - CLI returned `permissionDecision: "allow"`, so `--scenario deny` failed as designed (script exit code `2`). `eventCount = 1`, `approvalCount = 1`.
- **Attempt B — Transient CLI poll timeout & teammate click (`e2e-deny-20261203T063705Z-18a946`)**:
  - Event ID `69d456df-3a49-4aeb-94dd-d87c28b8edc4` (`2026-12-03T06:37:08.33233+00:00`), Approval ID `948a37b9-e24f-45cb-ba55-ac41859a1474`.
  - A `GET /api/approvals/:id` poll exceeded the `5000 ms` request timeout at `elapsed_s=13.46` (`2026-12-03T06:37:20Z`), falling back locally to `permissionDecision: "ask"` (script exit code `2`). Separately, teammate `srimandgl2004` clicked **Approve** on the shared channel card at `2026-12-03T06:37:33.125+00:00`. `eventCount = 1`, `approvalCount = 1`.

### 3. Live Deny Scenario — PASSED

- **Execution window**: `2026-12-03T06:40:52Z` → `2026-12-03T06:41:02Z` (`12:10:52–12:11:02 IST`, `elapsed_ms=8907`, `elapsed_s=8.91`)
- **Session ID**: `e2e-deny-20261203T064052Z-e66e1c`
- **Event ID**: `4f0613d2-f072-463d-8d2b-3e0b7272b0eb` (`created_at: 2026-12-03T06:40:54.491241+00:00`, `decision: "ask"`, `rule: "prod.approval"`, `risk: "medium"`)
- **Approval ID**: `7c0d2813-2ab0-4fd6-a760-12fa5eefc23c` (`created_at: 2026-12-03T06:40:55.153363+00:00`)
- **Human action**: `abhinivesh.s.s76` clicked the red **Deny** button in Slack `#agentgate1` (`decided_at: 2026-12-03T06:41:00.617+00:00`, DB `status: "denied"`)
- **Database duplicate check**: `eventCount = 1`, `approvalCount = 1`
- **CLI exit code**: `0`
- **Actual final CLI JSON**:

```json
{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"deny","permissionDecisionReason":"AgentGate [approval.denied]: Denied by abhinivesh.s.s76"}}
```

### 4. Live 120-Second Timeout Scenario — PARTIAL (Server Expiration PASSED, Live CLI Poll Timed Out Early at `95.65 s`)

- **Execution window**: `2026-12-03T06:46:06Z` → `2026-12-03T06:47:42Z` (`12:16:06–12:17:42 IST`, `elapsed_ms=95650`, `elapsed_s=95.65`)
- **Session ID**: `e2e-timeout-20261203T064606Z-10d6f7`
- **Event ID**: `f885159e-a13a-4e41-8e7e-11a722a64dd2` (`created_at: 2026-12-03T06:46:08.707664+00:00`, `decision: "ask"`, `rule: "prod.approval"`)
- **Approval ID**: `b8e240ce-3b1a-4050-82f2-e2d59a69df2d` (`created_at: 2026-12-03T06:46:09.398892+00:00`)
- **Human action**: None (no Slack button clicked)
- **Database duplicate check**: `eventCount = 1`, `approvalCount = 1`
- **Live CLI behavior**: Polling succeeded for `~95 s` until a single `GET /api/approvals/:id` poll exceeded the `5000 ms` per-request timeout (`APPROVAL_REQUEST_TIMEOUT_MS` in `packages/agentgate/src/cli/approval.ts`). The CLI exited early with hook exit code `0`, `stderr: [agentgate] approval polling failed (request timeout); asking locally`, and `permissionDecision: "ask"` (script failed validation with exit code `2`):

```json
{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"ask","permissionDecisionReason":"AgentGate [prod.approval]: Write to production target \"prod-db\""}}
```

- **Server-side expiration contract verification (PASSED)**: At `2026-12-03T06:51Z` (after the 120-second deadline passed), one authenticated `GET /api/approvals/b8e240ce-3b1a-4050-82f2-e2d59a69df2d` returned HTTP `200`:

```json
{"id":"b8e240ce-3b1a-4050-82f2-e2d59a69df2d","status":"expired","decidedBy":null,"decidedAt":null}
```

  Read-only Supabase anon confirmation afterward verified the persisted row transitioned to `status: "expired"`, `decided_by: null`, `decided_at: null`.
- **Offline loopback verification**: Under isolated local loopback mock (`2 s` timeout, zero `5000 ms` network spikes), `scripts/e2e-approval.sh --scenario timeout` exited `0` with `permissionDecision: "deny"` and `AgentGate [approval.expired]`.

## Resolved & Remaining Blockers

### 1. Slack Integration Stub (`defaultNotifyApproval` → `sendApproval`) — RESOLVED (`PR #107`)

- During initial `#88` preflight, `defaultNotifyApproval()` in `apps/dashboard/lib/approvals.ts` still threw an unimplemented `SLK-1` stub error (`HTTP 502` when Slack env vars were set).
- Fixed and merged to `main` via `PR #107` (`ee57beb`, `fix(api): wire Slack approval notification (SLK-1)`), unblocking live `#agentgate1` notifications.

### 2. Production Dashboard Supabase Environment Mismatch — PARTIALLY UPDATED, STILL BLOCKED

- **Initial blocker**: Production API wrote events to Supabase project `twvyvceqphsyrlndpvwv`, while the dashboard previously referenced `exurkojjyjosazzsklyd`, returning `404 · Event not found`.
- **Current blocker (`2026-12-03T06:51:05Z`)**: After Vercel env updates, inspection of `/_next/static/chunks/785-6dc4757a9b695f8a.js` showed `NEXT_PUBLIC_SUPABASE_ANON_KEY` now holds the `twvyvceqphsyrlndpvwv` publishable key, **but `NEXT_PUBLIC_SUPABASE_URL` was also set to that publishable key value instead of `https://twvyvceqphsyrlndpvwv.supabase.co`**.
  - `https://agentgate-killswitch.vercel.app/dashboard` remains stuck at `CONNECTING` (`Total actions 0`, `Showing 0 of 0`).
  - `https://agentgate-killswitch.vercel.app/dashboard/events/30f8d361-a830-4f04-96c6-b38e92285054` returns **HTTP `500`** (`Application error: a server-side exception has occurred`) because SSR `eventExists()` throws `Invalid supabaseUrl`.
  - Direct read-only REST queries against `https://twvyvceqphsyrlndpvwv.supabase.co` using that publishable key return HTTP `200` with Event `30f8d361-a830-4f04-96c6-b38e92285054` and Approval `94cf9756-d95f-450c-8451-75c7638677b0` (`approved` by `abhinivesh.s.s76`).
  - Diagnostic posted on Issue `#88` (`issuecomment-7369944101`).

## Screenshots

_Pending capture once Vercel Production `NEXT_PUBLIC_SUPABASE_URL` is corrected and operator Slack captures are added under `docs/product/screenshots/`:_

- Live dashboard event feed (`/dashboard`) showing production runs
- Live dashboard event detail (`/dashboard/events/30f8d361-a830-4f04-96c6-b38e92285054`) showing `approved` by `abhinivesh.s.s76`
- Redacted Slack `#agentgate1` approval card (Approve / Deny buttons)
- Recorded terminal / log outputs for Approve, Deny, and Timeout runs

## Known Limitations

- Uses simulated `PreToolUse` JSON piped via `bash scripts/e2e-approval.sh` rather than an interactive Claude Code account; no real SQL query is ever executed.
- Slack card visual status does not update after Approve/Deny clicks (`#35`, tracked separately by Deva).
- Per-poll `5000 ms` timeout (`APPROVAL_REQUEST_TIMEOUT_MS`) in `packages/agentgate/src/cli/approval.ts` aborts the polling loop cleanly (`asking locally`) if any single `GET /api/approvals/:id` round-trip exceeds `5 s` during a long wait (observed at `95.65 s` in the live 120s timeout test and `13.46 s` in an earlier deny run).
- Unreachable or aborted remote polling falls back locally to `ask` in v1 rather than fail-closed deny (`#74`).
