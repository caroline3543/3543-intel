import {reserveSharedProviderCredits} from "../../src/services/sharedProviderBudget.js";
import {reserveIndependentCredit,reserveUsageProbe} from './independentApiBudget.js';
import {playerDetailsPath} from '../../supabase/functions/caroline3573/playerDetails.js';
import {rankingsPath} from '../../supabase/functions/caroline3573/rankings.js';
const ROOT='https://api.whiteoutstats.com/v1';

export function independentLookupEnabled(env=process.env){
 return (env.VERCEL_ENV==='preview'&&env.INDEPENDENT_API_PREVIEW==='1')||
  (env.VERCEL_ENV==='production'&&env.STATE_3573_DIRECT_LOOKUP_ENABLED==='1');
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
 const fail=(status,error)=>({status,data:{error}});
 const path=independentLookupPath(input);
 if(!path)return fail(400,'Invalid game data request.');
 const key=env.WHITEOUTSTATS_API_KEY?.trim();
 if(!key||!/^wos_[\x21-\x7E]+$/.test(key))return fail(503,'Game data access is not configured.');
 const headers={Authorization:'Bearer '+key,Accept:'application/json'};
 try{
  if(!await probe({env,fetcher}))return fail(429,'Player updates are temporarily paused.');
  if(!await shared({env,fetcher,credits:2}))return fail(429,'Player updates are temporarily paused.');
  const usage=await fetcher(ROOT+'/usage',{headers,redirect:'error',signal:AbortSignal.timeout(10000)});
  if(!usage.ok)throw Error('Usage unavailable');
  if(!await reserve({usage:await usage.json(),env,fetcher}))return fail(429,'Player updates are temporarily paused.');
 }catch{return fail(503,'Game data protection is unavailable. Try again later.');}
 try{
  const upstream=await fetcher(ROOT+path,{headers,redirect:'error',signal:AbortSignal.timeout(timeout)});
  if(!upstream.ok)return fail([400,404,429].includes(upstream.status)?upstream.status:502,'Game data provider request failed.');
  const payload=await upstream.json();
  if(!payload||typeof payload!=='object'||Array.isArray(payload))return fail(502,'Game data response was unreadable.');
  if(input.action==='player_details'&&(!payload.player||Number(payload.player.kid)!==Number(input.state)||String(payload.chief_id??payload.player.chief_id??payload.player.fid??'')!==String(input.fid)))return fail(502,'Game data returned a different player.');
  return {status:200,data:{source:'whiteoutstats',retrieved_at:new Date().toISOString(),data:payload}};
 }catch{return fail(502,'Game data is unavailable. Try again shortly.');}
}
