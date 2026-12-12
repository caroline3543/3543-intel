import {randomUUID} from 'node:crypto';
import {quotaRestricted} from '../server/supabaseQuota.js';
import {accessContext, respond, sameOrigin} from '../server/access.js';
import {independentLookup,independentLookupEnabled} from '../server/independentLookup.js';
import {gameApiConfig} from '../server/gameApi.js';
import {preparePriorityRefresh, commitPriorityRefresh} from '../server/priorityRosterRefresh.js';
import {WORKSPACE_ID} from '../shared/workspace.js';
import {setTimeout as delay} from 'node:timers/promises';
import {PRIORITY_ALLIANCES} from '../../src/services/state3573Alliances.js';
import {rejectionDetail,RETRYABLE,MAX_RETRY_AFTER_MS,dominantCategory,statusForCategory,categoryMessage,logDiagnostic} from '../server/retrievalDiagnostics.js';

// One bounded retry for transient provider failures. Every attempt passes the
// shared credit guard again, so a retry can never bypass the allowance.
const MAX_ATTEMPTS = 2;
const DEFAULT_RETRY_MS = 1500;
// Tests replace sleep; production always waits for real time.
export const retryControl = {sleep: ms => delay(ms)};

// Only one refresh may run per server instance. Cross-instance protection is
// the shared lease (when shared storage is healthy) plus the credit guard.
let activeRefresh = null;

// Legacy bridge responses (kill-switch path) do not carry categories.
function bridgeCategory(result) {
  if (result.status === 200) return null;
  if (result.status === 402) return 'shared_storage';
  if (result.status === 429) return 'rate_limited';
  if (result.status >= 500) return 'server_error';
  return result.data?.category ?? 'unknown';
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return respond(res,405,{error:'Method not allowed'});
  const access = accessContext(req);
  if (!access || access.role !== 'leader' || access.workspaceId !== WORKSPACE_ID) {
    return respond(res,401,{error:'Leader access is required.'});
  }
  if (!sameOrigin(req)) return respond(res,403,{error:'Open this website directly to refresh.'});
  const requested=req.body?.tags;
  if(requested!==undefined&&(!Array.isArray(requested)||requested.some(tag=>!PRIORITY_ALLIANCES.includes(tag)))){
    return respond(res,400,{error:'Choose one of the priority alliances.'});
  }
  const tags=requested?.length?[...new Set(requested)]:PRIORITY_ALLIANCES;
  const direct=independentLookupEnabled();
  const config = gameApiConfig();
  if (!config&&!direct) return respond(res,503,{error:'Alliance refresh is unavailable in this environment.',category:'not_configured'});
  const correlationId=randomUUID();
  res.setHeader?.('X-Correlation-Id',correlationId);
  if(activeRefresh){
    logDiagnostic({event:'player_refresh_summary',correlationId,outcome:'busy',status:423,requested:tags.length});
    return respond(res,423,{error:'An alliance refresh is already running.',category:'busy',correlationId});
  }
  activeRefresh=correlationId;
  try{return await refresh({req,res,access,tags,direct,config,correlationId});}
  finally{activeRefresh=null;}
}

