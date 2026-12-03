// Temporary observations are never part of the shared workspace or its sync queue.
const KEY='caroline3573:temporary-rosters:v1';
const MAX_AGE=3600000;
export function loadTemporaryRosters(storage,now=Date.now()){
 try{
  const raw=JSON.parse(storage.getItem(KEY)||'null');
  if(!raw||!Number.isFinite(raw.at)||raw.at>now||now-raw.at>=MAX_AGE||!Array.isArray(raw.entries)){storage.removeItem(KEY);return null;}
  return new Map(raw.entries);
 }catch{return null;}
}
export function saveTemporaryRosters(storage,snapshots,now=Date.now()){
 try{
  if(!snapshots){storage.removeItem(KEY);return true;}
  storage.setItem(KEY,JSON.stringify({at:now,entries:[...snapshots]}));return true;
 }catch{return false;}
}
