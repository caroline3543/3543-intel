-- Apply after reapplying 3573_membership_atomic_commit.sql and before enabling
-- the worker release. Only existing automatic WAR queue entries are adjusted.
begin;

update membership_3573.refresh_jobs job
set priority=5,
    due_at=case when attempts=0 and last_error is null
      then least(due_at,greatest(now(),coalesce(last_successful_at+interval '12 hours',now())))
      else due_at end
where job_key='roster:WAR' and job_kind='alliance_roster' and status='pending' and priority>5;

with roster as (
  select player,count(*) over(partition by btrim(player->>'fid')) as matching_profiles
  from public.caroline_workspaces w
  cross join lateral jsonb_array_elements(w.data->'players') player
  where w.id='3573-leaders'
), war_players as (
  select player->>'fid' as fid,
    membership_3573.read_membership_timestamp(player->>'membershipLastSuccessfulAt') as verified_at
  from roster
  where matching_profiles=1 and player->>'allianceTag'='WAR'
    and player->>'membershipStatus' is distinct from 'transferred_out'
    and player->>'fid' ~ '^[1-9][0-9]{3,14}$'
)
update membership_3573.refresh_jobs job
set priority=20,
    due_at=case when attempts=0 and last_error is null
      then least(due_at,greatest(now(),coalesce(player.verified_at+interval '12 hours',now())))
      else due_at end
from war_players player
where job.job_key='player:'||player.fid and job.fid=player.fid
  and job.job_kind='player_verify' and job.status='pending' and job.priority>20;

commit;
