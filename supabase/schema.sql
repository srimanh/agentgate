-- AgentGate schema (API-1, API-3). Run in Supabase SQL editor.

create table if not exists events (
  id             uuid primary key default gen_random_uuid(),
  project        text not null,
  session_id     text not null,
  "user"         text not null,
  tool           text not null check (tool in ('sql','shell','http','file')),
  input          text not null,
  target         text,
  decision       text not null check (decision in ('allow','ask','block')),
  rule           text not null,
  reason         text not null,
  risk           text not null check (risk in ('low','medium','high')),
  ai_explanation text,
  created_at     timestamptz not null default now()
);
create index if not exists events_project_created on events (project, created_at desc);

create table if not exists approvals (
  id          uuid primary key default gen_random_uuid(),
  event_id    uuid not null references events(id) on delete cascade,
  status      text not null default 'pending' check (status in ('pending','approved','denied','expired')),
  decided_by  text,
  decided_at  timestamptz,
  created_at  timestamptz not null default now()
);

-- Reads and writes go through the AgentGate server. The dashboard does not
-- query Supabase with an anonymous browser credential.
alter table events enable row level security;
alter table approvals enable row level security;
revoke all privileges on table public.events, public.approvals from public, anon, authenticated;
grant usage on schema public to service_role;
grant select, insert on table public.events to service_role;
grant select, insert, update on table public.approvals to service_role;
