-- Attendance uses the shared workspace revision without returning or uploading player profiles.
create function public.caroline_3573_attendance_snapshot(
  p_slot text, p_occurrence text, p_operation text, p_bulk text
) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'revision', w.revision,
    'data', jsonb_build_object(
      'players', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', player->'id',
          'plannerAttendance', jsonb_build_object(p_occurrence, player#>array['plannerAttendance',p_occurrence])
        ))
        from jsonb_array_elements(w.data->'players') as player
        where player#>array['plannerAttendance',p_occurrence] is not null
      ),'[]'::jsonb),
      'foundry', jsonb_build_object(
        'eventPlans', case when w.data#>array['foundry','eventPlans',p_slot] is null then '{}'::jsonb
        else jsonb_build_object(p_slot, jsonb_build_object(
          'occurrenceId', w.data#>array['foundry','eventPlans',p_slot,'occurrenceId'],
          'date', w.data#>array['foundry','eventPlans',p_slot,'date'],
          'time', w.data#>array['foundry','eventPlans',p_slot,'time'])) end,
        'attendanceOperations', jsonb_strip_nulls(jsonb_build_object(
          p_operation,w.data#>array['foundry','attendanceOperations',p_operation]
        )) || case when p_bulk is null then '{}'::jsonb else jsonb_strip_nulls(jsonb_build_object(
          p_bulk,w.data#>array['foundry','attendanceOperations',p_bulk]
        )) end
      )
    )
  )
  from public.caroline_workspaces w where w.id='3573-leaders' and w.data is not null
$$;

create function public.caroline_3573_attendance_commit(
  p_revision bigint, p_occurrence text, p_operation text, p_records jsonb, p_receipt jsonb, p_actor text
) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  current_row public.caroline_workspaces;
  next_data jsonb;
  players jsonb;
  changed integer;
begin
  select * into strict current_row from public.caroline_workspaces where id='3573-leaders' for update;
  if current_row.revision <> p_revision then return jsonb_build_object('conflict',true); end if;
  if current_row.data is null or jsonb_typeof(p_records) is distinct from 'object'
     or jsonb_typeof(p_receipt) is distinct from 'object'
     or p_receipt->>'occurrenceId' is distinct from p_occurrence
     or p_receipt->>'actor' is distinct from p_actor
     or current_row.data#>array['foundry','attendanceOperations',p_operation] is not null then
    raise exception 'Invalid attendance patch';
  end if;
  select count(*) into changed from jsonb_each(p_records);
  if changed > 50 or p_receipt->>'changed' is distinct from changed::text
     or exists (select 1 from jsonb_each(p_records) as e
                where e.value->>'attendanceEdit' is distinct from p_operation)
     or (select count(*) from jsonb_array_elements(current_row.data->'players') as p
         where p_records ? (p->>'id') and p#>array['plannerAttendance',p_occurrence] is not null) <> changed then
    raise exception 'Attendance roster changed';
  end if;

  next_data := current_row.data;
  if changed > 0 then
    select jsonb_agg(
      case when p_records ? (p.player->>'id') then
        jsonb_set(p.player, array['plannerAttendance',p_occurrence], p_records->(p.player->>'id'), false)
      else p.player end order by p.position
    ) into players
    from jsonb_array_elements(current_row.data->'players') with ordinality as p(player,position);
    next_data := jsonb_set(next_data,'{players}',players,false);
  end if;
  next_data := jsonb_set(next_data, '{foundry}', coalesce(next_data->'foundry','{}'::jsonb) ||
    jsonb_build_object('attendanceOperations', coalesce(next_data#>'{foundry,attendanceOperations}','{}'::jsonb) ||
      jsonb_build_object(p_operation,p_receipt)));

  insert into public.caroline_workspace_revisions
  values (current_row.id,current_row.revision,current_row.data,current_row.updated_at,current_row.updated_by);
  update public.caroline_workspaces set data=next_data, revision=revision+1, updated_at=now(), updated_by=left(p_actor,64)
    where id=current_row.id returning revision into p_revision;
  delete from public.caroline_workspace_revisions where workspace_id=current_row.id and revision<p_revision-5;
  return jsonb_build_object('revision',p_revision,'receipt',p_receipt);
end
$$;

revoke execute on function public.caroline_3573_attendance_snapshot(text,text,text,text) from public, anon, authenticated;
revoke execute on function public.caroline_3573_attendance_commit(bigint,text,text,jsonb,jsonb,text) from public, anon, authenticated;
grant execute on function public.caroline_3573_attendance_snapshot(text,text,text,text) to service_role;
grant execute on function public.caroline_3573_attendance_commit(bigint,text,text,jsonb,jsonb,text) to service_role;
