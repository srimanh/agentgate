-- For existing deployments: deploy and verify the signed-session dashboard API
-- before running this migration. Older dashboard builds use anonymous reads.
begin;

alter table public.events enable row level security;
alter table public.approvals enable row level security;
drop policy if exists "read events" on public.events;
drop policy if exists "read approvals" on public.approvals;
revoke select on table public.events, public.approvals from public, anon, authenticated;

commit;
