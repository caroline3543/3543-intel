import {recordServerTime} from './serverClock.js';
import {preparePlanRestoration} from '../shared/planRestoration.js';
import {failureKind,systemMessage} from '../shared/systemMessages.js';
import {EVENT_NAMES,eventAssignments} from '../../src/services/eventPlanner.js';
import {sharedData,mergeWorkspace,resolveConflicts,validateWorkspace,sameWorkspaceValue} from '../shared/workspace.js';
import {applyWorkspaceDeltas} from './workspaceDeltas.js';
import {reconcileEventOccurrences} from '../../src/services/eventOccurrences.js';
import {dedupeEventCycles} from '../../src/services/eventCycles.js';
import {shareStructure} from './structuralSharing.js';
const equal=sameWorkspaceValue;
const FALLBACK_POLL_MS=[10000,20000,30000];
const LIVE_SAFETY_POLL_MS=300000;
const PUSH_DEBOUNCE_MS=150;
const BELL_DEBOUNCE_MS=20;
const meaningful=data=>Boolean(data?.players?.length||data?.events?.length||data?.customRoles?.length||data?.talPlan);
export function mergeEventWorkspace(base,mine,shared) {
 const generic=mergeWorkspace(base,mine,shared);
 // Resolve every planner slot by event-instance identity before trusting the field-wise merge.
 const reconciled=reconcileEventOccurrences(base,mine,shared,generic.data);
 const open=generic.conflicts.filter(item=>!(item.path[0]==='foundry'&&item.path[1]==='eventPlans'&&reconciled.resolved.has(item.path[2])));
 // Two devices that started the same cycle at once each created a cycle: keep one, re-point the planners.
 const deduped=dedupeEventCycles(reconciled.data);
 const merged={data:deduped.data,conflicts:[...open,...reconciled.conflicts],superseded:reconciled.superseded,mergedCycles:deduped.merged};
 for(const kind of Object.keys(EVENT_NAMES)){
  const local=eventAssignments(mine?.foundry,kind),remote=eventAssignments(shared?.foundry,kind);
  if([...eventAssignments(merged.data.foundry,kind)].some(([id,rows])=>
    rows.length>Math.max(1,local.get(id)?.length||0,remote.get(id)?.length||0))){
   return {data:structuredClone(mine),conflicts:[{path:[],base,mine,shared}]};
  }
 }
 return merged;
}
export function createSharedWorkspace({initial,cache,request,onChange=()=>{},onStatus=()=>{}}){
 let state={local:sharedData(initial),base:null,revision:0,joined:false,updatedAt:null,conflicts:[],mode:'connecting',issue:null,status:'Opening shared workspace…',ready:false,deviceBackup:null,syncing:false,checkedAt:null,live:false,changedAt:null};
 let cachedLocal=null;
 let lastIdleCheck=null,latestSeen=0,bellTimer=null,quietChecks=0;
 let transferRunning=false, transferSettled=Promise.resolve(), normalSync=false;
 let saves=0, pendingFeedback=null;
 // Only the operation included in the verified snapshot can receive its acknowledgement.
 function finishFeedback(ticket,phase){
  if(!ticket || ticket!==pendingFeedback)return;
  pendingFeedback=null;
  const again=async()=>{
   if(disposed || state.conflicts.length || pendingFeedback)return;
   const next=pendingFeedback={begin:ticket.begin,ui:ticket.begin()};
   if(phase==='failed'){
    try{await flush();}catch{finishFeedback(next,'failed');return;}
   }
   next.ui?.change('syncing');
   await sync();
  };
  ticket.ui?.change(phase,phase==='synced'||state.conflicts.length?undefined:again);
 }
 let running=false,disposed=false,timer=null,persisting=Promise.resolve(),retryTimer=null,retryDelay=2000,retryAt=0;
 function emit(){if(!disposed){onChange(state.local);onStatus({...state,dirty:!equal(state.local,state.base),savedOnDevice:state.local===cachedLocal});}}
 function persist(){const local=state.local,value=structuredClone(state);persisting=persisting.catch(()=>{}).then(async()=>{await cache.write(value,value.transfers?.generation,undefined,cachedLocal?.foundry?.pastEvents??null);cachedLocal=local;});return persisting;}
 function schedule(){clearTimeout(timer);if(!disposed)timer=setTimeout(()=>{sync({manual:false});},PUSH_DEBOUNCE_MS);}
 function scheduleRetry(wait){
  clearTimeout(retryTimer);
  retryAt=Date.now()+Math.max(wait,retryDelay);
  retryDelay=Math.min(retryDelay*2,60000);
  if(!disposed&&!state.conflicts.length)retryTimer=setTimeout(()=>{retryTimer=null;sync({manual:false});},retryAt-Date.now());
 }
 function recovered(){clearTimeout(retryTimer);retryTimer=null;retryDelay=2000;retryAt=0;}
 function error(failure,kind=failureKind(failure,'offline')){const message=systemMessage(kind).description;state.status=message;state.issue=message;state.issueKind=kind;emit();scheduleRetry(failure?.retryAfterMs??0);}
 function integrate(remote){
  if(!Number.isSafeInteger(remote.revision)||remote.revision<state.revision)throw Error('Unable to verify shared data. Retry sync.');
  if(remote.data==null){
   if(state.joined){if(state.revision===0&&state.base==null){state.mode='active';return;}throw Error('Shared data is unavailable. Your device copy is kept.');}
   state.mode='unpublished';state.issue=null;state.status='Saved on this device · not shared yet';state.remote=remote;return;
  }
  validateWorkspace(remote.data);
  let staleEdits=false;
  if(!state.joined){
   if(meaningful(state.local)){state.mode='join';state.issue=null;state.remote=remote;state.status='A shared roster is ready. Choose which copy to open.';return;}
   state.local=structuredClone(remote.data);state.joined=true;
  }else{
   const merged=mergeEventWorkspace(state.base,state.local,remote.data);state.local=shareStructure(state.local,merged.data);state.conflicts=merged.conflicts;if(!equal(state.base,remote.data))state.changedAt=new Date().toISOString();staleEdits=merged.superseded?.some(item=>item.edited)||false;
  }
  state.base=shareStructure(state.base,structuredClone(remote.data));state.revision=remote.revision;state.updatedAt=remote.updatedAt;state.mode='active';
  if(state.conflicts.length||equal(state.local,state.base))state.issue=null;
  state.status=state.conflicts.length?'Conflicting edits · review below':equal(state.local,state.base)?'Shared · all changes saved':'Syncing changes…';
  if(staleEdits){pendingFeedback?.ui?.close();pendingFeedback=null;}
  if(staleEdits&&!state.conflicts.length)state.status+=' · edits to an event that was reset or archived on another device were not applied';
 }
 async function initialize(){
  try{const saved=await cache.read();if(saved){state={...state,...saved,syncing:false,saving:false,ready:false,live:false,mode:saved.joined?'active':'connecting'};state.local=sharedData(state.local);cachedLocal=state.local;}}
  catch{state.status='Device backup could not be opened. Shared data will be checked.';}
  state.ready=true;emit();await sync();
 }
 function idleInterval(){return state.live?LIVE_SAFETY_POLL_MS:FALLBACK_POLL_MS[Math.min(quietChecks,FALLBACK_POLL_MS.length-1)];}
 async function sync({manual=true,periodic=false}={}){
  if(disposed||running||transferRunning||state.conflicts.length||(!manual&&Date.now()<retryAt))return;
  if(periodic&&!manual&&lastIdleCheck!==null&&Date.now()-lastIdleCheck.at<idleInterval()&&
   !state.issue&&state.local===lastIdleCheck.local&&state.base===lastIdleCheck.base)return;
  lastIdleCheck=null;
  clearTimeout(timer);
  clearTimeout(retryTimer);retryTimer=null;running=true;normalSync=true;state.syncing=true;state.status='Syncing…';emit();
  try{
   // With a live channel and nothing announced that we have not applied, our copy is current: push at once.
   // The save is revision-checked, so a missed change comes back as a conflict that is merged, never lost.
   const fresh=state.live&&state.joined&&state.base&&!state.conflicts.length&&latestSeen<=state.revision&&!equal(state.local,state.base);
   let remote=fresh?{unchanged:true,revision:state.revision}:await request('GET',state.joined&&state.base?{revision:state.revision}:undefined);
   if(Object.hasOwn(remote,'deltas')){
    try{remote={...remote,data:applyWorkspaceDeltas(state.base,state.revision,remote)};}
    catch{remote=await request('GET');}
   }
   await transferSettled;
   if(!remote.unchanged){
    quietChecks=0;integrate(remote);
    await persist();
   }else{
    quietChecks++;
    if(!state.base||remote.revision!==state.revision)throw Error('Unable to verify shared data. Retry sync.');
    const idle=equal(state.local,state.base);
    state.status=idle?'Shared · all changes saved':'Syncing changes…';
    if(idle){state.issue=null;lastIdleCheck={at:Date.now(),local:state.local,base:state.base};}
   }
   emit();
   if(!state.joined||state.conflicts.length||equal(state.local,state.base))return;
   validateWorkspace(state.local);state.status='Syncing changes…';emit();
   const submitted=pendingFeedback;
   const snapshot=structuredClone(state.local),revision=state.revision;
   // The same immutable local version was already committed by update or stageHistory.
   if(cachedLocal!==state.local)await persist();
   await transferSettled;
   const result=await request('POST',{revision,data:snapshot});
   await transferSettled;
   if(result.conflict){integrate(result);await persist();emit();if(!state.conflicts.length)schedule();return;}
   if(!Number.isSafeInteger(result.revision)||result.revision<=revision||!sameSavedContent(result.data,snapshot))throw Error('Save could not be verified. Your edits are waiting on this device.');
   finishFeedback(submitted,'synced');
   const merged=mergeEventWorkspace(snapshot,state.local,result.data);
   state.base=shareStructure(state.base,structuredClone(result.data));state.local=shareStructure(state.local,merged.data);state.revision=result.revision;state.updatedAt=result.updatedAt;state.conflicts=merged.conflicts;state.issue=null;
   state.status=state.conflicts.length?'Conflicting edits · review below':equal(state.local,state.base)?'Shared · all changes saved':'Syncing changes…';await persist();emit();
   if(!equal(state.local,state.base)&&!state.conflicts.length)schedule();
   state.checkedAt=new Date().toISOString();recovered();
  }catch(e){await transferSettled;error(e);}
  finally{await transferSettled;normalSync=false;running=false;state.syncing=false;
   if(pendingFeedback&&!state.saving){
    if(state.conflicts.length||state.issue||!state.joined)finishFeedback(pendingFeedback,'offline');
    else if(state.base&&equal(state.local,state.base))finishFeedback(pendingFeedback,'synced');
   }
   if(!state.issue){state.checkedAt=new Date().toISOString();recovered();}emit();
   // A change announced while this sync was running must not be lost.
   if(!disposed&&!state.issue&&!state.conflicts.length&&latestSeen>state.revision)announceSoon();}
 }
 function announceSoon(){clearTimeout(bellTimer);if(!disposed)bellTimer=setTimeout(()=>{bellTimer=null;if(latestSeen>state.revision)sync({manual:false});},BELL_DEBOUNCE_MS);}
 // Realtime carries only a revision number. Data always arrives through the authenticated delta request.
 function noteRevision(revision){
  if(!Number.isSafeInteger(revision)||revision<0||disposed)return false;
  latestSeen=Math.max(latestSeen,revision);
  if(!state.joined||revision<=state.revision)return false;
  announceSoon();return true;
 }
 function setLive(live){
  live=Boolean(live);if(state.live===live||disposed)return;
  state.live=live;emit();
  // Anything announced while the channel was down is invisible: reconcile on (re)connection.
  if(live&&state.joined)sync({manual:false});
 }
 // Foreground or connectivity returned: pending changes retry immediately instead of waiting out a backoff.
 function wake(){retryAt=0;retryDelay=2000;clearTimeout(retryTimer);retryTimer=null;quietChecks=0;return sync({manual:false});}
 function receiveAttendance({revision,patch}){
  if(!state.joined||!state.base||state.conflicts.length||transferRunning)return false;
  if(revision<=state.revision)return true;
  if(running||revision!==state.revision+1||!patch){schedule();return false;}
  const {occurrenceId,operationId,records,receipt}=patch;
  const remote={
   ...state.base,
   players:state.base.players.map(player=>Object.hasOwn(records,player.id)?
    {...player,plannerAttendance:{...player.plannerAttendance,[occurrenceId]:records[player.id]}}:player),
   foundry:{...state.base.foundry,attendanceOperations:{...state.base.foundry?.attendanceOperations,[operationId]:receipt}}
  };
  integrate({data:remote,revision,updatedAt:receipt.at});
  state.checkedAt=new Date().toISOString();
  emit();
  void persist().catch(error);
  if(state.conflicts.length===0&&!equal(state.local,state.base))schedule();
  return true;
 }
 function update(value,begin){
  if(transferRunning)return Promise.resolve({changed:false,error:"The workspace is saving. Try again shortly."});
  const next=typeof value==='function'?value(state.local):value;
  if(next===state.local)return Promise.resolve({changed:false});
  state.local=sharedData(next);
  const snapshot=state.local;
  const ticket=typeof begin==='function' ? {begin,ui:begin()} : null;
  if(ticket)pendingFeedback=ticket;
  state.status='Saving on this device…';
  saves++;state.saving=true;
  emit();
  return persist().then(()=>{
   saves--;state.saving=saves>0;
   if(!disposed){
    if(state.local===snapshot&&!state.issue&&(!state.joined||!equal(state.local,state.base)))state.status=state.joined?'Saved on this device · waiting to sync':'Saved on this device · not shared yet';
    emit();
    if(ticket&&pendingFeedback===ticket){
     ticket.ui?.change('local');
     if(!state.joined||state.conflicts.length||state.issue)finishFeedback(ticket,'offline');
     else ticket.ui?.change('syncing');
    }
    if(state.joined)schedule();
   }
   return {changed:true};
  }).catch(()=>{
   saves--;state.saving=saves>0;
   const failure=Error('Device storage is full. Download a backup before closing.');
   finishFeedback(ticket,'failed');
   error(failure,'unsaved');
   return {changed:true,error:systemMessage('unsaved').description};
  });
 }
 async function publish(){
  if(running||transferRunning||state.joined||state.mode!=='unpublished')return;
  running=true;state.joined=true;state.base=null;state.revision=0;state.mode='active';state.status='Starting shared workspace…';
  try{
   validateWorkspace(state.local);await persist();
   const snapshot=structuredClone(state.local),result=await request('POST',{revision:0,data:snapshot});
   if(result.conflict){state.joined=false;state.mode='join';state.remote=result;state.status='Another leader started sharing first. Open the shared roster below.';}
   else{if(!Number.isSafeInteger(result.revision)||result.revision<1||!sameSavedContent(result.data,snapshot))throw Error('Shared save could not be verified. Your device copy is kept.');
   const merged=mergeEventWorkspace(snapshot,state.local,result.data);state.base=result.data;state.local=merged.data;state.revision=result.revision;state.updatedAt=result.updatedAt;state.issue=null;state.status='Shared · all changes saved';}
   await persist();emit();
  }catch(e){state.mode='active';error(e);await persist();}
  finally{running=false;}
 }
 async function join(){
  if(!state.remote?.data||running||transferRunning)return;const previous=structuredClone(state);
  try{
   const merged=state.transfers?.recovery?mergeEventWorkspace(null,state.local,state.remote.data):{data:structuredClone(state.remote.data),conflicts:[]};
   state.deviceBackup=structuredClone(state.local);state.local=merged.data;state.base=structuredClone(state.remote.data);state.revision=state.remote.revision;state.updatedAt=state.remote.updatedAt;state.joined=true;state.conflicts=merged.conflicts;delete state.remote;state.mode='active';state.issue=null;state.status=state.conflicts.length?'Conflicting edits · review below':'Workspace opened';await persist();emit();schedule();
  }catch(e){state=previous;error(Error('Device backup could not be saved. Download your copy before trying again.'));}
 }
 async function resolve(side){
  if(transferRunning||!['mine','shared'].includes(side)||!state.conflicts.length)return;const previous=structuredClone(state);
  try{state.local=resolveConflicts(state.local,state.conflicts,side);state.conflicts=[];state.status='Syncing resolved changes…';await persist();emit();schedule();}
  catch(e){state=previous;error(e);}
 }

 // Exclusive recovery uses the same revision-checked request and verified receipt
 // as ordinary workspace saves. It never queues an unreviewed draft.
 async function recoverDraft(prepare){
  if(disposed||running||transferRunning||!state.joined||state.conflicts.length||!equal(state.local,state.base))return {status:'busy'};
  running=true;state.syncing=true;emit();
  try{
   const remote=await request('GET');
   if(!remote.data||!Number.isSafeInteger(remote.revision)||remote.revision<state.revision)return {status:'blocked'};
   if(disposed||!equal(state.local,state.base))return {status:'busy'};
   integrate(remote);await persist();emit();
   if(state.conflicts.length||!equal(state.local,state.base))return {status:'busy'};
   const candidate=prepare(structuredClone(state.base),state.revision);
   if(candidate.status!=='ready')return candidate;
   validateWorkspace(candidate.data);
   const snapshot=structuredClone(candidate.data),revision=state.revision;
   const result=await request('POST',{revision,data:snapshot});
   if(result.conflict){integrate(result);await persist();emit();return {status:'conflict'};}
   if(!Number.isSafeInteger(result.revision)||result.revision<=revision||!sameSavedContent(result.data,snapshot))return {status:'unconfirmed'};
   integrate(result);await persist();emit();
   return {status:'saved',revision:result.revision};
  }catch(e){error(e);return {status:'unconfirmed'};}
  finally{running=false;state.syncing=false;emit();if(!equal(state.local,state.base)&&!state.conflicts.length)schedule();}
 }
 // The existing exclusive write barrier lets an in-flight fetch finish while holding
 // its merge until the local IndexedDB transaction has committed or aborted.
 async function exclusiveWrite(work){
  if(!state.ready||disposed||(running&&!normalSync)||transferRunning)throw Error('The workspace is busy. Try again shortly.');
  transferRunning=true;
  let settled;
  transferSettled=new Promise(resolve=>{settled=resolve;});
  try{
   await persisting.catch(()=>{});
   return await work();
  }finally{transferRunning=false;settled();}
 }
 async function stageHistory(prepare){
  const result=await exclusiveWrite(async()=>{
   if(!state.joined||state.conflicts.length)throw Error('Review shared changes before saving. Your draft is kept.');
   const data=prepare(state.local);
   if(data===state.local && cachedLocal===state.local)return {changed:false};
   const local=validateWorkspace(sharedData(data));
   // local and base in one transaction are the existing recoverable outbox.
   const next={...state,local,saving:false,status:'Saved on this device'};
   try{await cache.write(next,state.transfers?.generation,cachedLocal);}
   catch(e){
    if(e?.code==='stale-device-data')throw e;
    throw Object.assign(Error('Couldn’t save attendance'),{code:'device-write'});
   }
   cachedLocal=local;
   state.local=local;
   state.status=next.status;
   emit();
   return {changed:true};
  });
  // No extra confirmation read or wait loop. A busy sync already merges and schedules
  // any changes that were not part of its submitted snapshot.
  if(!disposed && result.changed && globalThis.navigator?.onLine!==false){
   if(running)schedule();
   else void sync({manual:false});
  }
  return result;
 }
 async function saveTransfer(prepare){
  return exclusiveWrite(async()=>{
   const {data,receipt}=prepare(state);
   const local=data===state.local?state.local:validateWorkspace(sharedData(data));
   const history=[receipt,...(state.transfers?.history||[])].slice(0,40);
   const applied=Object.assign(Object.create(null),state.transfers?.applied);
   if(receipt.imported)applied[receipt.id]=receipt.imported;
   const recovery=local===state.local?state.transfers?.recovery:{at:receipt.at,data:state.local};
   const next={...state,local,transfers:{history,applied,recovery,generation:globalThis.crypto.randomUUID()}};
   if(local!==state.local)next.status='Leadership changes saved on this device · waiting to sync';
   try{await cache.write(next,state.transfers?.generation,cachedLocal);}
   catch(error){
    if(error?.code==='stale-device-data')throw error;
    throw Error('This transfer could not be saved on this device. Your previous data is still open.',{cause:error});
   }
   if(disposed)return receipt;
   state=next;
   cachedLocal=local;
   emit();
   if(state.joined&&!equal(state.local,state.base))schedule();
   return receipt;
  });
 }
 // Waits for any running sync to finish, then runs one fresh manual cycle. A caller that polls sync() while another
 // cycle is running gets an immediate no-op and a stale answer; this guarantees a cycle that started after the call.
 async function syncAndWait({pollMs=50,maxWaitMs=30000}={}){
  const until=Date.now()+maxWaitMs;
  while((running||transferRunning)&&!disposed&&Date.now()<until)await new Promise(resolve=>setTimeout(resolve,pollMs));
  if(disposed||running||transferRunning)return false;
  await sync({manual:true});
  return true;
 }
 // Reads live state without the deep copy getState() makes (the workspace can be several MB).
 const inspect=read=>read(state);
 // Re-writes the device copy and resolves only when that write has been confirmed (rejects otherwise).
 async function flush(){await persisting.catch(()=>{});await persist();}
 return {initialize,stageHistory,sync,syncAndWait,inspect,flush,update,saveTransfer,receiveAttendance,publish,join,resolve,recoverDraft,noteRevision,setLive,wake,getState:()=>structuredClone(state),dispose(){pendingFeedback?.ui?.close();pendingFeedback=null;disposed=true;clearTimeout(timer);clearTimeout(retryTimer);clearTimeout(bellTimer);}};
}
export function workspaceCache(){
 const db=new Promise((resolve,reject)=>{const request=indexedDB.open('caroline-shared-workspace',1);request.onupgradeneeded=()=>request.result.createObjectStore('workspace');request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});
 return {
  async read(){const database=await db;return new Promise((resolve,reject)=>{const tx=database.transaction('workspace'),r=tx.objectStore('workspace').get('3573-leaders');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});},
  async write(value,expectedTransferGeneration,expectedLocal,expectedHistory){
   const database=await db;
   return new Promise((resolve,reject)=>{
    const tx=database.transaction('workspace','readwrite'),table=tx.objectStore('workspace');
    const cached=table.get('3573-leaders');
    let stale=false;
    cached.onsuccess=()=>{
     stale=cached.result?.transfers?.generation!==expectedTransferGeneration ||
       (expectedLocal !== undefined && !equal(cached.result?.local ?? null,expectedLocal));
     // A second tab must never replace a newer, possibly unsent attendance record.
     if(expectedHistory!==undefined){
      const onDisk=cached.result?.local?.foundry?.pastEvents??null;
      if(!equal(onDisk,expectedHistory)&&!equal(onDisk,value.local?.foundry?.pastEvents??null))stale=true;
     }
     if(stale)tx.abort();
     else table.put(value,'3573-leaders');
    };
    tx.oncomplete=()=>resolve();
    tx.onerror=()=>reject(tx.error);
    tx.onabort=()=>reject(stale?Object.assign(Error('Workspace changed in another tab. Reload before saving.'),{code:'stale-device-data'}):tx.error||Error('Device save interrupted'));
   });
  },
 };
}
export async function workspaceRequest(method,input){
 let body;
 if(input&&method==='POST'){
  if(input.attendance)body=JSON.stringify(input);
  else if(typeof CompressionStream!=='undefined'){
   const stream=new Blob([JSON.stringify(input.data)]).stream().pipeThrough(new CompressionStream('gzip'));
   const bytes=new Uint8Array(await new Response(stream).arrayBuffer());let binary='';for(let i=0;i<bytes.length;i+=16384)binary+=String.fromCharCode(...bytes.subarray(i,i+16384));body=JSON.stringify({revision:input.revision,encoded:btoa(binary)});
  }else body=JSON.stringify(input);
  if(body.length>4*1024*1024)throw Error('This save is too large for this browser. Your device copy is kept; download a backup.');
 }
 const revisionCheck=method==='GET'&&input?.revision!=null;
 const workspaceSave=method==='POST'&&input?.data&&!input.attendance;
 const query=revisionCheck?'?revision='+input.revision+'&delta=1':workspaceSave?'?ack=1':'';
 const sentAt=Date.now();
 const response=await fetch('/api/workspace'+query,{method,credentials:'same-origin',headers:method==='POST'?{'Content-Type':'application/json'}:undefined,body,signal:AbortSignal.timeout(30000)});
 recordServerTime(response.headers?.get?.('date'),sentAt,Date.now());
 const data=await response.json();
 if(response.status===401)window.dispatchEvent(new Event('roster:locked'));
 if(!response.ok&&response.status!==409){
  const error=Object.assign(Error(data.error||'Connection unavailable.'),{status:response.status,code:data.code});
  if(data.code==='storage_restricted')error.retryAfterMs=300000;
  throw error;
 }
 if(workspaceSave&&response.ok&&data.confirmed===true&&!Object.hasOwn(data,'data'))return {...data,data:input.data};
 return data;
}

 // Only server-owned attribution may differ from the submitted save.
 export function sameSavedContent(actual,submitted){
  function expectedPlan(plan){
   if(!plan?.restoreVersion)return plan;
   const {restoreVersion,...current}=plan;
   return preparePlanRestoration(current,current,restoreVersion.index);
  }
  try{
   if(submitted?.talPlan?.restoreVersion)submitted={...submitted,talPlan:expectedPlan(submitted.talPlan)};
   if(submitted?.foundry?.eventPlans)submitted={...submitted,foundry:{...submitted.foundry,eventPlans:Object.fromEntries(Object.entries(submitted.foundry.eventPlans).map(([key,plan])=>[key,expectedPlan(plan)]))}};
  }catch{return false;}

  function confirmed(plan,saved){
   const request=plan?.organiserAssignment;
   if(!request)return true;
   if(saved?.organiserAssignment||saved?.attribution?.primaryOrganiser?.playerId!==request.primaryPlayerId)return false;
   const expected=[...new Set(request.supportingPlayerIds)].filter(id=>id!==request.primaryPlayerId).sort();
   const received=(saved.attribution.supportingOrganisers||[]).map(p=>p.playerId).sort();
   return equal(expected,received);
  }
  if(!confirmed(submitted?.talPlan,actual?.talPlan))return false;
  for(const [key,plan] of Object.entries(submitted?.foundry?.eventPlans||{})){
   if(!confirmed(plan,actual?.foundry?.eventPlans?.[key]))return false;
  }
  function withoutAttribution(workspace){
   if(workspace?.talPlan){
    const {attribution,organiserAssignment,...talPlan}=workspace.talPlan;
    workspace={...workspace,talPlan};
   }
   if(!workspace?.foundry?.eventPlans)return workspace;
   return {...workspace,foundry:{...workspace.foundry,eventPlans:Object.fromEntries(Object.entries(workspace.foundry.eventPlans).map(([key,plan])=>{
    const {attribution,organiserAssignment,...rest}=plan;return [key,rest];
   }))}};
  }
  return equal(withoutAttribution(actual),withoutAttribution(submitted));
 }
