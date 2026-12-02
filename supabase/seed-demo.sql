-- DEMO-1: fake "production" users table with 1,000 rows (the thing we protect on stage).
-- Idempotent on the isolated agentgate_demo database; use supabase/reset-demo.sql to restore modified state.
begin;

do $$
begin
  if current_database() <> 'agentgate_demo'
     or to_regclass('public.events') is not null
     or to_regclass('public.approvals') is not null then
    raise exception 'Refusing to seed: target database "%" is not the isolated agentgate_demo database.', current_database();
  end if;
end $$;

create table if not exists public.users (
  id         serial primary key,
  name       text not null,
  email      text not null unique,
  plan       text not null default 'free',
  created_at timestamptz default now()
);

do $$
declare
  row_count     bigint;
  matched_count bigint;
  min_id        integer;
  max_id        integer;
begin
  select count(*), min(id), max(id)
    into row_count, min_id, max_id
    from public.users;

  if row_count = 0 then
    insert into public.users (id, name, email, plan)
    select
      g,
      'User ' || g,
      'user' || g || '@acme.test',
      (array['free','pro','team'])[1 + (g % 3)]
    from generate_series(1, 1000) as g;

    perform setval(pg_get_serial_sequence('public.users', 'id'), 1000, true);
  else
    select count(*)
      into matched_count
      from public.users u
     where u.id between 1 and 1000
       and u.name = 'User ' || u.id
       and u.email = 'user' || u.id || '@acme.test'
       and u.plan = (array['free','pro','team'])[1 + (u.id % 3)];

    if row_count = 1000 and min_id = 1 and max_id = 1000 and matched_count = 1000 then
      perform setval(pg_get_serial_sequence('public.users', 'id'), 1000, true);
      raise notice 'public.users already contains the canonical 1,000 demo rows; skipping insert.';
    else
      raise exception 'public.users has inconsistent state (% rows, % canonical matches). Run supabase/reset-demo.sql to restore.', row_count, matched_count;
    end if;
  end if;
end $$;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'agentgate_mcp_ro') then
    execute 'revoke all on table public.users from public';
    execute 'grant select on table public.users to agentgate_mcp_ro';
  end if;
end $$;

commit;
