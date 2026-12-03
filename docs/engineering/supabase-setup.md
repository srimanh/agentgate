# Supabase Setup Guide

Supabase provides AgentGate's PostgreSQL database (`events` and `approvals`). The Next.js dashboard polls a signed-session API; it does not connect directly to Supabase.

## 1. Provisioning (Free Tier)

1. Confirm no shared `agentgate` project already exists in the team organization.
2. Create a **Free** project at `https://supabase.com/dashboard` named `agentgate`.
3. Intended region: **Mumbai (`ap-south-1`)**. *(Actual cloud region verification for the current project is still **pending**.)*
4. Generate and store the database password in a private password manager.

## 2. Schema Deployment & Preflight Checks

> [!WARNING]
> Run the preflight check first. Use [`supabase/schema.sql`](../../supabase/schema.sql) for new deployments, not to upgrade an existing database. Do **not** run [`supabase/seed-demo.sql`](../../supabase/seed-demo.sql) outside a disposable demo database.

Run these **read-only** SQL checks in **Supabase Dashboard → SQL Editor → New query** before applying the schema:

```sql
-- 1. Check tables, RLS, policies, indexes, and Realtime publication
SELECT 'table' AS kind, table_name AS name, table_type AS detail
FROM information_schema.tables
WHERE table_schema = 'public' AND table_name IN ('events', 'approvals')
UNION ALL
SELECT 'rls', tablename, CASE WHEN rowsecurity THEN 'enabled' ELSE 'disabled' END
FROM pg_tables
WHERE schemaname = 'public' AND tablename IN ('events', 'approvals')
UNION ALL
SELECT 'policy', tablename || '.' || policyname, permissive || ' ' || cmd || ' ' || roles::text || ' qual=' || COALESCE(qual, 'NULL')
FROM pg_policies
WHERE schemaname = 'public' AND tablename IN ('events', 'approvals')
UNION ALL
SELECT 'realtime', schemaname || '.' || tablename, pubname
FROM pg_publication_tables
WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename IN ('events', 'approvals')
ORDER BY kind, name;
```

- **Fresh database** (0 `events`/`approvals` rows above): Paste [`supabase/schema.sql`](../../supabase/schema.sql) into the SQL Editor and run it **once**.
- **Existing database**: First deploy the signed-session dashboard API to staging and verify the feed, counts, and event detail. Then apply [`202612030001_private_dashboard_reads.sql`](../../supabase/migrations/202612030001_private_dashboard_reads.sql) with owner approval, and verify again. Older dashboard builds use anonymous reads and will stop loading data after the migration. Do not restore anonymous access as a rollback.

## 3. Local Environment & Credential Security

Next.js loads environment variables from `apps/dashboard/.env.local` (already git-ignored by [`.gitignore`](../../.gitignore)). Copy the Supabase keys from [`.env.example`](../../.env.example) using placeholders only:

```env
SUPABASE_URL=https://<your-project-ref>.supabase.co
SUPABASE_ANON_KEY=<your-publishable-or-anon-key>
SUPABASE_SERVICE_ROLE_KEY=<your-secret-or-service-role-key>
```

- **`SUPABASE_URL`**: Must be the **base project URL only** (`https://<ref>.supabase.co`), with **no `/rest/v1/` suffix** and no surrounding quotes.
- **`SUPABASE_ANON_KEY`**: Public/publishable key (`sb_publishable_...` or legacy `anon` JWT) subject to RLS.
- **`SUPABASE_SERVICE_ROLE_KEY`**: Privileged server key (`sb_secret_...` or legacy `service_role` JWT) that **bypasses RLS**. Keep it strictly in server-side code ([`apps/dashboard/lib/supabase.ts`](../../apps/dashboard/lib/supabase.ts)) and **never** expose it in `NEXT_PUBLIC_*` variables, client components, CLI tools, Git, or group chats.
- **Dashboard access**: Configure `DASHBOARD_PASSWORD`, `DASHBOARD_SESSION_SECRET`, and `AGENTGATE_PROJECT` on the server. Each read verifies the signed session and uses the server project, not a project selected by the client. No `NEXT_PUBLIC_SUPABASE_*` variables are required by the dashboard. The anon key is only needed for the verification below.
- **Sharing credentials**: Invite teammates directly to the Supabase organization or share via an approved password manager / Vercel encrypted environment variables.

