-- Run on an isolated workspace database with the Castle readiness migration.
begin;
set local role service_role;
do $$
declare
  version bigint;
  saved jsonb;
  snapshot jsonb;
  final jsonb;
  history jsonb := '{"startedAt":"earlier","records":{"a":{"status":"available"}}}';
  active_battle jsonb := '{"startedAt":"today","records":{"a":{"status":"unavailable"}},"rallyPlan":{"teams":[{"id":"alpha","leader":"a"}],"excluded":[]}}';
  current_id text := '3a1b42f2-c241-4001-a001-000000000001';
  old_id text := '3a1b42f2-c241-4001-a001-000000000002';
  fixture jsonb := '{"players":[{"id":"a","allianceTag":"HOT","troops":{"infantry":"Helios"},"notes":"Private notes"},{"id":"b"}],"settings":{"stateId":"3573","other":true},"events":[],"customRoles":[]}';
begin
  fixture := jsonb_set(fixture,'{settings,castleAvailability}',jsonb_build_object(
    'active','initial','battles',jsonb_build_object(old_id,history)
  ));
  select revision into version from public.caroline_workspaces where id='3573-leaders';
  saved := public.caroline_workspace_commit(version,fixture,'castle-fixture');
  version := (saved->>'revision')::bigint;
  snapshot := public.caroline_3573_castle_batch_snapshot(array['a']);
  if snapshot#>'{data,players}' is distinct from
      '[{"id":"a","allianceTag":"HOT","membershipStatus":null,"troops":{"infantry":"Helios"}}]'::jsonb
     or snapshot#>'{data,settings,castleAvailability,battles}' is distinct from '{}'::jsonb then
    raise exception 'Castle snapshot should include only the active battle and selected eligibility fields';
  end if;
  snapshot := public.caroline_3573_castle_batch_snapshot(array['a','b','missing']);
  if jsonb_array_length(snapshot#>'{data,players}') <> 2
     or snapshot::text like '%Private notes%' then
    raise exception 'Batch snapshot must contain only selected eligibility fields';
  end if;
  if has_function_privilege('anon','public.caroline_3573_castle_batch_snapshot(text[])','EXECUTE')
     or has_function_privilege('authenticated','public.caroline_3573_castle_batch_snapshot(text[])','EXECUTE') then
    raise exception 'Batch snapshot must be service-role only';
  end if;
  saved := public.caroline_3573_castle_commit(version,current_id,active_battle,'castle-fixture');
  if saved is distinct from jsonb_build_object('revision',version+1) then
    raise exception 'Castle write should return only its committed revision';
  end if;
  if public.caroline_3573_castle_commit(version,current_id,active_battle,'castle-fixture')
      is distinct from '{"conflict":true}'::jsonb then
    raise exception 'Concurrent Castle update should return a compact conflict';
  end if;
  select data into final from public.caroline_workspaces where id='3573-leaders';
  if final->'players' is distinct from fixture->'players'
      or final#>'{settings,other}' is distinct from 'true'::jsonb
      or final#>array['settings','castleAvailability','battles',old_id] is distinct from history
      or final#>array['settings','castleAvailability','battles',current_id] is distinct from active_battle then
    raise exception 'Castle write lost workspace fields or historical records';
  end if;
end $$;
reset role;
do $$
begin
  if has_function_privilege('anon','public.caroline_3573_castle_batch_snapshot(text[])','execute')
    or has_function_privilege('authenticated','public.caroline_3573_castle_batch_snapshot(text[])','execute')
    or has_function_privilege('anon','public.caroline_3573_castle_commit(bigint,text,jsonb,text)','execute')
    or has_function_privilege('authenticated','public.caroline_3573_castle_commit(bigint,text,jsonb,text)','execute') then
    raise exception 'Castle Battle RPCs must be service role only';
  end if;
end $$;
rollback;
