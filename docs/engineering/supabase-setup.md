# Supabase Setup Guide

Supabase provides AgentGate's shared PostgreSQL database (`events` and `approvals`), Row Level Security (RLS), and Realtime WebSocket notifications for the Next.js dashboard.

## 1. Provisioning (Free Tier)

1. Confirm no shared `agentgate` project already exists in the team organization.
2. Create a **Free** project at `https://supabase.com/dashboard` named `agentgate`.
3. Intended region: **Mumbai (`ap-south-1`)**. *(Actual cloud region verification for the current project is still **pending**.)*
4. Generate and store the database password in a private password manager.

## 2. Schema Deployment & Preflight Checks

> [!WARNING]
> [`supabase/schema.sql`](../../supabase/schema.sql) is **not fully idempotent**. `create table if not exists` and `create index if not exists` are repeatable, but `alter publication supabase_realtime add table ...` and `create policy ...` will error if those objects already exist. Always run the preflight check first and never blindly rerun the entire file. Do **not** run [`supabase/seed-demo.sql`](../../supabase/seed-demo.sql) during setup (that belongs to Issue #42).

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
- **Existing database**: Do **not** rerun `schema.sql`. Verify tables, RLS, policies, and publication membership using the read-only queries in Section 4.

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
- **Dashboard browser integration note**: [`apps/dashboard/lib/supabase.ts`](../../apps/dashboard/lib/supabase.ts) currently exposes only `serverDb()`. When implementing browser Realtime (`API-2`), public values (`SUPABASE_URL` and `SUPABASE_ANON_KEY`) must be passed from Server Components or mapped without exposing `SUPABASE_SERVICE_ROLE_KEY` and without breaking the existing `.env.example` contract.
- **Sharing credentials**: Invite teammates directly to the Supabase organization or share via an approved password manager / Vercel encrypted environment variables.

## 4. Reproducible Verification Procedures (Read-Only by Default)

### A. Read-only SQL checks (SQL Editor)

1. Run the Section 2 query. Expected: **6 rows** (`2` tables, `2` `rls=enabled`, `2` `SELECT` policies with `PERMISSIVE`, `{public}`, `qual=true`, and `2` `supabase_realtime` entries).
2. Inspect table-level `GRANT`s separately from RLS:

```sql
SELECT grantee, table_name, privilege_type
FROM information_schema.role_table_grants
WHERE table_schema = 'public'
  AND table_name IN ('events', 'approvals')
  AND grantee IN ('anon', 'authenticated', 'service_role', 'PUBLIC')
ORDER BY table_name, grantee, privilege_type;
```

### B. Read-only SDK & Realtime checks (local Node)

- **SDK `HEAD` check**: Load `apps/dashboard/.env.local` via `@next/env` (`loadEnvConfig("./apps/dashboard")`) and query `.from("events").select("id", { count: "exact", head: true })` (and `"approvals"`) with both `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY`. Expected: `HTTP 200`, `error: null`.
- **Realtime subscription check**: Connect `createClient(url, anonKey)`, subscribe to `postgres_changes` (`INSERT` on `public.events`; `INSERT` and `UPDATE` on `public.approvals`), wait up to 15 s for `SUBSCRIBED`, then call `removeChannel()` and `realtime.disconnect()`.
- **Optional write-test rules**: Never run live mutation checks without explicit human approval, confirmed isolation from Slack/CLI consumers, unique synthetic `project`/`session_id` identifiers, and strict scoped cleanup (`DELETE` filtered by exact `id`, `project`, and `session_id`). Never authorize real actions.

## 5. Troubleshooting

| Symptom | Likely Cause | Fix |
| --- | --- | --- |
| `PGRST125: Invalid path specified in request URL` | `SUPABASE_URL` includes `/rest/v1/` | Use bare `https://<ref>.supabase.co` |
| `TypeError: Invalid URL` in Node scripts | Quotes around env values in `.env.local` | Store unquoted `KEY=value` lines |
| `PGRST205: Could not find the table` | `supabase/schema.sql` not applied yet | Run preflight SQL, then apply `schema.sql` once |
| Initial Realtime `SUBSCRIBED` timeout at 10 s | Transient initial handshake delay | Retry with a 15 s bounded timeout |
| `42501` on `anon` `INSERT`, or `HTTP 200` with `0` rows on `anon` `UPDATE`/`DELETE` | Expected RLS enforcement (no public write policy) | Use `serverDb()` (`service_role`) in API routes only |

## 6. Team Handover Checklist

| Owner | Next Responsibilities | Access & Preconditions |
| --- | --- | --- |
| **Sriman** (`@srimanh`) | `API-1` (`POST /api/events`), `API-2` (Realtime `useEvents`), `DSH-1`/`DSH-2` (`Action` + `Decision` mapping: `Action.sessionId` → `session_id`, `Policy.project` → `project`, `events."user"`) | Needs Supabase org access + `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (handover **pending**; browser public-config strategy needed for `API-2`) |
| **Deva Harsheni** (`@Harsheni10160`) | `SETUP-4` (Vercel env vars), `SLK-1`/`SLK-2` (Slack approval flow writing `approvals.status` `'pending'` → `'approved'`/`'denied'` with `decided_by`, `decided_at`) | Needs Supabase org access + Vercel server-only env vars + Slack HMAC signature verification (**handover pending**; DB RLS alone does not secure API routes) |
| **Abhinivesh** (`@ABHISA888`) | Issue `#42` (`DEMO-1` seed database), Issue `#23` (`API-3` approvals API), Issue `#31` (`CLI-ASK` polling), Claude Code hooks (`CLI-1`–`CLI-3`) | Local `.env.local` configured; **region verification** and **teammate credential handover** remain pending |
