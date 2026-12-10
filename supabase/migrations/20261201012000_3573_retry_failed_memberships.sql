-- Reuse the existing worker and manual queue while reserving provider credits
-- for failed records. No new job can overlap an existing manual run.
create or replace function public.caroline_3573_retry_failed_memberships()
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  old_run membership_3573.manual_refresh_runs;
  new_id uuid;
  failed_fids text[];
begin
  perform pg_advisory_xact_lock(3573,71);
  select * into old_run from membership_3573.manual_refresh_runs order by created_at desc limit 1;
  if old_run.completed_at is null then return public.caroline_3573_manual_refresh(false); end if;
  select array_agg(job.fid) into failed_fids
  from membership_3573.refresh_jobs job
  where job.manual_run_id=old_run.id and job.status='cancelled'
    and job.manual_outcome is distinct from 'missing_membership';
  if coalesce(cardinality(failed_fids),0)=0 then return public.caroline_3573_manual_refresh(false); end if;
  insert into membership_3573.manual_refresh_runs(invalid_fids,duplicate_profiles) values(0,0) returning id into new_id;
  insert into membership_3573.refresh_jobs(job_key,job_kind,fid,priority,due_at,manual_run_id)
  select 'manual:'||new_id::text||':'||fid,'player_verify',fid,15,
    greatest(now(),old_run.completed_at+interval '15 seconds'),new_id
  from unnest(failed_fids) fid;
  return public.caroline_3573_manual_refresh(false);
end;
$$;
revoke all on function public.caroline_3573_retry_failed_memberships() from public, anon, authenticated;
grant execute on function public.caroline_3573_retry_failed_memberships() to service_role;