async function refresh({req,res,access,tags,direct,config,correlationId}) {
  const previewDirect=direct&&process.env.VERCEL_ENV==='preview';
  const startedAt=Date.now();
  const mode=direct?'direct':'bridge';
  const streaming=req.body?.progress===true&&typeof res.write==='function';
  function send(event){
    if(!res.destroyed)res.write(JSON.stringify(event)+'\n');
  }
  // Where the verified data ended up on the shared (Supabase) side. Retrieval
  // success never depends on this value.
  let remote=previewDirect?'not_attempted':'unavailable';
  let retrieval=null;
  const finish=async(status,data)=>{
    if(acquired){
      acquired=false;
      try{await lock('release');}catch{console.warn('priority_roster_lease_release_unavailable');}
    }
    const body=retrieval?{...data,retrieval:{...retrieval,remote}}:{...data,correlationId};
    logDiagnostic({event:'player_refresh_summary',correlationId,mode,status,requested:tags.length,
      succeeded:Array.isArray(body.succeeded)?body.succeeded.length:0,unavailable:Array.isArray(body.unavailable)?body.unavailable.length:undefined,
      category:data?.category,persistence:data?.persistence??(status===200?'applied':undefined),remote,durationMs:Date.now()-startedAt});
    if(!streaming)return respond(res,status,body);
    send({type:'result',status,data:body});
    return res.end();
  };
  if(streaming){
    res.statusCode=200;
    res.setHeader('Cache-Control','no-store, no-transform');
    res.setHeader('Content-Type','application/x-ndjson; charset=utf-8');
    send({type:'started',correlationId});
  }
  const {base, key, token} = config||{};
  async function call(name, body, timeout) {
    if(!config)throw Error('Shared storage unavailable');
    const response = await fetch(base + '/functions/v1/' + name, {
      method:'POST', signal:AbortSignal.timeout(timeout),
      headers:{'Content-Type':'application/json', apikey:key, Authorization:'Bearer '+key, 'x-caroline-site-key':token},
      body:JSON.stringify(body)
    });
    return {status:response.status, data:response.status===402?null:await response.json()};
  }
  const workspaceCall = (action, fields, timeout) => call('caroline3573-workspace', {
    action, workspaceId:WORKSPACE_ID, role:access.role, actor:access.actor, ...fields
  },timeout);
  async function workspaceResult(action,fields,timeout=12000) {
    const result = await workspaceCall(action,fields,timeout);
    if(result.status===402)throw Object.assign(Error('Shared storage is restricted.'),{status:402});
    return result;
  }
  async function lookupOnce(tag,wait) {
    if(direct)return independentLookup({action:'alliance',state:3573,tag,wait},{timeout:(wait+15)*1000});
    return call('caroline3573', {action:'alliance', state:3573, tag, wait}, (wait + 15) * 1000);
  }
  async function fetchRoster(tag) {
    const started=Date.now();
    let attempts=0, retry='none', result;
    for(;;){
      attempts++;
      result=await lookupOnce(tag,25);
      if(!direct){
        // Bridge mode: the provider may still be refreshing; poll once, briefly.
        const payload=result.data?.data;
        const retryAfter=Number(payload?.retry_after);
        if(result.status===200&&payload?.fresh===false&&['queued','running'].includes(payload.refresh)&&
           Number.isFinite(retryAfter)&&retryAfter>=0&&retryAfter<=5){
          await delay(retryAfter*1000);
          result=await lookupOnce(tag,10);
        }
        break;
      }
      const category=result.status===200?null:result.data?.category??'unknown';
      if(!category||attempts>=MAX_ATTEMPTS||!RETRYABLE.has(category))break;
      let waitMs=DEFAULT_RETRY_MS;
      if(category==='rate_limited'){
        const advised=result.data?.retryAfterMs;
        // No Retry-After, or one too long to wait for inside a request: report it.
        if(!Number.isFinite(advised)||advised>MAX_RETRY_AFTER_MS){retry='declined';break;}
        waitMs=advised;
      }
      retry='retried';
      await retryControl.sleep(waitMs);
    }
    return {result,attempts,retry,durationMs:Date.now()-started};
  }
  // Decide what one alliance response is worth. Only a verified, complete,
  // non-empty roster is ever accepted.
  function assess(tag,outcome){
    const {result}=outcome;
    const record={tag,status:result.status,category:null,providerStatus:result.data?.providerStatus??null,
      retryAfterMs:result.data?.retryAfterMs??null,attempts:outcome.attempts,retry:outcome.retry,
      durationMs:outcome.durationMs,received:null,accepted:0,detail:null};
    if(result.status!==200){record.category=direct?result.data?.category??'unknown':bridgeCategory(result);return record;}
    const payload=result.data?.data??result.data;
    record.received=Array.isArray(payload?.members)?payload.members.length:null;
    if(record.received===0){record.category='empty_roster';return record;}
    const verified=preparePriorityRefresh({players:[]},new Map([[tag,result.data]]));
    if(verified.succeeded.includes(tag)){record.accepted=record.received;return record;}
    record.category=payload?.fresh===true?'unverified':'stale';
    record.detail=rejectionDetail(payload);
    return record;
  }
  const leaseId=randomUUID();
  const optionalStorageTimeout=direct?2000:12000;
  const lock=operation=>workspaceResult('workspace-operation-lease',{operation,leaseId,scope:'priority-rosters'},optionalStorageTimeout);
  let acquired=false;
  let snapshots=new Map();
  function localResult(){
    const verified=preparePriorityRefresh({players:[]},snapshots);
    if(!verified.succeeded.length)return null;
    return {persistence:'pending',succeeded:verified.succeeded,unavailable:tags.filter(tag=>!verified.succeeded.includes(tag)),found:verified.found,snapshots:Object.fromEntries([...snapshots].filter(([tag])=>verified.succeeded.includes(tag)))};
  }
  try {
    let current;
    // Direct preview must never write to the live shared workspace.
    if(config&&!previewDirect)try {
      const claim=await lock('acquire');
      if(claim.status===200&&claim.data?.acquired!==true)return finish(423,{error:'An alliance refresh is already running.',category:'busy'});
      acquired=claim.status===200&&claim.data?.acquired===true;
      if(acquired)current=await workspaceResult('read',{responseCompression:'gzip',priorityMode:1},optionalStorageTimeout);
    }catch(error){if(error.status!==402)console.warn('priority_workspace_unavailable');}
    const verifiedData=new Map();
    const records=await Promise.all(tags.map(async tag=>{
      let record;
      try{
        const outcome=await fetchRoster(tag);
        record=assess(tag,outcome);
        if(!record.category)verifiedData.set(tag,outcome.result.data);
      }catch{
        record={tag,status:null,category:'unknown',providerStatus:null,retryAfterMs:null,attempts:1,retry:'none',durationMs:0,received:null,accepted:0};
      }
      logDiagnostic({event:'player_refresh_alliance',correlationId,mode,alliance:tag,stage:'roster',status:record.status,
        providerStatus:record.providerStatus,category:record.category,durationMs:record.durationMs,attempts:record.attempts,
        retry:record.retry,received:record.received,accepted:record.accepted,retryAfterMs:record.retryAfterMs,...record.detail});
      if(streaming)send({type:'alliance',tag,verified:!record.category,category:record.category});
      return record;
    }));
    // Rebuild in requested order: completion order must not change the payload.
    snapshots=new Map(tags.filter(tag=>verifiedData.has(tag)).map(tag=>[tag,verifiedData.get(tag)]));
    retrieval={correlationId,mode,received:records.reduce((n,r)=>n+(r.received??0),0),accepted:records.reduce((n,r)=>n+r.accepted,0),results:records};
    const local=localResult();
    if(!local){
      if(!direct&&records.some(r=>r.category==='shared_storage'))return streaming?finish(503,{code:'storage_restricted'}):quotaRestricted(res);
      const category=dominantCategory(records.map(r=>r.category));
      const retryAfterMs=Math.max(0,...records.map(r=>r.retryAfterMs??0))||undefined;
      return finish(statusForCategory(category),{error:categoryMessage(category),category,...(retryAfterMs&&{retryAfterMs})});
    }
    if(!acquired||current?.status!==200||(current.data?.priorityApply!==true&&!Array.isArray(current.data?.data?.players)))return finish(200,local);
    const compact=current.data?.priorityApply===true;
    snapshots=new Map(Object.entries(local.snapshots));
    if(compact){
      const applied = await workspaceResult('priority-roster-apply',{snapshots:Object.fromEntries(snapshots)},30000);
      if(applied.status!==200)return finish(200,local);
      remote='saved';
      return finish(applied.status,{...applied.data,...(Array.isArray(applied.data?.unavailable)&&{unavailable:applied.data.unavailable.filter(tag=>tags.includes(tag))})});
    }
    const {status,...result} = await commitPriorityRefresh(current.data,snapshots,
      async ()=>{
        const reread=await workspaceResult('read',{responseCompression:'gzip'});
        return reread.status===200?reread.data:null;
      },
      async (revision,data,missing)=>{
        const saved=await workspaceResult('priority-roster-refresh',{revision,data,missing,responseCompression:'gzip'});
        return saved.status===409?{conflict:true}:saved.status===200?saved.data:null;
      },
      tags=>console.warn(JSON.stringify({event:'priority_roster_refresh_incomplete',unavailable:tags})));
    if(status!==200)return finish(200,local);
    remote='saved';
    return finish(status,{...result,...(Array.isArray(result.unavailable)&&{unavailable:result.unavailable.filter(tag=>tags.includes(tag))})});
  } catch(error) {
    const local=localResult();
    if(local)return finish(200,local);
    if(error.status===402)return streaming?finish(503,{code:'storage_restricted'}):quotaRestricted(res);
  }
  return finish(502,{error:'The alliance lists could not be saved. Please try again.',category:'unknown'});
}
