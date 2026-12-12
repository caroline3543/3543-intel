set local lock_timeout='2s';
alter table public.caroline_workspaces alter column data set compression lz4;
alter table public.caroline_workspace_revisions alter column data set compression lz4;
CREATE OR REPLACE FUNCTION public.caroline_3573_workspace_commit_ack(p_revision bigint, p_data jsonb, p_writer text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare saved jsonb;
begin
  saved := public.caroline_workspace_commit(p_revision,p_data,p_writer);
  if not coalesce((saved->>'conflict')::boolean,false) and saved->'data' = p_data then
    return jsonb_build_object('confirmed',true,'revision',saved->'revision','updatedAt',saved->'updatedAt');
  end if;
  return saved;
end $function$
;
revoke all on function public.caroline_3573_workspace_commit_ack(bigint,jsonb,text) from public,anon,authenticated;
grant execute on function public.caroline_3573_workspace_commit_ack(bigint,jsonb,text) to service_role;
notify pgrst,'reload schema';