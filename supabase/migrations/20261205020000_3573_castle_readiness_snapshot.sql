begin;

create function public.caroline_3573_castle_batch_snapshot(p_players text[])
returns jsonb language sql stable security invoker set search_path='' as $$
  select jsonb_build_object(
    'revision', w.revision,
    'data', jsonb_build_object(
      'settings', jsonb_build_object('castleAvailability', jsonb_build_object(
        'active', current_battle.id,
        'battles', case when board.value#>array['battles',current_battle.id] is not null
          then jsonb_build_object(current_battle.id,board.value#>array['battles',current_battle.id])
          else '{}'::jsonb end
      )),
      'players', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', p->'id', 'allianceTag', p->'allianceTag',
          'membershipStatus', p->'membershipStatus', 'troops', p->'troops'
        ))
        from jsonb_array_elements(w.data->'players') p
        where p->>'id'=any(p_players)
      ),'[]'::jsonb)
    )
  )
  from public.caroline_workspaces w
  cross join lateral (select w.data#>'{settings,castleAvailability}' as value) board
  cross join lateral (select coalesce(board.value->>'active','initial') as id) current_battle
  where w.id='3573-leaders' and w.data is not null
$$;

revoke execute on function public.caroline_3573_castle_batch_snapshot(text[]) from public, anon, authenticated;
grant execute on function public.caroline_3573_castle_batch_snapshot(text[]) to service_role;

commit;
