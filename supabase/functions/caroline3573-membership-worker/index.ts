// STAGED ONLY. Private scheduled worker; no public or browser access.
// Requires DATABASE_URL, WHITEOUTSTATS_API_KEY, MEMBERSHIP_3573_CRON_SECRET
// and explicit MEMBERSHIP_3573_ENABLED=true after production approval.
import {reserveSharedProviderCredits} from "../../../src/services/sharedProviderBudget.js";
import postgres from "npm:postgres@3.4.7";
import {createMembershipWorker} from "../../../src/services/automaticMembershipWorker.js";
import {createManualMembershipStore,processManualMembershipBatch} from "../../../src/services/manualMembershipRefresh.js";
import {createMembershipQueueAdapter} from "../../../src/services/automaticMembershipQueueAdapter.js";
import {verifiedAllianceRoster,verifiedPlayerLocation,verifiedProviderUsage} from "../../../src/services/verifiedPlayerLocation.js";

const sharedGuard=async(credits:number)=>{
 if(Deno.env.get("SHARED_PROVIDER_BUDGET_ENABLED")!=="1")return;
 if(!await reserveSharedProviderCredits({credits,env:{KV_REST_API_URL:Deno.env.get("KV_REST_API_URL"),KV_REST_API_TOKEN:Deno.env.get("KV_REST_API_TOKEN")}}))throw Error("Shared provider allowance exhausted");
};
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{
 status,headers:{"content-type":"application/json","cache-control":"no-store"}
});
async function authenticated(req:Request){
 const secret=Deno.env.get("MEMBERSHIP_3573_CRON_SECRET")||"";
 const received=(req.headers.get("authorization")||"").replace(/^Bearer /,"");
 if(secret.length<32||received.length!==secret.length)return false;
 const digest=async(s:string)=>new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s)));
 const [a,b]=await Promise.all([digest(secret),digest(received)]);
 let mismatch=0;for(let i=0;i<a.length;i++)mismatch|=a[i]^b[i];
 return mismatch===0;
}
// Fixed vocabulary only. The raw message may include a database host or user.
const safeReason=(error:unknown)=>{
 const message=error instanceof Error?error.message:"";
 const http=/^Provider HTTP (\d{3})$/.exec(message);
 if(http)return "provider_http_"+http[1];
 if(message==="Shared provider allowance exhausted")return "shared_guard_exhausted";
 if(message==="API protection unavailable")return "shared_guard_unavailable";
 if(message==="Unverified provider usage response")return "provider_usage_schema";
 if(error instanceof Error&&(error.name==="TimeoutError"||error.name==="AbortError"))return "provider_timeout";
 if(error instanceof TypeError)return "network";
 return "other";
};
Deno.serve(async(req)=>{
 if(req.method!=="POST")return json({error:"Method not allowed"},405);
 if(!await authenticated(req))return json({error:"Unauthorized"},401);
 // Authenticated read-only provider diagnostics, usable before enabling writes.
 // Returns only response-shape evidence, never player data or API credentials.
 let input:any={};
 try{input=await req.json();}catch{return json({error:"Invalid JSON"},400);}
 if(input?.mode==="probe"){
  const apiKey=Deno.env.get("WHITEOUTSTATS_API_KEY")||"";
  if(!/^wos_[\x21-\x7e]+$/.test(apiKey))return json({error:"Provider key unavailable"},503);
  const fid=String(input.fid||"");
  if(!/^[1-9]\d{3,14}$/.test(fid))return json({error:"A valid test FID is required"},400);
  try{
   const headers={Authorization:"Bearer "+apiKey,Accept:"application/json"};
   await sharedGuard(2);
   const [usageRes,playerRes]=await Promise.all([
    fetch("https://api.whiteoutstats.com/v1/usage",{headers,signal:AbortSignal.timeout(15000)}),
    fetch("https://api.whiteoutstats.com/v1/players/"+fid+"?include=base",{headers,signal:AbortSignal.timeout(15000)})
   ]);
   const [usage,player]=await Promise.all([usageRes.json(),playerRes.json()]);
   const body=player?.data??player;
   const base=body?.player;
   const at=base?.cached_at??body?.cached_at??body?.meta?.cached_at??null;
   const evidence={
    providerUsageHttp:usageRes.status,providerPlayerHttp:playerRes.status,
    usageKeys:Object.keys(usage?.data??usage??{}).slice(0,20),
    playerKeys:Object.keys(body??{}).slice(0,20),
    hasFreshBoolean:typeof body?.fresh==="boolean",fresh:body?.fresh===true,
    hasCachedAt:at!==null,cacheAgeMinutes:at?Math.round((Date.now()-Date.parse(at))/60000):null,
    hasExplicitAlliance:base!=null&&Object.hasOwn(base,"alliance"),
    hasState:base?.kid!=null,hasPlayerId:base?.chief_id!=null||base?.fid!=null
   };
   const tag=String(input.tag||"");
   if(tag){
    if(!/^[A-Za-z0-9_]{1,16}$/.test(tag))return json({error:"Invalid test alliance tag"},400);
    await sharedGuard(1);
    const allianceRes=await fetch("https://api.whiteoutstats.com/v1/alliances/3573/"+encodeURIComponent(tag)+"?include=info,roster",{headers,signal:AbortSignal.timeout(15000)});
    const alliancePayload=await allianceRes.json();
    const alliance=alliancePayload?.data??alliancePayload;
    Object.assign(evidence,{
     rosterHttp:allianceRes.status,rosterKeys:Object.keys(alliance??{}).slice(0,20),
     rosterHasFreshBoolean:typeof alliance?.fresh==="boolean",
     rosterCount:alliance?.member_count??null,
     rosterHasMembersArray:Array.isArray(alliance?.members),
     rosterHasRosterArray:Array.isArray(alliance?.roster),
     rosterHasCachedAt:alliance?.cached_at!=null
    });
   }
   return json({status:"diagnostic",evidence});
  }catch{return json({error:"Provider diagnostic unavailable"},502);}
 }
 if(input?.mode!=="tick"&&input?.mode!=="readiness")return json({error:"Unsupported worker mode"},400);
 const writesEnabled=Deno.env.get("MEMBERSHIP_3573_ENABLED")==="true";
 if(input.mode==="tick"&&!writesEnabled)return json({status:"disabled"});
 const connection=Deno.env.get("DATABASE_URL")||"";
 const apiKey=Deno.env.get("WHITEOUTSTATS_API_KEY")||"";
 if(!connection||!/^wos_[\x21-\x7e]+$/.test(apiKey))
  return json({error:"Worker database or provider configuration unavailable"},503);
 const sql=postgres(connection,{max:2,prepare:false,connect_timeout:10,idle_timeout:5});
 const query=async(statement:string,params:any[]=[])=>Array.from(await sql.unsafe(statement,params));
 const store=createMembershipQueueAdapter({
  query,enabled:async()=>Deno.env.get("MEMBERSHIP_3573_ENABLED")==="true"
 });
 const upstream=async(path:string)=>{
  await sharedGuard(1);
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),20000);
  try{
   const response=await fetch("https://api.whiteoutstats.com/v1"+path,{
    headers:{Authorization:"Bearer "+apiKey,Accept:"application/json"},
    signal:controller.signal
   });
   if(!response.ok)throw Error("Provider HTTP "+response.status);
   return await response.json();
  }finally{clearTimeout(timer);}
 };
 const api={
  usage:async()=>verifiedProviderUsage(await upstream("/usage")),
  verifyBatch:async(fids:string[])=>{
   if(fids.length<1||fids.length>20||fids.some(fid=>!/^[1-9]\d{3,14}$/.test(fid)))throw Error("Invalid batch");
   const url=new URL("https://api.whiteoutstats.com/v1/players");
   url.search=new URLSearchParams({ids:fids.join(","),include:"base",wait:"5",max_age:"3600"}).toString();
   await sharedGuard(fids.length);
   const response=await fetch(url,{
    headers:{Authorization:"Bearer "+apiKey,Accept:"application/json"},signal:AbortSignal.timeout(15000)
   });
   const body=response.ok?await response.json().catch(()=>null):null;
   return {status:response.status,retryAfter:response.headers.get("Retry-After"),body};
  },
  verifyPlayer:async(fid:string)=>{
   if(!/^[1-9]\d{3,14}$/.test(fid))throw Error("Invalid FID");
   const response=await upstream("/players/"+fid+"?include=base&wait=10");
   return verifiedPlayerLocation(response,fid);
  },
  roster:async(state:string,tag:string)=>{
   if(state!=="3573"||!/^[A-Za-z0-9_]{1,16}$/.test(tag))throw Error("Invalid roster request");
   const response=await upstream("/alliances/3573/"+encodeURIComponent(tag)+"?include=info,roster&wait=10");
   return verifiedAllianceRoster(response,state,tag);
  }
 };
 try{
  if(input.mode==="readiness"){
   const [checks]=await query(`
    select
     exists(select 1 from public.caroline_workspaces where id=$1 and jsonb_typeof(data->'players')='array') as workspace_ok,
     to_regclass('membership_3573.refresh_jobs') is not null as queue_ok,
     to_regprocedure('public.caroline_3573_transfer_feed(integer,bigint)') is not null as transfer_feed_ok,
     to_regprocedure('membership_3573.reserve_request_credits(timestamptz,integer,integer,integer)') is not null as budget_ok,
     to_regprocedure('public.caroline_3573_manual_refresh(boolean)') is not null as manual_refresh_ok
   `,["3573-leaders"]);
   const ready=Object.values(checks??{}).length===5&&Object.values(checks).every(value=>value===true);
   return json({status:ready?"ready":"incomplete",writesEnabled,checks},ready?200:503);
  }
  const deadline=Date.now()+50000;
  const manual=await processManualMembershipBatch({store:createManualMembershipStore(query,store),api})
   .catch(() => {
    console.error(JSON.stringify({event:"manual_membership_batch_interrupted"}));
    return "interrupted";
   });
  // Secondary alliances must be derived from current workspace membership;
  // omitting them silently disables the promised weekly refresh cadence.
  const [players,secondaryTags]=await Promise.all([store.getSeedPlayers(),store.getSecondaryTags()]);
  const worker=createMembershipWorker({store,api});
  const seeded=await worker.seed(players,secondaryTags);
  const results=[];
  for(let i=0;i<6&&Date.now()<deadline;i++){
   const result=await worker.tick();
   results.push({status:result.status,jobKind:result.jobKind||null});
   if(result.status!=="completed"&&result.status!=="retry_scheduled"&&result.status!=="not_eligible")break;
  }
  return json({seeded,manual,processed:results.length,results});
 }catch(error){
  console.error(JSON.stringify({event:"membership_worker_error",type:error instanceof Error?error.name:"unknown",reason:safeReason(error)}));
  return json({error:"Membership worker unavailable; no unverified changes applied"},503);
 }finally{await sql.end({timeout:5});}
});
