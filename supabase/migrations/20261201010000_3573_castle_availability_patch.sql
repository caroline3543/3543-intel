begin;

create function public.caroline_3573_castle_snapshot(p_player text)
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
        select jsonb_build_array(jsonb_build_object(
          'id', p->'id', 'allianceTag', p->'allianceTag',
          'membershipStatus', p->'membershipStatus', 'troops', p->'troops'
        ))
        from jsonb_array_elements(w.data->'players') p
        where p_player is not null and p->>'id'=p_player
        limit 1
      ),'[]'::jsonb)
    )
  )
  from public.caroline_workspaces w
  cross join lateral (select w.data#>'{settings,castleAvailability}' as value) board
  cross join lateral (select coalesce(board.value->>'active','initial') as id) current_battle
  where w.id='3573-leaders' and w.data is not null
$$;

create function public.caroline_3573_castle_commit(
  p_revision bigint, p_active text, p_battle jsonb, p_actor text
) returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  current_row public.caroline_workspaces;
  current_board jsonb;
  next_data jsonb;
  saved jsonb;
begin
  select * into strict current_row
    from public.caroline_workspaces where id='3573-leaders' for update;
  if current_row.revision is distinct from p_revision then
    return jsonb_build_object('conflict',true);
  end if;
  if current_row.data is null or p_active is null
    or (p_active <> 'initial' and p_active !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
    or jsonb_typeof(p_battle->'records') is distinct from 'object' then
    raise exception 'Invalid Castle Battle update';
  end if;

  current_board := coalesce(nullif(current_row.data#>'{settings,castleAvailability}','null'::jsonb),'{}'::jsonb);
  next_data := jsonb_set(current_row.data,'{settings,castleAvailability}',
    current_board || jsonb_build_object(
      'active',p_active,
      'battles',coalesce(nullif(current_board->'battles','null'::jsonb),'{}'::jsonb)
        || jsonb_build_object(p_active,p_battle)
    )
  );
  saved := public.caroline_workspace_commit(p_revision,next_data,p_actor);
  return jsonb_build_object('revision',saved->'revision');
end
$$;

revoke execute on function public.caroline_3573_castle_snapshot(text) from public, anon, authenticated;
revoke execute on function public.caroline_3573_castle_commit(bigint,text,jsonb,text) from public, anon, authenticated;
grant execute on function public.caroline_3573_castle_snapshot(text) to service_role;
grant execute on function public.caroline_3573_castle_commit(bigint,text,jsonb,text) to service_role;

commit;
