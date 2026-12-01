begin;

create schema if not exists caroline_sync;
revoke all on schema caroline_sync from public, anon, authenticated;
grant usage on schema caroline_sync to service_role;

create table caroline_sync.workspace_deltas (
  revision bigint primary key,
  patch jsonb not null,
  bytes integer not null
);
revoke all on caroline_sync.workspace_deltas from public, anon, authenticated;
grant select on caroline_sync.workspace_deltas to service_role;

-- Keep JSON null distinct from a removed key.
create function caroline_sync.object_patch(previous jsonb, current_value jsonb)
returns jsonb language sql immutable security invoker set search_path='' as $$
  select jsonb_build_object(
    'set', coalesce(jsonb_object_agg(key, next.value) filter (where next.key is not null), '{}'::jsonb),
    'remove', coalesce(jsonb_agg(key) filter (where next.key is null), '[]'::jsonb)
  )
  from jsonb_each(previous) prior
  full join jsonb_each(current_value) next using (key)
  where prior.value is distinct from next.value
$$;
revoke all on function caroline_sync.object_patch(jsonb,jsonb) from public, anon, authenticated;

-- Capture writes from every entry point, including the scheduler and attendance.
create function caroline_sync.record_workspace_delta()
returns trigger language plpgsql security definer set search_path='' as $$
declare
  patch jsonb;
  patch_bytes integer;
  old_order jsonb;
  new_order jsonb;
begin
  delete from caroline_sync.workspace_deltas where revision <= new.revision-64 or revision >= new.revision;
  if new.revision <> old.revision+1
    or jsonb_typeof(old.data->'players') is distinct from 'array'
    or jsonb_typeof(new.data->'players') is distinct from 'array' then
    return new;
  end if;

  with prior as materialized (
    select player->>'id' as id, player, position
    from jsonb_array_elements(old.data->'players') with ordinality as p(player, position)
  ), next as materialized (
    select player->>'id' as id, player, position
    from jsonb_array_elements(new.data->'players') with ordinality as p(player, position)
  ), changed as (
    select id, case
      when next.id is null then jsonb_build_object('id', id, 'deleted', true)
      else caroline_sync.object_patch(coalesce(prior.player,'{}'::jsonb), next.player)
        || jsonb_build_object('id', id)
    end as player_patch
    from prior full join next using (id)
    where prior.player is distinct from next.player
  )
  select jsonb_build_object(
    'workspace', caroline_sync.object_patch(old.data-'players',new.data-'players'),
    'players', coalesce((select jsonb_agg(player_patch) from changed), '[]'::jsonb)
  ),
  (select jsonb_agg(id order by position) from prior),
  (select jsonb_agg(id order by position) from next)
  into patch, old_order, new_order;

  if old_order is distinct from new_order then
    patch := patch || jsonb_build_object('order',coalesce(new_order,'[]'::jsonb));
  end if;
  patch_bytes := octet_length(patch::text);
  if patch_bytes <= 524288 then
    insert into caroline_sync.workspace_deltas values (new.revision, patch, patch_bytes);
  end if;
  return new;
end $$;
revoke all on function caroline_sync.record_workspace_delta() from public, anon, authenticated;

create trigger caroline_3573_workspace_delta
after update of revision on public.caroline_workspaces
for each row when (old.revision is distinct from new.revision)
execute function caroline_sync.record_workspace_delta();

-- An incomplete range returns NULL so the caller can fetch a full snapshot.
-- Both the current revision and its range come from the same statement snapshot.
create function public.caroline_3573_workspace_delta(p_since bigint)
returns jsonb language sql stable security invoker set search_path='' as $$
  select case
    when w.revision = p_since then jsonb_build_object(
      'unchanged',true,'revision',w.revision,'updatedAt',w.updated_at
    )
    when w.revision > p_since and d.count = w.revision-p_since and d.bytes <= 524288
      then jsonb_build_object('fromRevision',p_since,'revision',w.revision,
        'updatedAt',w.updated_at,'deltas',d.patches)
  end
  from public.caroline_workspaces w
  cross join lateral (
    select count(*) as count,sum(bytes) as bytes,jsonb_agg(patch order by revision) as patches
    from caroline_sync.workspace_deltas
    where revision > p_since and revision <= w.revision
  ) d
  where w.id='3573-leaders' and w.data is not null
    and p_since >= 0 and p_since >= w.revision-64
$$;
revoke all on function public.caroline_3573_workspace_delta(bigint) from public, anon, authenticated;
grant execute on function public.caroline_3573_workspace_delta(bigint) to service_role;

create function public.caroline_3573_workspace_commit_ack(
  p_revision bigint, p_data jsonb, p_writer text
) returns jsonb language plpgsql security invoker set search_path='' as $$
declare saved jsonb;
begin
  saved := public.caroline_workspace_commit(p_revision,p_data,p_writer);
  if not coalesce((saved->>'conflict')::boolean,false) and saved->'data' = p_data then
    return (saved-'data') || '{"confirmed":true}'::jsonb;
  end if;
  return saved;
end $$;
revoke all on function public.caroline_3573_workspace_commit_ack(bigint,jsonb,text) from public, anon, authenticated;
grant execute on function public.caroline_3573_workspace_commit_ack(bigint,jsonb,text) to service_role;

commit;
