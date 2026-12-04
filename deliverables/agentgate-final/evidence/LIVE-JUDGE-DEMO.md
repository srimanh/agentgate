# Live judge demo — 4 December 2026

Production URL: https://agentgate-kku3.vercel.app

## What was actually exercised

Source runtime: `d460932dc337c843860b1f308849548be71210f6` (released main including #123), compiled using Node 22 and existing workspace dependencies.

Real `runHook()` policy evaluation produced two allowed checks (schema SELECT and `git status --short`) and four blocked checks (DROP TABLE, unfiltered DELETE, unfiltered UPDATE and `rm -rf`). The supplied tool commands were inspected as payloads only. No shell executor, database SQL executor, or destructive action was invoked.

The hook's injected reporting callback submitted the actual action and engine decision to authenticated production `POST /api/events`, checking successful HTTP delivery. This callback used normal network timing rather than the default best-effort 400ms telemetry timeout; this is not evidence that default telemetry always arrives.

Real CLI subprocesses then used the standard remote approval flow for a filtered UPDATE targeting the configured `prod-db` MCP label. Signed dashboard decision requests returned approved and denied; the polling CLI returned `allow` and `deny`, respectively. No MCP server or underlying production database identity was attested or contacted. This is integration validation, not a real Claude Code host run.

Dashboard actions were automated through the real signed route under owner authorization. They are not represented as independent human decisions. Slack is unconfigured; no Slack delivery is claimed.

## Retained evidence in production

All activity is labeled `judge-live-demo (safe inspection only)` with timestamped `judge-live-*` session IDs. These are intentional demonstration inputs, not customer activity or fabricated database rows.

- Approved request: `8d708ee5-4f2e-49aa-9d34-0385d6d80549`.
- Denied request: `28f4ff3e-ea1f-43ca-aa6a-7fa2c69342eb`.
- Pending interactive request: `89d117af-f6a5-486e-a749-63c37af395b1`.
- First interrupted observation attempt: `c461ed50-acf7-4ee3-bba9-4af8acb7cc21`, subsequently denied through the signed route. The first script looked for `events`/`approvals` response fields instead of the API's `rows` field; this client observation error was fixed before completing the successful runs.

At verification, counts were 2 allow, 4 ask and 4 block. ASK is the initial policy verdict, not the final approval outcome. Pending requests expire after the configured 900 seconds; they are not an enduring live CLI execution waiting behind the page. The intentionally pending inspection subprocess was stopped after confirmed creation, and any subsequent dashboard click records the review outcome without running SQL.

No direct service-role fixture insertion was used for these demo records. They remain for judge inspection; ordinary retention/cleanup can remove them after the event.

## Deployment and privacy

Production was redeployed from the same main SHA after securely rotating its project API key. Existing connected clients must update their project key; dashboard password and canonical URL were unchanged. No secret values are in this record.

Verified signed login, setup status, dashboard and count reads returned HTTP 200. Private reads remain authenticated and no-store. Earlier privacy verification remains separately documented; this demonstration is not exhaustive security proof.
