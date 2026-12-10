import {allianceKey,splitKey,isoOrNull,ms,hash,deepFreeze,clone,newId,known,isStale,utc,locationLabel} from './core.js';
import {cohortLocations,memberStatus} from './analysis.js';
// Immutable roster snapshots, checkpoints, event collections and manual confirmations.
//
// A snapshot's `content` (membership + captured statistics) is frozen and hashed at
// capture. Everything the user may edit later (name, collection, archive state) lives
// in `snapshotMeta`, so editing never touches what was captured.

const clean=(o)=>Object.fromEntries(Object.entries(o).filter(([,v])=>v!==null&&v!==undefined));
const tiers=p=>{const t=p?.manual?.troops;return t&&['infantry','lancer','marksman'].some(k=>t[k])?clean({infantry:t.infantry,lancer:t.lancer,marksman:t.marksman,at:t.updatedAt||null}):null;};

function memberFrom(store,fid,rosterAt,key=null){
 const p=store.players[fid],l=p?.latest||{};
 const rosterObs=(store.observations[fid]||[]).filter(o=>o.kind==='roster'&&o.allianceKey).sort((a,b)=>ms(b.observedAt)-ms(a.observedAt))[0];
 return clean({
  fid,name:l.name?.value||'Unknown',state:l.state?.value||null,
  allianceKey:key,
  observedAt:rosterObs?.observedAt||rosterAt,
  power:l.power?.value??null,powerAt:l.power?.at||null,
  furnace:l.furnace?.value||null,furnaceAt:l.furnace?.at||null,
  lab:l.lab?clean({score:l.lab.value.score,rank:l.lab.value.rank,scope:l.lab.value.scope,at:l.lab.at}):null,
  troopPower:l.troop?.value?.power??null,troopPowerAt:l.troop?.at||null,troopRank:l.troop?.value?.rank??null,
  troopTiers:tiers(p),
 });
}
export function defaultSnapshotName({tag,state,checkpoint,at}){
 return '['+tag+'] S'+state+' · '+(checkpoint||'Roster')+' · '+utc(at).slice(0,10);
}
// Warning shown before capture when the roster we hold is old.
export function captureReadiness(store,key,{now=Date.now(),staleMs}={}){
 const roster=store.rosters[key];
 if(!roster)return {ready:false,reason:'no_roster',message:'No roster has been retrieved for this alliance yet. Refresh it first.'};
 const stale=isStale(roster.observedAt,now,staleMs);
 return {ready:true,stale,observedAt:roster.observedAt,retrievedAt:roster.retrievedAt,size:roster.fids.length,authoritative:roster.authoritative,
  message:stale?'This roster was last observed '+utc(roster.observedAt)+'. Refresh before capturing if players have moved.':null};
}

export function captureSnapshot(store,{key,fids=null,name=null,event=null,collectionId=null,checkpoint='Registration',now=new Date().toISOString()}){
 const roster=store.rosters[key];
 if(!roster)throw new Error('Refresh this alliance before capturing its roster.');
 const all=roster.fids;
 let selected=all;
 if(fids){
  const set=new Set(fids.map(String));
  const missing=[...set].filter(f=>!all.includes(f));
  if(missing.length)throw new Error('Some selected players are not in the latest roster: '+missing.slice(0,3).join(', '));
  selected=all.filter(f=>set.has(f));
 }
 if(!selected.length)throw new Error('Select at least one player to capture.');
 const {state,tag}=splitKey(key);
 const id=newId('snap',ms(now));
 const members=selected.map(f=>memberFrom(store,f,roster.observedAt,key)).sort((a,b)=>a.fid.localeCompare(b.fid));
 const content={id,kind:'registration',parentId:null,allianceKey:key,state,tag,checkpoint,createdAt:isoOrNull(now),
  rosterObservedAt:roster.observedAt,rosterRetrievedAt:roster.retrievedAt,rosterAuthoritative:roster.authoritative===true,
  selection:selected.length===all.length?'all':'selected',rosterSize:all.length,
  staleAtCapture:isStale(roster.observedAt,ms(now)),members,
  labKnown:members.filter(m=>m.lab&&known(m.lab.score)).length};
  content.defaultName=defaultSnapshotName({tag,state,checkpoint,at:now});
 let next={...store};
 let coll=collectionId;
 if(!coll&&event&&event.trim())({store:next,id:coll}=ensureCollection(next,event.trim(),now));
 return finish(next,content,{name:name?.trim()||content.defaultName,collectionId:coll||null,now});
}

