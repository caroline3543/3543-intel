import {ingestRoster,ingestBoard,ingestPlayerLookup,recordFailure,recordLookupFailure} from './ingest.js';
import {splitKey,ms} from './core.js';
import {trackedFids,isArchived} from './snapshots.js';
// Manual retrieval orchestration. `request(action, params)` is the existing
// authenticated server call (mightpulseRequest); credentials never reach the browser.
// Every step is independent: one failing alliance, board or player never discards
// what other steps retrieved, and never alters what we already know.

export const REQUEST_SOFT_LIMIT=40; // provider allowance is shared; warn well before the per-minute cap
const sleep=t=>t>0?new Promise(r=>setTimeout(r,t)):Promise.resolve();

export function planRefresh(store,keys,{boards=true,forceBoards=false,now=Date.now(),boardMaxAgeMs=15*60000}={}){
 const states=[...new Set(keys.map(k=>splitKey(k).state))];
 const boardJobs=[];
 if(boards)for(const s of states){
  const b=store.boards[s+':labyrinth'];
  if(forceBoards||!b||now-ms(b.retrievedAt)>boardMaxAgeMs)boardJobs.push({state:s,board:'labyrinth'});
 }
 const requests=keys.length+boardJobs.length;
 return {alliances:keys.length,boardJobs,requests,overSoftLimit:requests>REQUEST_SOFT_LIMIT};
}

export async function refreshAlliances(api,keys,{request,boards=true,forceBoards=false,now=()=>new Date().toISOString(),signal=null,onProgress=()=>{},paceMs=0}={}){
 const plan=planRefresh(api.get(),keys,{boards,forceBoards,now:Date.parse(now())});
 const result={requests:0,ok:[],failed:[],boardsOk:[],boardsFailed:[],aborted:false,plan};
 let done=0;const total=plan.requests;
 const tick=label=>onProgress({done:++done,total,label});
 for(const key of keys){
  if(signal?.aborted){result.aborted=true;break;}
  const {state,tag}=splitKey(key);
  try{
   const response=await request('alliance',{state:Number(state),tag});result.requests++;
   await api.update(s=>ingestRoster(s,{response,state,tag,now:now()}).store);
   result.ok.push(key);
  }catch(error){
   result.requests++;
   await api.update(s=>recordFailure(s,key,error,now()));
   result.failed.push({key,message:error?.message||'Retrieval failed',category:error?.category||null,status:error?.status||null});
   // A rate limit or paused budget applies to everything that follows: stop cleanly.
   if(error?.status===429){result.aborted=true;tick(key);break;}
  }
  tick(key);await sleep(paceMs);
 }
 if(!result.aborted)for(const job of plan.boardJobs){
  if(signal?.aborted){result.aborted=true;break;}
  try{
   const response=await request('rankings',{state:Number(job.state),board:job.board,limit:100});result.requests++;
   await api.update(s=>ingestBoard(s,{response,state:job.state,board:job.board,now:now()}).store);
   result.boardsOk.push(job.state);
  }catch(error){
   result.requests++;result.boardsFailed.push({state:job.state,message:error?.message||'Ranking retrieval failed',status:error?.status||null});
   if(error?.status===429){result.aborted=true;tick('S'+job.state);break;}
  }
  tick('S'+job.state);await sleep(paceMs);
 }
 return result;
}

// Which tracked players still need locating? Overlapping snapshots share one request per player.
export function locateCandidates(store,{scope='unlocated',snapshotIds=null,includeArchived=false}={}){
 const tracked=trackedFids(store,{includeArchived,snapshotIds});
 const out=[];
 for(const fid of tracked){
  const loc=store.players[fid]?.latest?.location?.value;
  if(scope==='all'||!loc||loc.status!=='located')out.push(fid);
 }
 return out.sort();
}
export async function locatePlayers(api,fids,{request,max=25,now=()=>new Date().toISOString(),signal=null,onProgress=()=>{},paceMs=0}={}){
 const unique=[...new Set(fids)];
 const batch=unique.slice(0,max);
 const result={attempted:0,located:[],failed:[],remaining:unique.length-batch.length,aborted:false,requests:0,deduplicated:fids.length-unique.length};
 let n=0;
 for(const fid of batch){
  if(signal?.aborted){result.aborted=true;break;}
  result.attempted++;
  try{
   const response=await request('player',{fid});result.requests++;
   await api.update(s=>ingestPlayerLookup(s,{response,fid,now:now()}).store);
   result.located.push(fid);
  }catch(error){
   result.requests++;
   await api.update(s=>recordLookupFailure(s,fid,error,now()));
   result.failed.push({fid,message:error?.message||'Lookup failed',status:error?.status||null});
   if(error?.status===429){result.aborted=true;result.remaining+=batch.length-result.attempted;break;}
  }
  onProgress({done:++n,total:batch.length,label:fid});await sleep(paceMs);
 }
 return result;
}
export {isArchived};
