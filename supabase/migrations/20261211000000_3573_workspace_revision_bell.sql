-- Realtime "revision bell" for the State 3573 leader workspace.
-- The broadcast carries only the new revision number. It never contains workspace data, so a
-- subscriber learns nothing beyond "something changed"; leaders then fetch the change through the
-- existing authenticated delta endpoint. Every writer (saves, attendance, castle, scheduler,
-- spreadsheet, priority refresh) is covered because the trigger sits on the table.
begin;

create or replace function caroline_sync.announce_workspace_revision()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- A broadcast failure must never roll back or delay a leader's save.
  begin
    perform realtime.send(jsonb_build_object('revision', new.revision), 'revision', 'workspace:' || new.id, true);
  exception when others then
    null;
  end;
  return null;
end $$;
revoke all on function caroline_sync.announce_workspace_revision() from public, anon, authenticated;

drop trigger if exists caroline_3573_workspace_bell on public.caroline_workspaces;
create trigger caroline_3573_workspace_bell
after update of revision on public.caroline_workspaces
for each row when (old.revision is distinct from new.revision and new.id = '3573-leaders')
execute function caroline_sync.announce_workspace_revision();

-- Receive-only access to exactly one private topic, for tokens minted by /api/realtime-token.
-- There is no INSERT policy, so a browser can never publish. The `authenticated` role still has
-- no table grants on workspace data (see caroline_shared_workspace.sql).
drop policy if exists "3573 leaders receive the revision bell" on realtime.messages;
create policy "3573 leaders receive the revision bell" on realtime.messages
for select to authenticated
using (
  realtime.messages.extension = 'broadcast'
  and (select realtime.topic()) = 'workspace:3573-leaders'
  and (select auth.jwt() ->> 'workspace') = '3573-leaders'
);

commit;
