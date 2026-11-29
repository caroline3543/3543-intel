-- Proposed schema only. Do not apply automatically.
begin;
create table public.caroline3573_organiser_accounts (
 id uuid primary key references auth.users(id) on delete cascade,
 role text not null check (role in ('owner','organiser','viewer')),
 active boolean not null default false,
 permissions text[] not null default '{}',
 alliances text[] not null default '{}',
 created_at timestamptz not null default now(),
 check (permissions <@ array['players.view','players.edit','foundry.manage','canyon.manage','prompt.edit','membership.manage','settings.manage','organisers.manage']::text[]),
 check (role = 'owner' or not ('organisers.manage' = any(permissions))),
 check (role <> 'viewer' or permissions <@ array['players.view']::text[]),
 check (array_position(permissions,null) is null),
 check (array_position(alliances,null) is null)
);
create unique index caroline3573_single_owner on public.caroline3573_organiser_accounts ((role)) where role='owner';
alter table public.caroline3573_organiser_accounts enable row level security;
revoke all on public.caroline3573_organiser_accounts from public, anon, authenticated;
grant select, insert, update, delete on public.caroline3573_organiser_accounts to service_role;
-- No client policies: ordinary Auth users cannot read or modify grants.
commit;
