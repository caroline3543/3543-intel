-- Synthetic, branch-scoped QA data on the existing project.
create table public.caroline_3573_attendance_qa_workspace (
  id text primary key check (id = '3573-qa-event-reliability'),
  data jsonb not null,
  revision bigint not null default 1 check (revision >= 1),
  updated_at timestamptz not null default now(),
  updated_by text not null
);
alter table public.caroline_3573_attendance_qa_workspace enable row level security;
revoke all on public.caroline_3573_attendance_qa_workspace from public, anon, authenticated;
grant select, insert, update on public.caroline_3573_attendance_qa_workspace to service_role;
