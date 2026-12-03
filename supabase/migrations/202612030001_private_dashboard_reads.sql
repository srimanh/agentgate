-- For existing deployments: deploy and verify the signed-session dashboard API
-- before running this migration. Older dashboard builds use anonymous reads.
begin;

alter table public.events enable row level security;
alter table public.approvals enable row level security;
drop policy if exists "read events" on public.events;
drop policy if exists "read approvals" on public.approvals;
revoke select on table public.events, public.approvals from public, anon, authenticated;
grant usage on schema public to service_role;
grant select, insert on table public.events to service_role;
grant select, insert, update on table public.approvals to service_role;

-- The dashboard polls the server API. Do not publish changes for these tables.
do $$
declare
  member record;
begin
  for member in
    select n.nspname, c.relname
    from pg_publication_rel pr
    join pg_publication p on p.oid = pr.prpubid
    join pg_class c on c.oid = pr.prrelid
    join pg_namespace n on n.oid = c.relnamespace
    where p.pubname = 'supabase_realtime' and n.nspname = 'public'
      and c.relname in ('events', 'approvals')
  loop
    execute format('alter publication supabase_realtime drop table %I.%I',
                   member.nspname, member.relname);
  end loop;

  -- A schema-wide or all-tables publication cannot exclude individual tables.
  if exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public'
      and tablename in ('events', 'approvals')
  ) then
    raise exception 'Configure supabase_realtime to exclude public.events and public.approvals before applying this migration';
  end if;
end $$;

commit;
