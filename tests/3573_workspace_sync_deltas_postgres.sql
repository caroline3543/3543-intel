-- Run against an isolated database with the workspace schema and sync migration.
begin;
set local role service_role;

do $$
declare
  initial jsonb := '{"players":[{"id":"a","fid":"12345","observationHistory":[{"values":{"power":5000}}],"notes":"old"},{"id":"b","fid":"12346"}],"settings":{"stateId":"3573"},"events":[],"customRoles":[]}'::jsonb;
  changed jsonb;
  version bigint;
  saved jsonb;
  feed jsonb;
begin
  select revision into version from public.caroline_workspaces where id='3573-leaders';
  saved := public.caroline_3573_workspace_commit_ack(version,initial,'delta-test');
  if saved->>'confirmed' is distinct from 'true' or saved ? 'data' then
    raise exception 'Successful save must return a compact acknowledgment';
  end if;
  version := (saved->>'revision')::bigint;
  if (public.caroline_3573_workspace_delta(version)->>'unchanged') is distinct from 'true' then
    raise exception 'Current revision should not return a snapshot';
  end if;

  changed := jsonb_set(initial, '{players,0,notes}', 'null'::jsonb);
  perform public.caroline_3573_workspace_commit_ack(version,changed,'delta-test');
  feed := public.caroline_3573_workspace_delta(version);
  if jsonb_array_length(feed->'deltas') is distinct from 1
    or feed#>'{deltas,0,players,0,set}' is distinct from '{"notes":null}'::jsonb then
    raise exception 'Player update must leave unchanged observation history off the wire';
  end if;
  saved := public.caroline_3573_workspace_commit_ack(version,initial,'delta-test');
  if saved->>'conflict' is distinct from 'true' or saved->'data' is distinct from changed then
    raise exception 'Save conflicts must return the latest authoritative workspace';
  end if;

  changed := jsonb_set(changed,'{players}',jsonb_build_array(changed#>'{players,1}',changed#>'{players,0}'));
  update public.caroline_workspaces set data=changed,revision=revision+1 where id='3573-leaders';
  feed := public.caroline_3573_workspace_delta(version);
  if feed#>'{deltas,1,order}' is distinct from '["b","a"]'::jsonb then
    raise exception 'Direct workspace writes must preserve player order in the feed';
  end if;

  update public.caroline_workspaces set revision=revision+2 where id='3573-leaders';
  if public.caroline_3573_workspace_delta(version) is not null then
    raise exception 'Revision gaps must fall back to the snapshot';
  end if;
end $$;

reset role;
do $$
begin
  if has_function_privilege('anon','public.caroline_3573_workspace_delta(bigint)','execute')
    or has_function_privilege('authenticated','public.caroline_3573_workspace_delta(bigint)','execute')
    or has_function_privilege('anon','public.caroline_3573_workspace_commit_ack(bigint,jsonb,text)','execute')
    or has_function_privilege('authenticated','public.caroline_3573_workspace_commit_ack(bigint,jsonb,text)','execute') then
    raise exception 'Workspace sync RPCs must be service role only';
  end if;
end $$;
rollback;
