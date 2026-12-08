import {reserveSharedProviderCredits} from "../../src/services/sharedProviderBudget.js";
import {reserveIndependentCredit,reserveUsageProbe} from './independentApiBudget.js';
import {categoryForStatus,categoryForThrown,parseRetryAfter} from './retrievalDiagnostics.js';
import {playerDetailsPath} from '../../supabase/functions/caroline3573/playerDetails.js';
import {rankingsPath} from '../../supabase/functions/caroline3573/rankings.js';
const ROOT='https://api.whiteoutstats.com/v1';

// Production retrieves directly from Whiteout Stats unless explicitly switched
// off with STATE_3573_DIRECT_LOOKUP_ENABLED=0. The earlier opt-in design left the
// "independent of Supabase" path dormant: nothing in the repository or the
// deployment turned it on, so every refresh still depended on the Supabase
// bridge. Preview deployments remain opt-in because they must not spend the
// shared provider allowance by accident.
export function independentLookupEnabled(env=process.env){
 return (env.VERCEL_ENV==='preview'&&env.INDEPENDENT_API_PREVIEW==='1')||
  (env.VERCEL_ENV==='production'&&env.STATE_3573_DIRECT_LOOKUP_ENABLED!=='0');
}
export function independentLookupPath(input){
 const state=Number(input?.state??(input?.action==='player'?3573:NaN)),fid=String(input?.fid??'');
 if(!Number.isSafeInteger(state)||state<1||state>99999)return null;
 switch(input.action){
 case 'alliance': {
  const wait=input.wait??0;
  if(typeof input.tag!=='string'||!/^[\p{L}\p{N}_-]{1,16}$/u.test(input.tag)||!Number.isInteger(wait)||wait<0||wait>60)return null;
  return '/alliances/'+state+'/'+encodeURIComponent(input.tag)+'?include=info,roster'+(wait?'&wait='+wait:'');
 }
 case 'player': return /^[1-9]\d{3,14}$/.test(fid)?'/players/'+fid+'?include=base':null;
 case 'player_details': return state===3573?playerDetailsPath(state,fid):null;
 case 'rankings': return rankingsPath(state,input.board,input.limit??100);
 default:return null;
 }
}
export async function independentLookup(input,{env=process.env,fetcher=fetch,reserve=reserveIndependentCredit,probe=reserveUsageProbe,shared=reserveSharedProviderCredits,timeout=95000}={}){
 // Every failure carries a category so callers can tell a rejected credential
 // from a rate limit or an outage. Provider credential failures deliberately
 // never use 401/403: the browser would read those as "signed out".
 const fail=(status,error,category,extra={})=>({status,data:{error,category,...extra}});
 const path=independentLookupPath(input);
 if(!path)return fail(400,'Invalid game data request.','rejected_request');
 const key=env.WHITEOUTSTATS_API_KEY?.trim();
 if(!key||!/^wos_[\x21-\x7E]+$/.test(key))return fail(503,'Game data access is not configured.','not_configured');
 const headers={Authorization:'Bearer '+key,Accept:'application/json'};
 try{
  if(!await probe({env,fetcher}))return fail(429,'Player updates are temporarily paused.','budget_paused');
  if(!await shared({env,fetcher,credits:2}))return fail(429,'Player updates are temporarily paused.','budget_paused');
  let usage;
  try{usage=await fetcher(ROOT+'/usage',{headers,redirect:'error',signal:AbortSignal.timeout(10000)});}
  catch(error){return fail(502,'Game data is unavailable. Try again shortly.',categoryForThrown(error),{stage:'usage'});}
  if(!usage.ok){
   const category=categoryForStatus(usage.status);
   return fail(category==='rate_limited'?429:502,'Game data provider request failed.',category,{stage:'usage',providerStatus:usage.status,retryAfterMs:parseRetryAfter(usage.headers?.get?.('retry-after'))});
  }
  if(!await reserve({usage:await usage.json(),env,fetcher}))return fail(429,'Player updates are temporarily paused.','budget_paused');
 }catch{return fail(503,'Game data protection is unavailable. Try again later.','budget_unavailable');}
 let upstream;
 try{upstream=await fetcher(ROOT+path,{headers,redirect:'error',signal:AbortSignal.timeout(timeout)});}
 catch(error){return fail(502,'Game data is unavailable. Try again shortly.',categoryForThrown(error),{stage:'roster'});}
 if(!upstream.ok){
  const category=categoryForStatus(upstream.status);
  const known=[400,404,429].includes(upstream.status);
  return fail(known?upstream.status:502,'Game data provider request failed.',category,{stage:'roster',providerStatus:upstream.status,retryAfterMs:parseRetryAfter(upstream.headers?.get?.('retry-after'))});
 }
 let payload;
 try{
  const text=await upstream.text();
  if(/^\s*</.test(text))return fail(502,'Game data response was unreadable.','unexpected_response',{stage:'roster',providerStatus:upstream.status});
  payload=JSON.parse(text);
 }catch(error){
  return fail(502,'Game data response was unreadable.',error?.name==='TimeoutError'||error?.name==='AbortError'?'timeout':'unexpected_response',{stage:'roster',providerStatus:upstream.status});
 }
 if(!payload||typeof payload!=='object'||Array.isArray(payload))return fail(502,'Game data response was unreadable.','schema_changed',{stage:'roster',providerStatus:upstream.status});
 if(input.action==='player_details'&&(!payload.player||Number(payload.player.kid)!==Number(input.state)||String(payload.chief_id??payload.player.chief_id??payload.player.fid??'')!==String(input.fid)))return fail(502,'Game data returned a different player.','unverified',{stage:'roster'});
 return {status:200,data:{source:'whiteoutstats',retrieved_at:new Date().toISOString(),data:payload}};
}
