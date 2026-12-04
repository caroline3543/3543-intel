-- Spreadsheet sync needs a small player projection. Keep plans, raw provider
-- responses and unrelated history inside the database.
create or replace function public.caroline_3573_player_sheet_snapshot()
returns jsonb language sql stable security invoker set search_path='' as $$
  select jsonb_build_object(
    'revision',w.revision,
    'data',jsonb_build_object(
      'players',coalesce((
        select jsonb_agg((
          select jsonb_object_agg(field,p->field)
          from unnest(array[
            'id','username','allianceTag','allianceRank','furnaceLevel','power','cityPower',
            'membershipLastSuccessfulAt','profileLastUpdated','membershipStatus','troops','tiersUpdatedAt',
            'troopTiersChangedAt','joinerHeroes','notes','lastFoundryTroopPower','lastFoundryTroopPowerAt',
            'lastCanyonClashTroopPower','lastCanyonClashTroopPowerAt',
            'lastTalTroopPower','lastTALTroopPower','lastTalTroopPowerAt','lastTALTroopPowerAt'
          ]) as fields(field) where p ? field
        ) || jsonb_strip_nulls(jsonb_build_object(
          'power',coalesce(nullif(p->'power','null'::jsonb),nullif(p->'cityPower','null'::jsonb),p#>'{providerStats,power}'),
          'providerRankings',jsonb_build_object('labyrinth',jsonb_strip_nulls(jsonb_build_object(
            'score',coalesce(p#>'{providerRankings,labyrinth,score}',p#>'{providerDetails,ranks,labyrinth}'),
            'rank',coalesce(p#>'{providerRankings,labyrinth,rank}',p#>'{providerDetails,ranks,labyrinth_rank}')
          )))
        )) order by ord)
        from jsonb_array_elements(w.data->'players') with ordinality as roster(p,ord)
      ),'[]'::jsonb),
      'talTeamPreferences',w.data->'talTeamPreferences',
      'talPlan',jsonb_build_object('records',coalesce((
        select jsonb_object_agg(key,jsonb_strip_nulls(jsonb_build_object(
          'troopPower',value->'troopPower','troopPowerRecordedAt',value->'troopPowerRecordedAt'
        )))
        from jsonb_each(coalesce(nullif(w.data#>'{talPlan,records}','null'::jsonb),'{}'::jsonb))
      ),'{}'::jsonb)),
      'settings',jsonb_build_object(
        'playerSheetHistory',coalesce(w.data#>'{settings,playerSheetHistory}','[]'::jsonb),
        'playerSheetReceipts',coalesce(w.data#>'{settings,playerSheetReceipts}','[]'::jsonb)
      )
    )
  )
  from public.caroline_workspaces w
  where w.id='3573-leaders' and jsonb_typeof(w.data->'players')='array';
$$;
revoke all on function public.caroline_3573_player_sheet_snapshot() from public,anon,authenticated;
grant execute on function public.caroline_3573_player_sheet_snapshot() to service_role;

create or replace function public.caroline_3573_player_sheet_commit(expected_revision bigint, changes jsonb, writer text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  workspace jsonb;
  current_revision bigint;
  updated_players jsonb;
  entry record;
begin
  select data,revision into workspace,current_revision
  from public.caroline_workspaces where id='3573-leaders' for update;
  if not found or workspace is null then raise exception 'Player workspace unavailable'; end if;
  if current_revision<>expected_revision then return jsonb_build_object('conflict',true,'revision',current_revision); end if;

  if jsonb_typeof(changes) is distinct from 'object'
    or jsonb_typeof(changes->'players') is distinct from 'object'
    or jsonb_typeof(changes->'talRecords') is distinct from 'object'
    or jsonb_typeof(changes->'history') is distinct from 'array'
    or jsonb_typeof(changes->'receipts') is distinct from 'array'
    or jsonb_array_length(changes->'history')>500
    or jsonb_array_length(changes->'receipts')>5000
    then raise exception 'Invalid player spreadsheet change'; end if;

  if exists(select 1 from jsonb_each(changes->'players') as row(id,patch)
    where jsonb_typeof(patch) is distinct from 'object'
      or patch - array[
        'troops','tiersUpdatedAt','troopTiersChangedAt','joinerHeroes','notes','profileLastUpdated',
        'lastFoundryTroopPower','lastFoundryTroopPowerAt','lastCanyonClashTroopPower','lastCanyonClashTroopPowerAt',
        'lastTalTroopPower','lastTALTroopPower','lastTalTroopPowerAt','lastTALTroopPowerAt','plannerPowerReadings'
      ] <> '{}'::jsonb
    ) then raise exception 'Invalid player spreadsheet field'; end if;

  if changes->'players'<>'{}'::jsonb then
    select jsonb_agg(case when patch is null then p else
      p || (patch - 'plannerPowerReadings') ||
      case when patch ? 'plannerPowerReadings' then jsonb_build_object('plannerPowerReadings',
        coalesce(nullif(p->'plannerPowerReadings','null'::jsonb),'{}'::jsonb) || (patch->'plannerPowerReadings'))
        else '{}'::jsonb end end order by ord)
    into updated_players
    from jsonb_array_elements(workspace->'players') with ordinality as roster(p,ord)
    cross join lateral (select changes->'players'->(p->>'id') as patch) as edits;
    workspace=jsonb_set(workspace,'{players}',updated_players);
  end if;

  if jsonb_typeof(changes->'teamwork')='object' then
    workspace=jsonb_set(workspace,'{talTeamPreferences}',changes->'teamwork');
  end if;
  for entry in select key,value from jsonb_each(changes->'talRecords') loop
    if jsonb_typeof(entry.value) is distinct from 'object'
      or entry.value - array['troopPower','troopPowerRecordedAt'] <> '{}'::jsonb
      then raise exception 'Invalid TAL power change'; end if;
    if jsonb_typeof(workspace#>array['talPlan','records',entry.key])='object' then
      workspace=jsonb_set(workspace,array['talPlan','records',entry.key],
        (workspace#>array['talPlan','records',entry.key]) || entry.value);
    end if;
  end loop;
  workspace=jsonb_set(workspace,'{settings}',
    (workspace->'settings') || jsonb_build_object('playerSheetHistory',changes->'history','playerSheetReceipts',changes->'receipts'));
  return public.caroline_workspace_commit(expected_revision,workspace,writer)-'data';
end;
$$;
revoke all on function public.caroline_3573_player_sheet_commit(bigint,jsonb,text) from public,anon,authenticated;
grant execute on function public.caroline_3573_player_sheet_commit(bigint,jsonb,text) to service_role;
