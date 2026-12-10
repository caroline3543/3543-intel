import {rallyPlayerIds} from '../../../src/services/castleRally.js';
import {createClient} from 'https://esm.sh/@supabase/supabase-js@2';
import {validateWorkspace} from './workspace.js';
import {realtimeSession} from './realtimeSession.ts';
import {sameWorkspaceValue} from '../../../roster-site/shared/workspace.js';
import {attributionIdentity,ORGANISER_COMMIT_ACTION,stampEventPlans} from '../../../roster-site/shared/organiserAttribution.js';
import {commitCastleOperation} from '../../../roster-site/server/castleOperation.js';
import {commitPriorityRefresh} from '../../../roster-site/server/priorityRosterRefresh.js';
const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
function snapshotReply(body:unknown,status:number,compression:unknown,kind:string) {
 if(compression!=='gzip')return reply(body,status);
 const json = JSON.stringify(body);
 if(json.length<32768)return new Response(json,{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
 const payload = new Blob([json]);
 console.info(JSON.stringify({event:'workspace_transfer_size',kind,serializedBytes:payload.size}));
 const stream = payload.stream().pipeThrough(new CompressionStream('gzip'));
 return new Response(stream,{status,headers:{
  'Content-Type':'application/json','Content-Encoding':'gzip','Cache-Control':'no-store'
 }});
}
Deno.serve(async req=>{
 if(req.method!=='POST')return reply({error:'Method not allowed'},405);
 const token=req.headers.get('x-caroline-site-key')||'';
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token));
 const hash=Array.from(new Uint8Array(digest)).map(v=>v.toString(16).padStart(2,'0')).join('');
 const expectedHash=Deno.env.get('CAROLINE3573_SITE_KEY_HASH')||'6a1e9094f4daa0772a0651b0ae239fa1db314a3c9b631c498c10394f63712ade';
 if(token.length<32||hash!==expectedHash)return reply({error:'Site access required'},401);
 try{
  const input=await req.json();
  if(input.workspaceId!=='3573-leaders'||input.role!=='leader')return reply({error:'Leader workspace access required'},403);
  const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}});
  if(input.action==='realtime-session'){
   const anon=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_ANON_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}});
   try{return reply(await realtimeSession(db,anon));}
   catch{return reply({error:'Live updates are not available.',code:'realtime_unavailable'},503);}
  }
  if(input.action==='player-sheet-snapshot'){
   const {data,error}=await db.rpc('caroline_3573_player_sheet_snapshot');
   if(error)throw error;
   return snapshotReply(data,200,input.responseCompression,'player-sheet-snapshot');
  }
  if(input.action==='player-sheet-commit'){
   if(!Number.isSafeInteger(input.revision)||input.revision<0||!input.changes||typeof input.changes!=='object')
    return reply({error:'Invalid spreadsheet changes'},400);
   const {data,error}=await db.rpc('caroline_3573_player_sheet_commit',{
    expected_revision:input.revision,changes:input.changes,writer:typeof input.actor==='string'?input.actor:'spreadsheet-sync'
   });
   if(error)throw error;
   return reply(data,data.conflict?409:200);
  }
  if(input.action==='workspace-operation-lease'){
   if(!['acquire','release'].includes(input.operation)||!['player-sheet','priority-rosters'].includes(input.scope)||typeof input.leaseId!=='string'||
      !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(input.leaseId)){
    return reply({error:'Invalid spreadsheet request'},400);
   }
   const {data,error}=await db.rpc('caroline_3573_player_sheet_lease',{operation:input.operation,lease_id:input.leaseId,scope:input.scope});
   if(error)throw error;
   return reply({acquired:data===true});
  }
  if(input.action==='castle-availability'){
   const actor=typeof input.actor==='string'?input.actor:'leader';
   let unavailable=false;
   async function castleRpc(name:string,args:Record<string,unknown>){
    const {data,error}=await db.rpc(name,args);
    if(error){
     unavailable=['PGRST202','42883'].includes(error.code);
     throw error;
    }
    return data;
   }
   try{
    const {status,...result}=await commitCastleOperation(input.operation,actor,
     ()=>castleRpc('caroline_3573_castle_batch_snapshot',{
      p_players:input.operation.type==='rally' ? rallyPlayerIds(input.operation.plan) : input.operation.type==='batch'
       ? input.operation.changes.map((change:{player:string})=>change.player)
       : input.operation.player ? [input.operation.player] : [],
     }),
     (revision:number,data:{settings:{castleAvailability:{active:string,battles:Record<string,unknown>}}})=>{
      const {active,battles}=data.settings.castleAvailability;
      return castleRpc('caroline_3573_castle_commit',{
       p_revision:revision,p_active:active,p_battle:battles[active],p_actor:actor
      });
     });
    return reply(result,status);
   }catch{
    if(unavailable)return reply({code:'castle_patch_unavailable'},501);
    return reply({error:'Availability could not be confirmed. Retry the same change.'},503);
   }
  }
  if(input.action==='membership-refresh'){
   if(typeof input.start!=='boolean')return reply({error:'Invalid refresh request'},400);
   if(input.start&&Deno.env.get('MEMBERSHIP_3573_ENABLED')!=='true')return reply({error:'Membership refresh is disabled'},503);
   const {data,error}=input.start&&input.retryFailed===true?await db.rpc('caroline_3573_retry_failed_memberships'):await db.rpc('caroline_3573_manual_refresh',{p_start:input.start});
   if(error)throw error;
   return reply({refresh:data});
  }
  if(input.action==='priority-roster-refresh'){
   if(!Number.isSafeInteger(input.revision)||input.revision<0||
      !Array.isArray(input.missing)||input.missing.some((fid:unknown)=>typeof fid!=='string'||!/^[1-9]\d{3,14}$/.test(fid))){
    return reply({error:'Invalid priority refresh request'},400);
   }
   const missing=Deno.env.get('MEMBERSHIP_3573_ENABLED')==='true'?input.missing:[];
   const {data,error}=await db.rpc('caroline_3573_commit_priority_refresh',{
    p_revision:input.revision,p_workspace:validateWorkspace(input.data),p_missing:missing,
    p_actor:typeof input.actor==='string'?input.actor:'priority-roster-refresh'
   });
   if(error)throw error;
   return snapshotReply(data,data.conflict?409:200,input.responseCompression,'priority-refresh');
  }
  if(input.action==='priority-roster-apply'){
   if(!input.snapshots || typeof input.snapshots!=='object' || Array.isArray(input.snapshots))
    return reply({error:'Invalid alliance snapshots.'},400);
   async function read(){
    const {data,error}=await db.from('caroline_workspaces').select('data,revision').eq('id','3573-leaders').single();
    if(error)throw error;
    return data;
   }
   try{
    const membershipEnabled=Deno.env.get('MEMBERSHIP_3573_ENABLED')==='true';
    const {status,...result}=await commitPriorityRefresh(await read(),new Map(Object.entries(input.snapshots)),read,
     async (revision:number,workspace:unknown,missing:string[])=>{
      const {data,error}=await db.rpc('caroline_3573_commit_priority_refresh',{
       p_revision:revision,p_workspace:validateWorkspace(workspace),p_missing:membershipEnabled?missing:[],
       p_actor:typeof input.actor==='string'?input.actor:'priority-roster-refresh'
      });
      if(error)throw error;
      return data;
     },(tags:string[])=>console.warn(JSON.stringify({event:'priority_roster_refresh_incomplete',unavailable:tags})));
    return reply(result,status);
   }catch{
    return reply({error:'The alliance lists could not be saved. Please try again.'},502);
   }
  }
  if(input.action==='transfers'){
   // Read-only, service-role RPC. The site server authenticates the leader session.
   const beforeId=input.beforeId??null;
   if(beforeId!==null&&!/^[1-9]\d{0,18}$/.test(String(beforeId)))return reply({error:'Invalid transfer cursor'},400);
   const {data,error}=await db.rpc('caroline_3573_transfer_feed',{p_limit:500,p_before_id:beforeId});
   if(error)throw error;
   const events=data||[];
   return reply({events,nextCursor:events.length===500?String(events.at(-1).id):null});
  }
  if(input.action==='attendance-snapshot'){
   const {data,error}=await db.rpc('caroline_3573_attendance_snapshot',{
    p_slot:input.slot,p_occurrence:input.occurrence,p_operation:input.operation,p_bulk:input.bulk??null
   });
   if(error)throw error;
   return data?reply(data):reply({error:'Shared workspace is unavailable'},503);
  }
  if(input.action==='attendance-commit'){
   const {data,error}=await db.rpc('caroline_3573_attendance_commit',{
    p_revision:input.revision,p_occurrence:input.occurrence,p_operation:input.operation,
    p_records:input.records,p_receipt:input.receipt,p_actor:input.actor
   });
   if(error){
    if(error.code==='57014')return reply({error:'Attendance storage timed out. Retry the same save.'},503);
    throw error;
   }
   return reply(data,data.conflict?409:200);
  }
  if(input.action==='read'){
   if(input.priorityMode===1){
    const {data,error}=await db.from('caroline_workspaces').select('revision')
     .eq('id','3573-leaders').not('data','is',null).maybeSingle();
    if(error)throw error;
    return data?reply({priorityApply:true}):reply({error:'The shared roster is unavailable.'},503);
   }
   if(Number.isSafeInteger(input.since)&&input.since>=0){
    if(input.deltaVersion===1){
     const {data:delta,error:deltaError}=await db.rpc('caroline_3573_workspace_delta',{p_since:input.since});
     if(deltaError && !['PGRST202','42883'].includes(deltaError.code))throw deltaError;
     if(delta)return snapshotReply(delta,200,input.responseCompression,'delta');
    }
    const {data:version,error:versionError}=await db.from('caroline_workspaces')
     .select('revision,updated_at').eq('id','3573-leaders').eq('revision',input.since).not('data','is',null).maybeSingle();
    if(versionError)throw versionError;
    if(version)return reply({unchanged:true,revision:version.revision,updatedAt:version.updated_at});
   }
   const {data,error}=await db.from('caroline_workspaces').select('data,revision,updated_at').eq('id','3573-leaders').single();
   if(error)throw error;
   if(input.since===data.revision&&data.data!=null)return reply({unchanged:true,revision:data.revision,updatedAt:data.updated_at});
   return snapshotReply({data:data.data,revision:data.revision,updatedAt:data.updated_at,role:'leader'},200,input.responseCompression,'snapshot');
  }
  if(!['commit',ORGANISER_COMMIT_ACTION].includes(input.action)||!Number.isSafeInteger(input.revision)||input.revision<0)return reply({error:'Invalid save request'},400);
  validateWorkspace(input.data);
  const writer=typeof input.actor==='string'?input.actor:'leader';
  // Always preserve server-owned attribution, including legacy sessions without a name.
  {
   const {data:current,error:readError}=await db.from('caroline_workspaces').select('data,revision,updated_at').eq('id','3573-leaders').single();
   if(readError)throw readError;
   if(current.revision!==input.revision)return snapshotReply({conflict:true,data:current.data,revision:current.revision,updatedAt:current.updated_at},409,input.responseCompression,'conflict');
   const identity=attributionIdentity({...input.organiserIdentity,actor:writer},current.data?.players||[]);
   const stamped=validateWorkspace(stampEventPlans(current.data,input.data,identity));
   // Preserve compact acknowledgements when attribution did not change the submitted snapshot.
   if(!sameWorkspaceValue(stamped,input.data))input.commitAck=0;
   input.data=stamped;
  }
  if(input.commitAck===1){
   const {data:ack,error:ackError}=await db.rpc('caroline_3573_workspace_commit_ack',{
    p_revision:input.revision,p_data:input.data,p_writer:writer
   });
   if(!ackError)return snapshotReply(ack,ack.conflict?409:200,input.responseCompression,'save');
   if(!['PGRST202','42883'].includes(ackError.code))throw ackError;
  }
  const {data,error}=await db.rpc('caroline_workspace_commit',{expected_revision:input.revision,new_data:input.data,writer});
  if(error)throw error;return snapshotReply(data,data.conflict?409:200,input.responseCompression,'save');
 }catch(error){
  // Name the failing step without logging workspace content, so rejected saves can be diagnosed.
  console.error(JSON.stringify({event:'workspace_request_failed',message:String((error as {message?:unknown})?.message??error).slice(0,200),code:(error as {code?:unknown})?.code??null}));
  return reply({error:'Unable to read or save shared data. Check the workspace and retry.'},400);
 }
});
