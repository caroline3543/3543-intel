-- Apply caroline_shared_workspace.sql and the attendance migration before running.
begin;
do $$
declare
  slot text := '["foundry","HOT",1]';
  op text := 'attendance-test';
  fixture jsonb;
  snapshot jsonb;
  response jsonb;
  committed jsonb;
  record jsonb := '{"kind":"foundry","alliance":"HOT","legion":1,"role":"join"}';
  receipt jsonb;
begin
  fixture := jsonb_build_object(
    'settings',jsonb_build_object('stateId','3573'),
    'players',jsonb_build_array(
      jsonb_build_object('id','one','profile',repeat('large profile ',500000),'plannerAttendance',jsonb_build_object(slot,record,'past',record)),
      jsonb_build_object('id','two','profile','unchanged')
    ),
    'foundry',jsonb_build_object('eventPlans',jsonb_build_object(slot,jsonb_build_object('occurrenceId',slot,'date','2026-01-01','time','12:00','teams',jsonb_build_object('one','Blue'))))
  );
  update public.caroline_workspaces set data=fixture,revision=40 where id='3573-leaders';
  snapshot := public.caroline_3573_attendance_snapshot(slot,slot,op,null);
  if snapshot->>'revision' <> '40' or octet_length(snapshot::text)>1000
     or jsonb_array_length(snapshot#>'{data,players}')<>1 then raise exception 'Projection is incorrect'; end if;

  receipt := jsonb_build_object('occurrenceId',slot,'actor','organiser','changed',1);
  response := public.caroline_3573_attendance_commit(39,slot,op,'{}',receipt,'organiser');
  if response is distinct from '{"conflict":true}'::jsonb then raise exception 'Stale revision was accepted'; end if;
  response := public.caroline_3573_attendance_commit(40,slot,op,jsonb_build_object('one',record ||
    jsonb_build_object('attendanceEdit',op,'result','attended')),receipt,'organiser');
  if response->>'revision' <> '41' or response->'receipt' is distinct from receipt then raise exception 'Save receipt is incorrect'; end if;

  select data into committed from public.caroline_workspaces where id='3573-leaders';
  if committed#>array['players','0','plannerAttendance',slot] is distinct from
     record || jsonb_build_object('attendanceEdit',op,'result','attended')
     or committed#>'{players,0,plannerAttendance,past}' is distinct from record
     or committed#>'{players,0,profile}' is distinct from fixture#>'{players,0,profile}'
     or committed#>'{players,1}' is distinct from fixture#>'{players,1}'
     or committed#>'{foundry,eventPlans}' is distinct from fixture#>'{foundry,eventPlans}' then
    raise exception 'Save changed data outside the attendance operation';
  end if;
  snapshot := public.caroline_3573_attendance_snapshot(slot,slot,'undo',op);
  if snapshot#>array['data','foundry','attendanceOperations',op] is distinct from receipt then raise exception 'Undo receipt unavailable'; end if;
  if has_function_privilege('anon','public.caroline_3573_attendance_commit(bigint,text,text,jsonb,jsonb,text)','execute')
     or has_function_privilege('authenticated','public.caroline_3573_attendance_snapshot(text,text,text,text)','execute') then
    raise exception 'Unexpected attendance function grant';
  end if;
end
$$;
rollback;
