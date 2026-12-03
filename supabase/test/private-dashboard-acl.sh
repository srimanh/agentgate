#!/usr/bin/env bash
# Local-only privilege regression. Starts a new socket-only PostgreSQL cluster.
set -euo pipefail
repo=$(cd "$(dirname "$0")/../.." && pwd)
work=$(mktemp -d /tmp/ag-acl.XXXXXX)
trap 'pg_ctl -D "$work/db" -m fast -w stop >/dev/null 2>&1 || true; rm -rf -- "$work"' EXIT
initdb -D "$work/db" -A trust -U postgres >"$work/init.log"
pg_ctl -D "$work/db" -l "$work/postgres.log" -o "-k $work -c listen_addresses='' -c wal_level=logical" -w start >/dev/null
unset PGHOSTADDR PGSERVICE PGSERVICEFILE PGOPTIONS
export PGHOST="$work" PGPORT=5432 PGUSER=postgres PGDATABASE=postgres
sql() { psql -Xwqv ON_ERROR_STOP=1 "$@"; }
migration="$repo/supabase/migrations/202612030001_private_dashboard_reads.sql"
sql <<'SQL'
create role anon;
create role authenticated;
create role service_role bypassrls;
SQL
sql -f "$repo/supabase/schema.sql"
sql <<'SQL'
-- Legacy environments may have default table grants and independent column grants.
grant all privileges on public.events, public.approvals to public, anon, authenticated;
grant select (input), update (reason) on public.events to anon;
grant select (event_id), insert (status), references (id) on public.approvals to authenticated;
create policy "read events" on public.events for select using (true);
create policy "read approvals" on public.approvals for select using (true);
create table public.unrelated_fixture (id int primary key);
grant select on public.unrelated_fixture to anon;
create publication supabase_realtime for table public.events, public.approvals, public.unrelated_fixture;
SQL
sql -f "$migration"
sql -f "$migration"
for role in anon authenticated; do
  for tbl in events approvals; do
    for privilege in SELECT INSERT UPDATE DELETE TRUNCATE REFERENCES TRIGGER; do
      [[ $(sql -Atc "select has_table_privilege('$role', 'public.$tbl', '$privilege')") == f ]] || {
        printf 'Unexpected table grant: %s %s %s\n' "$role" "$tbl" "$privilege" >&2; exit 1;
      }
    done
    for privilege in SELECT INSERT UPDATE REFERENCES; do
      [[ $(sql -Atc "select has_any_column_privilege('$role', 'public.$tbl', '$privilege')") == f ]] || {
        printf 'Unexpected column grant: %s %s %s\n' "$role" "$tbl" "$privilege" >&2; exit 1;
      }
    done
  done
done
[[ $(sql -Atc "select tablename from pg_publication_tables where pubname = 'supabase_realtime'") == unrelated_fixture ]]
[[ $(sql -Atc "select has_table_privilege('anon', 'public.unrelated_fixture', 'SELECT')") == t ]]
sql <<'SQL'
set role service_role;
insert into public.events (project, session_id, "user", tool, input, decision, rule, reason, risk)
  values ('acl-fixture', 'local-test', 'fixture', 'shell', 'printf fixture', 'ask', 'test', 'test', 'low');
insert into public.approvals (event_id) select id from public.events where project = 'acl-fixture';
update public.approvals set status = 'denied' where event_id in (select id from public.events where project = 'acl-fixture');
SQL
[[ $(sql -Atc "select count(*) from public.approvals where status = 'denied'") == 1 ]]

# Do not silently leave inherited access in place or edit a shared role.
sql -c 'create role broader_role; grant select on public.events to broader_role; grant broader_role to authenticated; alter publication supabase_realtime add table public.events;'
if sql -f "$migration" >"$work/inherited.log" 2>&1; then
  printf 'Expected migration to refuse inherited client table access\n' >&2; exit 1
fi
grep -q 'still has effective privileges' "$work/inherited.log"
[[ $(sql -Atc "select count(*) from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'events'") == 1 ]]
sql -c 'revoke broader_role from authenticated; revoke all privileges on public.events, public.approvals from service_role; grant service_role to authenticated;'
if sql -f "$migration" >"$work/service-role.log" 2>&1; then
  printf 'Expected migration to refuse newly inherited service privileges\n' >&2; exit 1
fi
grep -q 'still has effective privileges' "$work/service-role.log"
[[ $(sql -Atc "select has_table_privilege('service_role', 'public.events', 'SELECT')") == f ]]
sql -c 'revoke service_role from authenticated; drop publication supabase_realtime; grant select on public.events to anon;'
if [[ $(sql -Atc 'show server_version_num') -ge 150000 ]]; then
  sql -c 'create publication supabase_realtime for tables in schema public;'
else
  sql -c 'create publication supabase_realtime for all tables;'
fi
if sql -f "$migration" >"$work/publication.log" 2>&1; then
  printf 'Expected migration to refuse a broad publication\n' >&2; exit 1
fi
grep -q 'Configure supabase_realtime to exclude' "$work/publication.log"
[[ $(sql -Atc "select has_table_privilege('anon', 'public.events', 'SELECT')") == t ]]
printf 'PASS: table and column grants revoked; service operations, unrelated grants and publication retained; inherited, newly granted service privileges, and broad publication cases roll back.\n'
