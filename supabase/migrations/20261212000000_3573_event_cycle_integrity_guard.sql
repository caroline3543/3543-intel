-- State 3573 Reusable Event Planners V3: event-cycle integrity guard.
-- Additive and backwards compatible: no table, column or row is changed or removed.
-- The guard rejects a workspace write only when it INTRODUCES a violation that the previous row did not
-- already have, so existing data (and legacy rows without cycles) keep saving exactly as before.
--
-- Violations it recognises (all inside data->'foundry'):
--   duplicate-cycle:<kind>:<date>:<ordinal>   two stored cycles share one natural key
--   unknown-cycle:<slot>                      a planner points at a cycleId that is not stored
--   duplicate-occurrence:<occurrenceId>       two current planners share one occurrence id
--
-- ROLLBACK (no data impact):
--   drop trigger if exists caroline_3573_event_cycle_guard on public.caroline_workspaces;
--   drop function if exists public.caroline_3573_event_cycle_guard();
--   drop function if exists public.caroline_3573_event_cycle_violations(jsonb);

create or replace function public.caroline_3573_event_cycle_violations(foundry jsonb)
returns text[]
language sql
immutable
set search_path = ''
as $$
  with cycles as (
    select c.key as id, c.value->>'kind' as kind, c.value->>'date' as date, coalesce(c.value->>'ordinal','1') as ordinal
    from jsonb_each(case when jsonb_typeof(foundry->'eventCycles') = 'object' then foundry->'eventCycles' else '{}'::jsonb end) c
  ), plans as (
    select p.key as slot, p.value->>'cycleId' as cycle_id, p.value->>'occurrenceId' as occurrence_id
    from jsonb_each(case when jsonb_typeof(foundry->'eventPlans') = 'object' then foundry->'eventPlans' else '{}'::jsonb end) p
  )
  select coalesce(array_agg(v order by v), '{}'::text[]) from (
    select 'duplicate-cycle:' || kind || ':' || date || ':' || ordinal as v from cycles group by kind, date, ordinal having count(*) > 1
    union all
    select 'unknown-cycle:' || slot from plans where cycle_id is not null and cycle_id not in (select id from cycles)
    union all
    select 'duplicate-occurrence:' || occurrence_id from plans where occurrence_id is not null group by occurrence_id having count(*) > 1
  ) found;
$$;

create or replace function public.caroline_3573_event_cycle_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
declare introduced text[];
begin
  if new.id is distinct from '3573-leaders' or new.data is null then return new; end if;
  select coalesce(array_agg(v), '{}') into introduced
  from unnest(public.caroline_3573_event_cycle_violations(new.data->'foundry')) v
  where v <> all (public.caroline_3573_event_cycle_violations(coalesce(old.data->'foundry','{}'::jsonb)));
  if array_length(introduced, 1) > 0 then
    raise exception 'Event cycle integrity: %', array_to_string(introduced, ', ') using errcode = '23514';
  end if;
  return new;
end $$;

drop trigger if exists caroline_3573_event_cycle_guard on public.caroline_workspaces;
create trigger caroline_3573_event_cycle_guard
  before update on public.caroline_workspaces
  for each row execute function public.caroline_3573_event_cycle_guard();

revoke all on function public.caroline_3573_event_cycle_violations(jsonb) from public;
revoke all on function public.caroline_3573_event_cycle_guard() from public;
