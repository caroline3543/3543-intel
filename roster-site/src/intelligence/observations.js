import {fid as validFid,isoOrNull,ms,known,num,stable,hash,allianceKey,stateId,tagKey} from './core.js';
// Append-only observations. An observation is a dated fact about one player.
// Nothing here ever edits or removes an existing observation; newer facts are
// simply appended and "latest" is derived by observation time (not arrival time),
// so a late-arriving older cache can never overwrite a newer fact.
export const KINDS=['roster','lab','troop_power','player','unseen'];

export function makeObservation(o){
 const id=validFid(o?.fid),at=isoOrNull(o?.observedAt)||isoOrNull(o?.retrievedAt);
 if(!id||!at||!KINDS.includes(o.kind))return null;
 const out={fid:id,kind:o.kind,observedAt:at};
 for(const k of ['state','allianceKey','name','furnace','labScope','fromKey']){if(typeof o[k]==='string'&&o[k].trim())out[k]=o[k].trim();}
 for(const k of ['power','kills','troopPower'])if(known(o[k]))out[k]=Number(o[k]);
 // Exact Labyrinth score must be a whole number; anything else stays unknown.
 if(known(o.labScore)&&Number.isSafeInteger(Number(o.labScore)))out.labScore=Number(o.labScore);
 for(const k of ['labRank','troopRank'])if(Number.isInteger(Number(o[k]))&&Number(o[k])>0)out[k]=Number(o[k]);
 if(o.noAlliance===true)out.noAlliance=true;
 if(o.kind==='unseen')out.authoritative=o.authoritative===true;
 out.id=id+':'+o.kind+':'+at+':'+hash(out);
 // retrievedAt is excluded from the id so re-importing the same provider
 // capture is idempotent, but kept so we can show when we actually asked.
 out.retrievedAt=isoOrNull(o.retrievedAt)||at;
 return out;
}
const order=(a,b)=>(ms(a.observedAt)-ms(b.observedAt))||(a.id<b.id?-1:a.id>b.id?1:0);

// Returns a new store with the observations merged in (immutable by branch).
export function appendObservations(store,list){
 const next={...store,observations:{...store.observations}};
 let added=0;
 const touched=new Map();
 for(const raw of list){
  const o=raw?.id&&raw.fid?raw:makeObservation(raw);
  if(!o)continue;
  let arr=touched.get(o.fid);
  if(!arr){arr=[...(next.observations[o.fid]||[])];touched.set(o.fid,arr);}
  if(arr.some(x=>x.id===o.id))continue;
  arr.push(o);added++;
 }
 for(const [id,arr] of touched){arr.sort(order);next.observations[id]=arr;}
 if(added){
  next.players={...next.players};
  for(const id of touched.keys())next.players[id]={...blankPlayer(id),...next.players[id],latest:deriveLatest(next.observations[id])};
 }
 return {store:next,added};
}
export const blankPlayer=id=>({fid:id,watch:false,manual:{},updatedAt:null,latest:null,lookup:null});

// Derive the latest known picture per field. Each field carries the observation time
// it came from, so a stale Labyrinth score is never mistaken for a fresh power value.
export function deriveLatest(obs){
 const latest={name:null,power:null,furnace:null,kills:null,lab:null,troop:null,state:null,location:null,seenAt:null};
 const pick=(field,o,value)=>{const cur=latest[field];if(!cur||ms(o.observedAt)>=ms(cur.at))latest[field]={value,at:o.observedAt,retrievedAt:o.retrievedAt};};
 for(const o of obs||[]){
  if(!latest.seenAt||ms(o.observedAt)>ms(latest.seenAt))latest.seenAt=o.observedAt;
  if(o.name)pick('name',o,o.name);
  if(known(o.power))pick('power',o,o.power);
  if(o.furnace)pick('furnace',o,o.furnace);
  if(known(o.kills))pick('kills',o,o.kills);
  if(o.state&&o.kind!=='unseen')pick('state',o,o.state);
  if(known(o.labScore))pick('lab',o,{score:o.labScore,rank:o.labRank??null,scope:o.labScope||null});
  if(known(o.troopPower))pick('troop',o,{power:o.troopPower,rank:o.troopRank??null});
  const loc=locationOf(o);
  if(loc){
   const cur=latest.location;
   // At equal observation times, positive evidence (located / none) outranks "not listed".
   if(!cur||ms(o.observedAt)>ms(cur.at)||(ms(o.observedAt)===ms(cur.at)&&locPriority(loc)>=locPriority(cur.value)))latest.location={value:loc,at:o.observedAt,retrievedAt:o.retrievedAt};
  }
 }
 return latest;
}
// What one observation says about where the player is.
//   located   — seen in alliance X (X may be an untracked or other-state alliance)
//   none      — observed to have no alliance
//   unseen    — NOT listed in X's latest roster; we do not know where they went
export const locPriority=loc=>loc?.status==='located'?3:loc?.status==='none'?2:1;
export function locationOf(o){
 if(o.kind==='unseen')return {status:'unseen',allianceKey:o.allianceKey||null,authoritative:o.authoritative===true};
 if(o.noAlliance)return {status:'none',allianceKey:null,state:o.state||null};
 if(o.allianceKey)return {status:'located',allianceKey:o.allianceKey,state:o.state||null};
 return null;
}
export function lastLocatedAt(obs,{before=null}={}){
 let found=null;
 for(const o of obs||[]){const loc=locationOf(o);if(loc&&loc.status!=='unseen'&&(before==null||ms(o.observedAt)<=ms(before))&&(!found||ms(o.observedAt)>=ms(found.observedAt)))found=o;}
 return found;
}
export {stable,num,allianceKey,stateId,tagKey};
