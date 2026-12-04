-- For existing deployments: deploy and verify the signed-session dashboard API
-- before running this migration. Older dashboard builds use anonymous reads.
begin;

alter table public.events enable row level security;
alter table public.approvals enable row level security;
drop policy if exists "read events" on public.events;
drop policy if exists "read approvals" on public.approvals;
-- RLS does not mediate every table privilege, and table-level revocation does
-- not remove independent column grants. Limit changes to these two tables.
revoke all privileges on table public.events, public.approvals from public, anon, authenticated;
grant usage on schema public to service_role;
grant select, insert on table public.events to service_role;
grant select, insert, update on table public.approvals to service_role;

do $$
declare
  table_id regclass;
  column_names text;
  client_role text;
  table_privileges text := 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER';
begin
  if current_setting('server_version_num')::integer >= 170000 then
    table_privileges := table_privileges || ', MAINTAIN';
  end if;

  foreach table_id in array array['public.events'::regclass, 'public.approvals'::regclass] loop
    select string_agg(quote_ident(attname), ', ' order by attnum)
    into column_names
    from pg_attribute
    where attrelid = table_id and attnum > 0 and not attisdropped;

    execute format('revoke all privileges (%s) on table %s from public, anon, authenticated',
                   column_names, table_id);

    -- Stop instead of silently leaving inherited access or changing shared roles.
    foreach client_role in array array['anon', 'authenticated'] loop
      if has_table_privilege(client_role, table_id, table_privileges)
         or has_any_column_privilege(client_role, table_id, 'SELECT, INSERT, UPDATE, REFERENCES') then
        raise exception '% still has effective privileges on %; reconcile inherited grants before applying this migration',
                        client_role, table_id;
      end if;
    end loop;
  end loop;
end $$;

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
