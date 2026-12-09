-- State 3573: RKG was renamed BAD (December 2026).
--
-- membership_3573.commit_verified_location keeps a leftPrimaryAt marker for
-- players who leave a priority alliance (72-hour follow-up checks). It
-- hard-codes the priority list, so without this change a verified BAD player
-- would be treated as a non-priority alliance member.
--
-- Behaviour change, and only this: 'BAD' joins the priority list. 'RKG' stays
-- in it as the former name, so a player still tagged RKG who is re-tagged BAD
-- is not recorded as having left a priority alliance. The signature, return
-- shape, privileges and everything else are identical to
-- 20261201011000_3573_verified_membership_usernames.sql.
--
-- Not applied automatically. Review, then apply with `supabase db push` or the
-- SQL editor. Rollback: re-run 20261201011000_3573_verified_membership_usernames.sql
-- (CREATE OR REPLACE restores the previous list).

-- Extend the verified membership writer without changing existing callers.
create or replace function membership_3573.commit_verified_location(
 p_fid text, p_state text, p_tag text, p_observed_at timestamptz,
 p_detected_at timestamptz, p_source text, p_expected_revision bigint, p_job_id bigint, p_lease_token uuid, p_username text
) returns table(applied boolean, new_revision bigint, outcome text)
language plpgsql security invoker set search_path=''
as $$
declare
 v_workspace record;
 v_players jsonb;
 v_player jsonb;
 v_new jsonb;
 v_index integer;
 v_old_state text;
 v_old_tag text;
 v_old_observed timestamptz;
 v_last_success timestamptz;
 v_manual timestamptz;
 v_history jsonb;
 v_event_key text;
 v_names jsonb;
 v_observations jsonb;
 v_profile_values jsonb;
 v_previous_username text;