function finish(store,content,{name,collectionId,now}){
 deepFreeze(content);
 const record={content,integrity:hash(content)};
 return {store:{...store,snapshots:{...store.snapshots,[content.id]:record},
  snapshotMeta:{...store.snapshotMeta,[content.id]:{name,collectionId,archivedAt:null,updatedAt:isoOrNull(now)}}},snapshot:record};
}

// A checkpoint freezes what we OBSERVED about the registration cohort at a later time.
// It stores its own copies of the observations, so opening it later shows exactly
// what was known then, regardless of anything refreshed afterwards.
export function captureCheckpoint(store,{snapshotId,label,now=new Date().toISOString()}){
 const root=store.snapshots[snapshotId];
 if(!root||root.content.kind!=='registration')throw new Error('Choose a registration snapshot to checkpoint.');
 const c=root.content;
 const at=isoOrNull(now);
 const loc=cohortLocations(store,root,{asOf:at});
 const roster=store.rosters[c.allianceKey];
 const cohort=new Set(c.members.map(m=>m.fid));
 const members=loc.rows.map(r=>{
  const base=memberFrom(store,r.member.fid,c.rosterObservedAt,c.allianceKey);
  return clean({...base,bucket:r.bucket,locAt:r.at,returned:r.returned||null,departedAt:r.departedAt,returnedAt:r.returnedAt,reason:r.reason,
   locKey:r.allianceKey,lastKnownKey:r.allianceKey});
 }).sort((a,b)=>a.fid.localeCompare(b.fid));
 const newPlayers=(roster?.fids||[]).filter(f=>!cohort.has(f)).map(f=>({fid:f,name:store.players[f]?.latest?.name?.value||'Unknown'}));
 const id=newId('chk',ms(now));
 const content={id,kind:'checkpoint',parentId:snapshotId,allianceKey:c.allianceKey,state:c.state,tag:c.tag,checkpoint:label||'Checkpoint',createdAt:at,
  rosterObservedAt:roster?.observedAt||null,rosterRetrievedAt:roster?.retrievedAt||null,rosterAuthoritative:roster?.authoritative===true,
  selection:c.selection,rosterSize:roster?.fids.length??null,staleAtCapture:isStale(roster?.observedAt,ms(at)),members,newPlayers,counts:loc.counts};
 content.defaultName=defaultSnapshotName({tag:c.tag,state:c.state,checkpoint:content.checkpoint,at});
 const meta=store.snapshotMeta[snapshotId]||{};
 return finish(store,content,{name:content.defaultName,collectionId:meta.collectionId||null,now});
}

// ---- Meta & collections --------------------------------------------------------
export function ensureCollection(store,name,now=new Date().toISOString()){
 const lower=name.trim().toLowerCase();
 const found=Object.values(store.collections).find(c=>c.name.toLowerCase()===lower&&!c.archivedAt);
 if(found)return {store,id:found.id};
 const id=newId('evt',ms(now));
 return {store:{...store,collections:{...store.collections,[id]:{id,name:name.trim(),event:name.trim(),createdAt:isoOrNull(now),archivedAt:null,updatedAt:isoOrNull(now)}}},id};
}
export function updateMeta(store,id,patch,now=new Date().toISOString()){
 const meta=store.snapshotMeta[id];if(!meta)throw new Error('Unknown snapshot.');
 const allowed={};for(const k of ['name','collectionId','archivedAt'])if(k in patch)allowed[k]=patch[k];
 return {...store,snapshotMeta:{...store.snapshotMeta,[id]:{...meta,...allowed,updatedAt:isoOrNull(now)}}};
}
export const archiveSnapshot=(store,id,now)=>updateMeta(store,id,{archivedAt:isoOrNull(now)||new Date().toISOString()},now);
export const restoreSnapshot=(store,id,now)=>updateMeta(store,id,{archivedAt:null},now);
export function updateCollection(store,id,patch,now=new Date().toISOString()){
 const c=store.collections[id];if(!c)throw new Error('Unknown collection.');
 const allowed={};for(const k of ['name','archivedAt'])if(k in patch)allowed[k]=patch[k];
 return {...store,collections:{...store.collections,[id]:{...c,...allowed,updatedAt:isoOrNull(now)}}};
}
// Archiving a collection archives nothing destructively: snapshots, members and
// observations are all kept; the collection simply leaves default refresh/listing.
export const archiveCollection=(store,id,now)=>updateCollection(store,id,{archivedAt:isoOrNull(now)||new Date().toISOString()},now);
export const restoreCollection=(store,id,now)=>updateCollection(store,id,{archivedAt:null},now);

