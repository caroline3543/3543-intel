-- Bounded leases serialise spreadsheet writes and priority roster refreshes.
create schema if not exists player_spreadsheet_3573;
revoke all on schema player_spreadsheet_3573 from public, anon, authenticated;
create table if not exists player_spreadsheet_3573.sync_lease (
  operation_scope text primary key check (operation_scope in ('player-sheet','priority-rosters')),
  lease_id uuid not null,
  expires_at timestamptz not null
);
alter table player_spreadsheet_3573.sync_lease enable row level security;

create or replace function public.caroline_3573_player_sheet_lease(operation text, lease_id uuid, scope text)
returns boolean language plpgsql security definer set search_path='' as $$
begin
  if operation='acquire' then
    insert into player_spreadsheet_3573.sync_lease as active (operation_scope, lease_id, expires_at)
    values ($3, $2, now()+interval '3 minutes')
    on conflict (operation_scope) do update set lease_id=excluded.lease_id, expires_at=excluded.expires_at
    where active.expires_at < now();
  elsif operation='release' then
    delete from player_spreadsheet_3573.sync_lease as active where active.lease_id=$2 and active.operation_scope=$3;
  else
    return false;
  end if;
  return found;
end;
$$;
revoke all on function public.caroline_3573_player_sheet_lease(text,uuid,text) from public, anon, authenticated;
grant execute on function public.caroline_3573_player_sheet_lease(text,uuid,text) to service_role;
