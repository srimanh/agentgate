# Approval contract

Shared contract between the CLI hook (CLI-ASK #31), the approvals API (API-3 #23), and the Slack app (SLK-1 #32, SLK-2 #33). Build against this so all three can be developed in parallel. Changes need agreement from all owners.

## Flow

```
hook (ask) --POST /api/approvals--> API --insert approvals(pending)--> Supabase
                                     \--chat.postMessage(buttons)--> Slack
Slack button --POST /api/slack/actions--> verify signature --update approvals--> Supabase
hook --GET /api/approvals/:id (poll 1s)--> approved -> allow | denied/expired -> deny
```

## 1. Create approval

`POST /api/approvals`
Header: `x-agentgate-key: <AGENTGATE_PROJECT_KEY>`

Request:
```json
{
  "project": "acme",
  "sessionId": "abc123",
  "user": "ravi",
  "tool": "sql",
  "input": "ALTER TABLE users ADD COLUMN x int",
  "target": "prod-db",
  "decision": "ask",
  "rule": "prod.approval",
  "reason": "Write to production target \"prod-db\"",
  "risk": "medium"
}
```

`project` in the body is ignored; the server sets it from `AGENTGATE_PROJECT` (same rule as `POST /api/events`).

Behaviour: insert into `events` (decision `ask`), insert into `approvals` (status `pending`, `event_id`), post the Slack message (SLK-1).

Response `201`:
```json
{ "id": "<approval uuid>", "eventId": "<event uuid>", "status": "pending", "expiresAt": "<ISO time>" }
```

Errors: `400` invalid body, `401` bad or missing key, `502` Slack post failed (approval still created; hook keeps polling).

## 2. Poll approval

`GET /api/approvals/:id` (same header)

Response `200`:
```json
{ "id": "...", "status": "pending | approved | denied | expired", "decidedBy": "priya | null", "decidedAt": "<ISO> | null" }
```

If `pending` and older than `approval.timeout_seconds` (default 120), the API marks it `expired` and returns `expired`.

## 3. Slack message (SLK-1)

Block Kit message to `SLACK_CHANNEL_ID`:
- Header: `AgentGate approval needed`
- Fields: user, tool, target, risk, rule
- Command in a code block (truncate to 500 chars)
- Buttons:
  - Approve: `action_id: "approve"`, `value: "<approval id>"`, style `primary`
  - Deny: `action_id: "deny"`, `value: "<approval id>"`, style `danger`

## 4. Button click (SLK-2)

`POST /api/slack/actions` (from Slack, form-encoded `payload`)
1. Verify `X-Slack-Signature` with `SLACK_SIGNING_SECRET` (v0 HMAC SHA-256); reject if timestamp older than 5 minutes. `401` on failure.
2. Read `actions[0].action_id` and `value` (approval id), and `user.name` or `user.id`.
3. Update only if still `pending`: `status = approved|denied`, `decided_by`, `decided_at = now()`.
4. Respond `200` within 3 seconds. Optionally update the message (SLK-4).

## 5. Hook behaviour (CLI-ASK)

- On `ask` and `AGENTGATE_API_URL` set: `POST`, then poll `GET` every 1 s until not `pending`.
- Transient `GET` poll failures (request timeouts, genuine network errors, HTTP `408`/`429`/`500`/`502`/`503`/`504`) keep retrying with bounded backoff (honoring valid `Retry-After` on `429`) until the original approval deadline, never returning premature local `ask`; backoff resets on any valid `200` `pending` response.
- `approved` -> allow; `denied` or `expired` (including deadline expiration after transient `GET` failures or late approvals) -> deny with reason.
- Initial `POST` unreachable/failure falls back to Claude Code's local `ask` (never retried, never allow); non-transient post-`POST` `GET` failures (auth, redirects, malformed payloads) log stderr diagnostics without retrying.

## Mocking

Until API-3 merges, Slack and CLI work can use a fake approval id (`00000000-0000-0000-0000-000000000000`) and a local stub returning the shapes above.