export function isArchived(store,id){
 const m=store.snapshotMeta[id];if(!m)return false;
 if(m.archivedAt)return true;
 const c=m.collectionId&&store.collections[m.collectionId];
 return Boolean(c?.archivedAt);
}
export const rootSnapshots=store=>Object.values(store.snapshots).filter(s=>s.content.kind==='registration');
export const checkpointsOf=(store,rootId)=>Object.values(store.snapshots).filter(s=>s.content.parentId===rootId).sort((a,b)=>ms(a.content.createdAt)-ms(b.content.createdAt));

// Every player in any non-archived registration snapshot is tracked by stable ID,
// whatever alliance they are in now.
export function trackedFids(store,{includeArchived=false,snapshotIds=null}={}){
 const out=new Set();
 for(const s of rootSnapshots(store)){
  if(snapshotIds&&!snapshotIds.includes(s.content.id))continue;
  if(!includeArchived&&!snapshotIds&&isArchived(store,s.content.id))continue;
  for(const m of s.content.members)out.add(m.fid);
 }
 return out;
}
// Combined roster across snapshots. Identities are deduplicated by stable player ID;
// the earliest capture supplies the "at capture" statistics.
export function combinedMembers(store,ids){
 const snaps=ids.map(i=>store.snapshots[i]).filter(s=>s&&s.content.kind==='registration').sort((a,b)=>ms(a.content.createdAt)-ms(b.content.createdAt));
 const byFid=new Map();
 for(const s of snaps)for(const m of s.content.members){
  const e=byFid.get(m.fid);
  if(e)e.sources.push(s.content.id);else byFid.set(m.fid,{member:m,sources:[s.content.id]});
 }
 return {members:[...byFid.values()].map(e=>({...e.member,sources:e.sources})),snapshots:snaps.length,duplicates:snaps.reduce((n,s)=>n+s.content.members.length,0)-byFid.size};
}
// Verify no snapshot's content has changed since capture.
export function verifySnapshots(store){
 return Object.values(store.snapshots).filter(s=>hash(s.content)!==s.integrity).map(s=>s.content.id);
}

// ---- Manual confirmation with provenance --------------------------------------
// Observed membership is NOT confirmed registration or participation. A confirmation is
// a separate, explicit human assertion that records who said it and when.
export function setConfirmation(store,{snapshotId,fid,kind='registered',confirmed=true,by,note='',now=new Date().toISOString()}){
 if(!store.snapshots[snapshotId])throw new Error('Unknown snapshot.');
 if(!['registered','battle'].includes(kind))throw new Error('Unknown confirmation type.');
 const id=snapshotId+':'+fid+':'+kind;
 const at=isoOrNull(now);
 return {...store,confirmations:{...store.confirmations,[id]:{id,snapshotId,fid,kind,confirmed,by:String(by||'Unknown organiser').slice(0,60),note:String(note).slice(0,200),at,updatedAt:at,source:'manual'}}};
}
export {locationLabel,clone,allianceKey,memberStatus};

// Locations for a cohort made of one or several registration snapshots. Each player is
// judged against the alliance they were originally captured in (earliest capture wins).
export function cohortRows(store,ids,{asOf=null}={}){
 const {members}=combinedMembers(store,ids);
 const rows=members.map(m=>{
  const first=store.snapshots[m.sources[0]].content;
  return {member:m,origKey:first.allianceKey,rootId:first.id,...memberStatus(store.observations[m.fid],{orig:first.allianceKey,baselineAt:m.observedAt||first.rosterObservedAt,asOf})};
 });
 const counts={inOriginal:0,elsewhere:0,noAlliance:0,unlocated:0,returned:0};
 const places=new Map();
 for(const r of rows){counts[r.bucket]++;if(r.returned)counts.returned++;const k=r.bucket==='elsewhere'?r.allianceKey:r.bucket;places.set(k,(places.get(k)||0)+1);}
 return {rows,counts,members,places:[...places].map(([key,count])=>({key,count})).sort((a,b)=>b.count-a.count||String(a.key).localeCompare(String(b.key)))};
}
