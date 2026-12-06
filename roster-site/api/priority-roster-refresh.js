import {randomUUID} from 'node:crypto';
import {quotaRestricted} from '../server/supabaseQuota.js';
import {accessContext, respond, sameOrigin} from '../server/access.js';
import {independentLookup,independentLookupEnabled} from '../server/independentLookup.js';
import {gameApiConfig} from '../server/gameApi.js';
import {preparePriorityRefresh, commitPriorityRefresh} from '../server/priorityRosterRefresh.js';
import {WORKSPACE_ID} from '../shared/workspace.js';
import {setTimeout as delay} from 'node:timers/promises';
import {PRIORITY_ALLIANCES} from '../../src/services/state3573Alliances.js';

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
  const previewDirect=direct&&process.env.VERCEL_ENV==='preview';
  const config = gameApiConfig();
  if (!config&&!direct) return respond(res,503,{error:'Alliance refresh is unavailable in this environment.'});
  const streaming=req.body?.progress===true&&typeof res.write==='function';
  function send(event){
    if(!res.destroyed)res.write(JSON.stringify(event)+'\n');
  }
  const finish=async(status,data)=>{
    if(acquired){
      acquired=false;
      try{await lock('release');}catch{console.warn('priority_roster_lease_release_unavailable');}
    }
    if(!streaming)return respond(res,status,data);
    send({type:'result',status,data});
    return res.end();
  };
  if(streaming){
    res.statusCode=200;
    res.setHeader('Cache-Control','no-store, no-transform');
    res.setHeader('Content-Type','application/x-ndjson; charset=utf-8');
    send({type:'started'});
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
  async function fetchRoster(tag) {
    const lookup = wait => direct?independentLookup({action:'alliance',state:3573,tag,wait},{timeout:(wait+15)*1000}):call('caroline3573', {action:'alliance', state:3573, tag, wait}, (wait + 15) * 1000);
    const initial = await lookup(25);
    if(direct)return initial;
    const payload = initial.data?.data;
    const retryAfter = Number(payload?.retry_after);
    if (initial.status === 200 && payload?.fresh === false &&
        ['queued', 'running'].includes(payload.refresh) &&
        Number.isFinite(retryAfter) && retryAfter >= 0 && retryAfter <= 5) {
      await delay(retryAfter * 1000);
      return lookup(10);
    }
    return initial;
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
      if(claim.status===200&&claim.data?.acquired!==true)return finish(423,{error:'An alliance refresh is already running.'});
      acquired=claim.status===200&&claim.data?.acquired===true;
      if(acquired)current=await workspaceResult('read',{responseCompression:'gzip',priorityMode:1},optionalStorageTimeout);
    }catch(error){if(error.status!==402)console.warn('priority_workspace_unavailable');}
    const compact=current?.data?.priorityApply===true;
    const rosters=await Promise.allSettled(tags.map(async tag=>{
      let verified=false;
      try{
        const result=await fetchRoster(tag);
        verified=result.status===200&&preparePriorityRefresh({players:[]},new Map([[tag,result.data]])).succeeded.includes(tag);
        return result;
      }finally{
        if(streaming)send({type:'alliance',tag,verified});
      }
    }));
    snapshots=new Map(tags.flatMap((tag,i)=>{
      const result=rosters[i];
      return result.status==='fulfilled'&&result.value.status===200?[[tag,result.value.data]]:[];
    }));
    const local=localResult();
    if(!local){
      if(rosters.some(result=>result.status==='fulfilled'&&result.value.status===402))return streaming?finish(503,{code:'storage_restricted'}):quotaRestricted(res);
      if(rosters.every(result=>result.status==='fulfilled'&&result.value.status===429))return finish(429,{error:'Player updates are temporarily paused.'});
      return finish(502,{error:'No fresh, complete alliance lists came back.'});
    }
    if(!acquired||current?.status!==200||(!compact&&!Array.isArray(current.data?.data?.players)))return finish(200,local);
    snapshots=new Map(Object.entries(local.snapshots));
    if(compact){
      const applied = await workspaceResult('priority-roster-apply',{snapshots:Object.fromEntries(snapshots)},30000);
      if(applied.status!==200)return finish(200,local);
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
    return finish(status,{...result,...(Array.isArray(result.unavailable)&&{unavailable:result.unavailable.filter(tag=>tags.includes(tag))})});
  } catch(error) {
    const local=localResult();
    if(local)return finish(200,local);
    if(error.status===402)return streaming?finish(503,{code:'storage_restricted'}):quotaRestricted(res);
  }
  return finish(502,{error:'The alliance lists could not be saved. Please try again.'});
}
