-- DEMO-1: transactional reset for the isolated demo users table (restores exactly 1,000 rows).
-- Never run against the shared AgentGate control-plane database.
begin;

do $$
begin
  if current_database() <> 'agentgate_demo'
     or to_regclass('public.events') is not null
     or to_regclass('public.approvals') is not null then
    raise exception 'Refusing to reset: target database "%" is not the isolated agentgate_demo database.', current_database();
  end if;
end $$;

drop table if exists public.users;

create table public.users (
  id         serial primary key,
  name       text not null,
  email      text not null unique,
  plan       text not null default 'free',
  created_at timestamptz default now()
);

insert into public.users (id, name, email, plan)
select
  g,
  'User ' || g,
  'user' || g || '@acme.test',
  (array['free','pro','team'])[1 + (g % 3)]
from generate_series(1, 1000) as g;

select setval(pg_get_serial_sequence('public.users', 'id'), 1000, true);

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'agentgate_mcp_ro') then
    execute 'revoke all on table public.users from public';
    execute 'grant select on table public.users to agentgate_mcp_ro';
  end if;
end $$;

commit;