begin
 if p_fid !~ '^[1-9][0-9]{3,14}$'
   or p_state !~ '^[1-9][0-9]*$'
   or p_tag is null or p_tag !~ '^[A-Za-z0-9_]{0,20}$'
   or p_observed_at is null or p_detected_at is null
   or p_observed_at > p_detected_at + interval '5 minutes'
   or p_observed_at < p_detected_at - interval '72 hours'
   or coalesce(length(p_source),0)<3 then
   raise exception 'Invalid or stale verified location evidence';
 end if;
 if not exists (select 1 from membership_3573.refresh_jobs where id=p_job_id and lease_token=p_lease_token and status='leased' and lease_until>=p_detected_at and job_kind='player_verify' and fid=p_fid for update) then raise exception 'Missing or expired worker lease'; end if;
 select w.data,w.revision into v_workspace
 from public.caroline_workspaces w where w.id='3573-leaders' for update;
 if not found then raise exception '3573 workspace missing'; end if;
 if v_workspace.revision<>p_expected_revision then
   return query select false,v_workspace.revision,'revision_conflict'::text;
   return;
 end if;
 v_players=v_workspace.data->'players';
 select (ordinality-1)::integer, value into v_index,v_player
 from jsonb_array_elements(v_players) with ordinality
 where btrim(value->>'fid')=p_fid;
 if (select count(*) from jsonb_array_elements(v_players) player where btrim(player->>'fid')=p_fid)>1 then
   return query select false,v_workspace.revision,'duplicate_fid'::text;
   return;
 end if;
 if v_index is null then
   return query select false,v_workspace.revision,'unknown_player'::text;
   return;
 end if;
 v_last_success=membership_3573.read_membership_timestamp(v_player->>'membershipLastSuccessfulAt');
 v_old_observed=coalesce(v_last_success,membership_3573.read_membership_timestamp(v_player->>'membershipObservedAt'));
 v_manual=membership_3573.read_membership_timestamp(v_player->>'manualMembershipAt');
 if (v_old_observed is not null and p_observed_at < v_old_observed)
    or (v_manual is not null and p_observed_at<=v_manual) then
   return query select false,v_workspace.revision,'older_observation'::text;
   return;
 end if;
 if v_last_success=p_observed_at then
   return query select false,v_workspace.revision,'already_verified'::text;
   return;
 end if;
 v_old_tag=coalesce(v_player->>'allianceTag','');
 v_old_state=case when v_player->>'membershipStatus'='transferred_out'
   then coalesce(nullif(v_player->>'transferDestinationState',''),'3573')
   else '3573' end;
 v_new=v_player||jsonb_build_object(
   'membershipObservedAt',p_observed_at,
   'membershipLastSuccessfulAt',p_observed_at,
   'membershipCheckedAt',p_observed_at,
   'membershipPersistedAt',p_detected_at);
 -- Apply a name only from the same verified identity and observation,
 -- keeping newer name evidence and preserving aliases.
 if p_username is not null and length(p_username) between 1 and 128 and btrim(p_username)<>''
   and p_observed_at >= greatest(
     coalesce(membership_3573.read_membership_timestamp(v_player->>'usernameVerifiedAt'),'-infinity'::timestamptz),
     coalesce(membership_3573.read_membership_timestamp(v_player#>>'{providerStats,capturedAt}'),'-infinity'::timestamptz))
 then
   v_previous_username=v_player->>'username';
   if p_username is distinct from v_previous_username then
     v_new=v_new||jsonb_build_object('username',p_username,'usernameVerifiedAt',p_observed_at);
     if coalesce(btrim(v_previous_username),'')<>'' then
       v_names=case when jsonb_typeof(v_player->'pastUsernames')='array' then v_player->'pastUsernames' else '[]'::jsonb end;
       if v_names->>-1 is distinct from v_previous_username then v_names=v_names||jsonb_build_array(v_previous_username); end if;
       v_observations=case when jsonb_typeof(v_player->'observationHistory')='array' then v_player->'observationHistory' else '[]'::jsonb end;
       select value->'values' into v_profile_values
       from jsonb_array_elements(v_observations) with ordinality as history(value,ord)
       where value->>'stream'='profile' and jsonb_typeof(value->'values')='object'
       order by ord desc limit 1;
       v_observations=(select coalesce(jsonb_agg(value order by ord),'[]'::jsonb) from (
         select value,ord from jsonb_array_elements(v_observations||jsonb_build_array(
           jsonb_build_object('id','3573:profile:verified-name:'||p_observed_at::text,
             'stateId','3573','stream','profile','observedAt',p_observed_at,'source','whiteoutstats',
             'values',coalesce(v_profile_values,'{}'::jsonb)||jsonb_build_object('username',p_username),
             'fields',jsonb_build_array('username'),'baseline',false,
             'changes',jsonb_build_array(jsonb_build_object('field','username','before',v_previous_username,'after',p_username)))))
           with ordinality as row(value,ord) order by ord desc limit 200
       ) recent);
       v_new=v_new||jsonb_build_object('pastUsernames',v_names,'observationHistory',v_observations);
     end if;
   end if;
 end if;
 if p_state='3573' then
   v_new=v_new||jsonb_build_object(
     'allianceTag',p_tag,'membershipStatus','active',
     'transferDestinationState',null,'transferDestinationAlliance',null,
     'transferredOutAt',null);
   -- Track recent departures from the priority alliances for 72-hour
   -- follow-up checks. Returning to a main alliance clears the marker.
   if p_tag in ('ARC','HOT','BAD','RKG','WAR','LUN') then
     v_new=v_new||jsonb_build_object('leftPrimaryAt',null);
   elsif v_old_tag in ('ARC','HOT','BAD','RKG','WAR','LUN') and v_old_tag<>p_tag then
     v_new=v_new||jsonb_build_object('leftPrimaryAt',p_detected_at);
   end if;
   if v_old_tag<>p_tag then
     v_history=case when jsonb_typeof(v_player->'allianceHistory')='array' then v_player->'allianceHistory' else '[]'::jsonb end;
     v_new=jsonb_set(v_new,'{allianceHistory}',
       (select coalesce(jsonb_agg(item order by ord),'[]'::jsonb) from
        (select item,ord from jsonb_array_elements(v_history||
         jsonb_build_array(jsonb_build_object('from',v_old_tag,'to',p_tag,'at',p_observed_at,'source','whiteoutstats'))) with ordinality t(item,ord)
         order by ord desc limit 20) recent));
     v_new=v_new||jsonb_build_object('lastKnownAlliance',v_old_tag);
   end if;
 else
   v_new=v_new||jsonb_build_object(
     'membershipStatus','transferred_out',
     'lastKnownAlliance',case when v_old_state='3573' then v_old_tag else coalesce(v_player->>'lastKnownAlliance',v_old_tag) end,
     'transferDestinationState',p_state,
     'transferDestinationAlliance',p_tag,
     'transferredOutAt',case when v_old_state='3573' then to_jsonb(p_detected_at) else coalesce(v_player->'transferredOutAt',to_jsonb(p_detected_at)) end);
 end if;
 update public.caroline_workspaces
 set data=jsonb_set(data,array['players',v_index::text],v_new),
     revision=revision+1,updated_at=p_detected_at,updated_by='membership-automation'
 where id='3573-leaders';
 if v_old_state<>p_state and (v_old_state='3573' or p_state='3573') then
   -- Only crossings of State 3573 are counted as transfers. Timestamp suffix
   -- distinguishes a later departure after the player returns to 3573.
   v_event_key='state:'||p_fid||':'||v_old_state||':'||p_state||':'||extract(epoch from p_observed_at)::bigint;
   insert into membership_3573.transfer_events
    (event_key,fid,username,direction,from_state,to_state,
     from_alliance,to_alliance,first_detected_at,last_verified_at,
     provider_observed_at,source,confidence)
   values(v_event_key,p_fid,v_player->>'username',
      case when p_state='3573' then 'in' else 'out' end,
      v_old_state,p_state,case when v_old_state<>'3573' then coalesce(v_player->>'transferDestinationAlliance',v_old_tag) else v_old_tag end,p_tag,p_detected_at,p_detected_at,
      p_observed_at,p_source,'confirmed')
   on conflict(event_key) do update set last_verified_at=excluded.last_verified_at;
 end if;
 return query select true,v_workspace.revision+1,
   case when v_old_state<>p_state then 'state_transfer'
        when v_old_tag<>p_tag then 'alliance_change'
        else 'verified_unchanged' end::text;
end $$;
revoke all on function membership_3573.commit_verified_location(text,text,text,timestamptz,timestamptz,text,bigint,bigint,uuid,text) from public,anon,authenticated;
grant execute on function membership_3573.commit_verified_location(text,text,text,timestamptz,timestamptz,text,bigint,bigint,uuid,text) to service_role;
