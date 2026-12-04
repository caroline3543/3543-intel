import {mergeEventWorkspace} from './sharedWorkspace.js';
import {sameWorkspaceValue,validateWorkspace} from '../shared/workspace.js';
// Durable event drafts are deliberately separate from expiring API observations.
// Callers must supply an authenticated, stable workspace and principal scope.
function key(scope){
 if(!scope||typeof scope.workspace!=='string'||!scope.workspace.trim()||typeof scope.principal!=='string'||!scope.principal.trim())throw new Error('Missing draft scope');
 return 'caroline3573:event-draft:v1:'+JSON.stringify([scope.workspace,scope.principal]);
}
function valid(draft){
 return draft&&typeof draft==='object'&&typeof draft.id==='string'&&draft.id.length>0&&Number.isSafeInteger(draft.revision)&&draft.revision>=0&&draft.base&&typeof draft.base==='object'&&draft.plan&&typeof draft.plan==='object';
}
export function readEventDraft(storage,scope){
 try{
  const raw=storage.getItem(key(scope));
  if(raw===null)return {status:'empty'};
  const draft=JSON.parse(raw);
  return valid(draft)?{status:'available',draft}:{status:'invalid'};
 }catch{return {status:'unavailable'};}
}
export function writeEventDraft(storage,scope,draft,expected){
 try{
  if(!valid(draft))return false;
  const k=key(scope),raw=JSON.stringify(draft);
  if(expected!==undefined&&storage.getItem(k)!==(expected===null?null:JSON.stringify(expected)))return false;
  storage.setItem(k,raw);
  return storage.getItem(k)===raw;
 }catch{return false;}
}
// Never remove a different draft written since the caller last read it.
export function discardEventDraft(storage,scope,expected){
 try{
  const k=key(scope),raw=storage.getItem(k);
  if(raw===null||!valid(expected)||raw!==JSON.stringify(expected))return false;
  storage.removeItem(k);
  return storage.getItem(k)===null;
 }catch{return false;}
}

// Conservative recovery: only event storage is eligible, never temporary player observations.
export function prepareDraftRecovery(draft,shared,revision){
 if(!valid(draft)||!Number.isSafeInteger(revision)||revision<draft.revision)return {status:'blocked'};
 try{
  validateWorkspace(shared);
  const base={...shared,foundry:draft.base.foundry};
  const mine={...shared,foundry:draft.plan.foundry};
  const merged=mergeEventWorkspace(base,mine,shared);
  if(merged.conflicts.length)return {status:'conflict',conflicts:merged.conflicts};
  // Do not introduce assignments for players not present in confirmed shared records.
  const ids=new Set(shared.players.filter(p=>p.membershipStatus!=='transferred_out').map(p=>p.id));
  for(const [key,plan] of Object.entries(merged.data.foundry?.eventPlans||{})){
   const old=shared.foundry?.eventPlans?.[key];
   if(sameWorkspaceValue(old,plan))continue;
   for(const field of ['registrations','teams','assignments','powerByPlayer']){
    for(const [id,value] of Object.entries(plan[field]||{})){
     if(!ids.has(id)&&!sameWorkspaceValue(value,old?.[field]?.[id]))return {status:'blocked'};
    }
   }
  }
  if(sameWorkspaceValue(merged.data,shared))return {status:'already-shared'};
  return {status:'ready',data:merged.data};
 }catch{return {status:'blocked'};}
}

export async function recoverStoredEventDraft(storage,scope,draft,locks,recover){
 if(!locks?.request)return {status:'unsupported'};
 return locks.request('3573:event-draft:'+JSON.stringify(scope),async()=>{
  const local=readEventDraft(storage,scope);
  if(local.status!=='available'||!sameWorkspaceValue(local.draft,draft))return {status:'local-conflict'};
  const result=await recover(draft);
  if(!['saved','already-shared'].includes(result?.status))return result;
  if(!discardEventDraft(storage,scope,local.draft))return {status:'cleanup-failed'};
  return result;
 });
}
