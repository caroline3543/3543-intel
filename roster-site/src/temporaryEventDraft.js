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
export function writeEventDraft(storage,scope,draft){
 try{
  if(!valid(draft))return false;
  const k=key(scope),raw=JSON.stringify(draft);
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
