// Issues the receive-only Realtime session for State 3573 leaders. It is deliberately separate from the
// workspace function: it can never read or write workspace data, and a fault here cannot affect saving.
// Callers prove access with the same site key as the workspace function (only its hash is stored here).
import {createClient} from 'https://esm.sh/@supabase/supabase-js@2';
import {realtimeSession} from '../caroline3573-workspace/realtimeSession.ts';
const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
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
  if(input.action!=='realtime-session')return reply({error:'Invalid request'},400);
  const url=Deno.env.get('SUPABASE_URL')!;
  const db=createClient(url,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}});
  const anon=createClient(url,Deno.env.get('SUPABASE_ANON_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}});
  return reply(await realtimeSession(db,anon));
 }catch(error){console.error('realtime-session',error?.message);return reply({error:'Live updates are not available.',code:'realtime_unavailable'},503);}
});
