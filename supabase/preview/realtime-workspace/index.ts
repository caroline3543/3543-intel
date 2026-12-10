// Minimal stand-in for the caroline3573-workspace function, for the isolated realtime preview project only.
// It serves the read, delta, commit and realtime-session actions the leader site uses for live sync.
// The production function (supabase/functions/caroline3573-workspace) contains the same paths plus the
// spreadsheet, castle, attendance and membership actions that need repository modules.
import {createClient} from 'https://esm.sh/@supabase/supabase-js@2';
import {validateWorkspace} from './workspace.js';
import {realtimeSession} from './realtimeSession.ts';
const SITE_KEY_HASH='3545825a100c4df460f2204ee420a2745c9c0ed1e7e662ef51ae62637ac24ec3';
const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
Deno.serve(async req=>{
 if(req.method!=='POST')return reply({error:'Method not allowed'},405);
 const token=req.headers.get('x-caroline-site-key')||'';
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token));
 const hash=Array.from(new Uint8Array(digest)).map(v=>v.toString(16).padStart(2,'0')).join('');
 if(token.length<32||hash!==SITE_KEY_HASH)return reply({error:'Site access required'},401);
 try{
  const input=await req.json();
  if(input.workspaceId!=='3573-leaders'||input.role!=='leader')return reply({error:'Leader workspace access required'},403);
  const url=Deno.env.get('SUPABASE_URL')!;
  const db=createClient(url,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}});
  if(input.action==='realtime-session'){
   const anon=createClient(url,Deno.env.get('SUPABASE_ANON_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}});
   try{return reply(await realtimeSession(db,anon));}
   catch(error){console.error('realtime-session',error?.message);return reply({error:'Live updates are not available.',code:'realtime_unavailable'},503);}
  }
  if(input.action==='read'){
   if(Number.isSafeInteger(input.since)&&input.since>=0){
    if(input.deltaVersion===1){
     const {data:delta,error}=await db.rpc('caroline_3573_workspace_delta',{p_since:input.since});
     if(error)throw error;
     if(delta)return reply(delta);
    }
    const {data:version,error}=await db.from('caroline_workspaces').select('revision,updated_at').eq('id','3573-leaders').eq('revision',input.since).not('data','is',null).maybeSingle();
    if(error)throw error;
    if(version)return reply({unchanged:true,revision:version.revision,updatedAt:version.updated_at});
   }
   const {data,error}=await db.from('caroline_workspaces').select('data,revision,updated_at').eq('id','3573-leaders').single();
   if(error)throw error;
   return reply({data:data.data,revision:data.revision,updatedAt:data.updated_at,role:'leader'});
  }
  if(input.action==='commit'&&Number.isSafeInteger(input.revision)&&input.revision>=0){
   validateWorkspace(input.data);
   const writer=typeof input.actor==='string'?input.actor:'leader';
   if(input.commitAck===1){
    const {data,error}=await db.rpc('caroline_3573_workspace_commit_ack',{p_revision:input.revision,p_data:input.data,p_writer:writer});
    if(error)throw error;
    return reply(data,data.conflict?409:200);
   }
   const {data,error}=await db.rpc('caroline_workspace_commit',{expected_revision:input.revision,new_data:input.data,writer});
   if(error)throw error;
   return reply(data,data.conflict?409:200);
  }
  return reply({error:'Invalid request'},400);
 }catch(error){console.error('workspace',error?.message);return reply({error:'Unable to read or save shared data.'},400);}
});
