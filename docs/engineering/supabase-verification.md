# Supabase Infrastructure Verification Report

This report records the verified database, security, Realtime, and CI evidence for Issue `#2` (`SETUP-2`) on branch `feat/2-supabase-setup`. It documents current hackathon-demo behavior and **does not claim production readiness**.

## 1. Environment & Provisioning Status

- **Project**: `agentgate` (Free tier), reachable over HTTPS via `SUPABASE_URL`.
- **Region**: Intended `ap-south-1` (Mumbai); **actual cloud region verification is pending** dashboard metadata confirmation.
- **Local config**: `apps/dashboard/.env.local` verified git-ignored (`git check-ignore -v`), untracked, and populated locally with unquoted `SUPABASE_URL`, `SUPABASE_ANON_KEY` (`sb_publishable`), and `SUPABASE_SERVICE_ROLE_KEY` (`sb_secret`).

## 2. Schema & Catalog Verification

Verified via PostgreSQL catalog queries against [`supabase/schema.sql`](../../supabase/schema.sql):

- **Tables (`2`)**: `public.events` (`13` columns) and `public.approvals` (`6` columns) — `19` columns total matching expected names, types, nullability, and defaults (`gen_random_uuid()`, `now()`, `'pending'`).
- **Constraints (`7`)**: `events_pkey`, `approvals_pkey`, `approvals_event_id_fkey` (`ON DELETE CASCADE`), and `4` `CHECK` constraints (`tool`, `decision`, `risk`, `status`).
- **Indexes (`3`)**: `events_pkey`, `approvals_pkey`, and `events_project_created` on `(project, created_at desc)`.
- **Table grants (`42`)**: `information_schema.role_table_grants` showed `anon`, `authenticated`, and `service_role` each holding all `7` privileges (`SELECT`, `INSERT`, `UPDATE`, `DELETE`, `REFERENCES`, `TRIGGER`, `TRUNCATE`) on both tables.
- **Post-cleanup PostgreSQL catalog (`6` rows)**:
  - `rls`: `events` (`rowsecurity = true`), `approvals` (`rowsecurity = true`)
  - `policy`: `read events` and `read approvals` (`PERMISSIVE`, `SELECT`, `roles={public}`, `qual=true`, `with_check=NULL`; `0` mutation policies)
  - `realtime`: `public.events` and `public.approvals` in `supabase_realtime`

## 3. Security & Integrity Verification

All checks ran against isolated synthetic records (`0` real user records; `0` Slack/CLI consumers active; `0` user triggers and no `supabase_functions` schema observed in SQL Editor).

- **Role × operation matrix (`16/16` passed)**:
  - `anon` `SELECT` on `events` and `approvals`: `HTTP 200` (`1` row read).
  - `anon` `INSERT` on `events` and `approvals`: blocked (`HTTP 401`, PostgreSQL `42501`, `0` rows).
  - `anon` `UPDATE` and `DELETE` on `events` and `approvals`: `HTTP 200`, `0` affected rows; independent `service_role` reads confirmed target records remained unchanged (`decision = 'ask'`, `status = 'pending'`).
  - `service_role` `SELECT`, `INSERT`, `UPDATE`, and `DELETE` on both tables: `HTTP 200`/`201`, including **direct `service_role` `DELETE` on `approvals`** (`HTTP 200`, `1` row deleted, parent event intact) and **cascade `DELETE` via `events`** verified in Realtime testing.
- **Negative constraint tests (`6/6` passed via `service_role`, `0` invalid rows persisted)**:
  - `tool = 'bash'`, `decision = 'permit'`, `risk = 'critical'`, `approvals.status = 'cancelled'` → `23514` (`HTTP 400`)
  - Missing required `events.rule` → `23502` (`HTTP 400`)
  - Nonexistent `approvals.event_id` → `23503` (`HTTP 409`)
- **Safety stop & cleanup verification**: Pre-cleanup validation aborted with `0` deletes when a 1-character Event UUID mismatch occurred, then verified exact project/session/event/approval identities before scoped deletion. Final post-cleanup counts: **`events = 0`, `approvals = 0`**, with `HTTP 200` on both `anon` and `service_role` `HEAD` reads.

## 4. Realtime Verification

- Initial `10 s` subscription attempt timed out; raising the bounded timeout to `15 s` succeeded on all subsequent runs (latest post-cleanup connection: **`590 ms`**, `SUBSCRIBED`).
- Controlled `postgres_changes` delivery latencies (measured from SDK write start to subscriber WebSocket receipt):
  - `events` `INSERT` (`HTTP 201`): **`806 ms`**
  - `approvals` `INSERT` (`HTTP 201`): **`522 ms`**
  - `approvals` `UPDATE` (`HTTP 204`): **`536 ms`**
  - **Average**: **~`621.3 ms`**
- **Scope distinction**: These measurements cover database write round-trip plus WAL replication and WebSocket push delivery—**not** full Next.js dashboard rendering latency or the PRD's `< 100 ms` local policy-engine decision target.

## 5. CI Verification

`npm run ci` exited with code **`0`**:
- Prettier formatting (`format:check`): passed
- ESLint (`agentgate`) & `tsc --noEmit` (`dashboard`): passed
- Type checking (`typecheck`): passed
- Vitest unit tests (`packages/agentgate`): **6 test files, 42 tests passed**

These 42 offline unit tests validate the local rules engine, policy parser, and Claude Code hook—they do **not** test live Supabase security or cloud connectivity.

## 6. Known Security Limitations & Future Hardening

1. **Public `SELECT` policies (`using (true)`)**: No project-level or user-level read isolation; anyone with `SUPABASE_ANON_KEY` can read all rows. **Store synthetic demo data only.**
2. **Broad table-level `GRANT`s**: `anon` and `authenticated` hold `TRUNCATE`, `TRIGGER`, and `REFERENCES` grants, which RLS does **not** block. Least-privilege `REVOKE` review is recommended before non-demo use.
3. **Untested `authenticated` role**: Only `anon` (`sb_publishable`) and `service_role` (`sb_secret`) were empirically tested.
4. **Application, RPC & external authorization separate**: Database RLS does not cover `POST /api/events` (`x-agentgate-key`), `POST /api/approvals`, `POST /api/slack/actions` (Slack HMAC verification), or any future RPC or external integration endpoints.
5. **Dependency audit (`npm audit`)**: `12` total advisories (`10` dev-only under `vitest`/`vite`); `2` production advisories (`next` `15.5.29` Moderate via `postcss` `<=8.5.22` High), requiring major version evaluation in a separate PR.
6. **Secret scan scope**: `git grep` checked tracked `HEAD` files only, not full Git commit history.
7. **Future hardening (proposed, not implemented here)**: Revoke `TRUNCATE`/`TRIGGER`/`REFERENCES` (and unused write privileges) from `anon` and `authenticated`; scope `SELECT` policies to authenticated or project-scoped access; verify `authenticated` role and RPC exposure if enabled; implement API-key and Slack HMAC verification; and run full-history secret scanning.