## 4. Reproducible Verification Procedures (Read-Only by Default)

### A. Read-only SQL checks (SQL Editor)

1. Run the Section 2 query after setup or migration. Expect both tables with RLS enabled, no public read policies, and no `supabase_realtime` membership. If a schema-wide or all-tables publication includes these tables, the migration stops without committing; have the database owner narrow the publication first.
2. Inspect privileges separately from RLS. The migration removes direct table and column grants to `PUBLIC`, `anon`, and `authenticated` on these two tables and refuses to commit if client roles still inherit access. Reconcile any broader role membership with the database owner; don't remove shared grants blindly.

```sql
SELECT grantee, table_name, privilege_type, NULL::text AS column_name
FROM information_schema.table_privileges
WHERE table_schema = 'public'
  AND table_name IN ('events', 'approvals')
  AND grantee IN ('anon', 'authenticated', 'service_role', 'PUBLIC')
UNION ALL
SELECT grantee, table_name, privilege_type, column_name
FROM information_schema.column_privileges
WHERE table_schema = 'public'
  AND table_name IN ('events', 'approvals')
  AND grantee IN ('anon', 'authenticated', 'service_role', 'PUBLIC')
ORDER BY table_name, grantee, privilege_type, column_name;
```

### B. Read-only staging checks

- Query both tables with the anon key. Expect permission denied, not a successful count or rows. Repeat with a server credential and expect normal reads.
- On isolated staging, verify anon and authenticated clients cannot receive change events for either table. Test insert, update, and delete with disposable synthetic rows; publication membership must also be absent. Local PostgreSQL membership checks alone do not exercise hosted Realtime.
- Without a dashboard session, `/api/dashboard/read` must return `401`. Sign in and verify the feed, counts and event details. An event from a different project must return `404`.
- **Optional write-test rules**: Never run live mutation checks without explicit human approval, confirmed isolation from Slack/CLI consumers, unique synthetic `project`/`session_id` identifiers, and strict scoped cleanup (`DELETE` filtered by exact `id`, `project`, and `session_id`). Never authorize real actions.

## 5. Troubleshooting

| Symptom | Likely Cause | Fix |
| --- | --- | --- |
| `PGRST125: Invalid path specified in request URL` | `SUPABASE_URL` includes `/rest/v1/` | Use bare `https://<ref>.supabase.co` |
| `TypeError: Invalid URL` in Node scripts | Quotes around env values in `.env.local` | Store unquoted `KEY=value` lines |
| `PGRST205: Could not find the table` | `supabase/schema.sql` not applied yet | Run preflight SQL, then apply `schema.sql` once |
| Dashboard read API returns `401` | Missing or expired dashboard session | Sign in again |
| `42501` on `anon` `INSERT`, or `HTTP 200` with `0` rows on `anon` `UPDATE`/`DELETE` | Expected RLS enforcement (no public write policy) | Use `serverDb()` (`service_role`) in API routes only |

## 6. Team Handover Checklist

| Owner | Next Responsibilities | Access & Preconditions |
| --- | --- | --- |
| **Sriman** (`@srimanh`) | `API-1` (`POST /api/events`), `API-2` (authenticated dashboard reads), `DSH-1`/`DSH-2` (`Action` + `Decision` mapping: `Action.sessionId` → `session_id`, `Policy.project` → `project`, `events."user"`) | Needs Supabase org access + `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (handover **pending**) |
| **Deva Harsheni** (`@Harsheni10160`) | `SETUP-4` (Vercel env vars), `SLK-1`/`SLK-2` (Slack approval flow writing `approvals.status` `'pending'` → `'approved'`/`'denied'` with `decided_by`, `decided_at`) | Needs Supabase org access + Vercel server-only env vars + Slack HMAC signature verification (**handover pending**; DB RLS alone does not secure API routes) |
| **Abhinivesh** (`@ABHISA888`) | Issue `#42` (`DEMO-1` seed database), Issue `#23` (`API-3` approvals API), Issue `#31` (`CLI-ASK` polling), Claude Code hooks (`CLI-1`–`CLI-3`) | Local `.env.local` configured; **region verification** and **teammate credential handover** remain pending |
