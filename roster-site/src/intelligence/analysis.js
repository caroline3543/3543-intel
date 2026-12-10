import {ms,known,furnaceRank,isStale,allianceKey,splitKey,STALE_MS} from './core.js';
import {locationOf,locPriority} from './observations.js';
// Pure analysis over append-only observations and immutable snapshots.
// Rule that governs everything here: only OBSERVED facts are reported. We never
// invent a move that happened between two manual refreshes, and a player we cannot
// locate is "unlocated" — not deleted, transferred, inactive or zero strength.

export const BUCKETS=['inOriginal','elsewhere','noAlliance','unlocated'];
export const BUCKET_LABEL={inOriginal:'In original alliance',elsewhere:'Elsewhere',noAlliance:'No alliance',unlocated:'Unlocated'};

// Positive evidence a player is NOT in `orig`: located elsewhere, no alliance, or an
// AUTHORITATIVE unseen. A non-authoritative unseen is only "not listed", not a departure.
function departureEvidence(o,orig){
 const loc=locationOf(o);
 if(!loc)return false;
 if(loc.status==='located')return loc.allianceKey!==orig;
 if(loc.status==='none')return true;
 return loc.status==='unseen'&&loc.allianceKey===orig&&loc.authoritative===true;
}

// Where is cohort member `fid` as of `asOf` (default: now)? `baseline` is when the
// member was last confirmed in the original alliance (the snapshot's observation).
export function memberStatus(observations,{orig,baselineAt,asOf=null}){
 const list=(observations||[]).filter(o=>asOf==null||ms(o.observedAt)<=ms(asOf));
 let current=null;
 for(const o of list){const loc=locationOf(o);if(!loc)continue;if(!current||ms(o.observedAt)>ms(current.o.observedAt)||(ms(o.observedAt)===ms(current.o.observedAt)&&locPriority(loc)>=locPriority(current.loc)))current={o,loc};}
 let bucket='unlocated',reason='No observation of this player after capture.';
 if(current){
  const {loc,o}=current;
  if(loc.status==='located'&&loc.allianceKey===orig){bucket='inOriginal';reason=null;}
  else if(loc.status==='located'){bucket='elsewhere';reason=null;}
  else if(loc.status==='none'){bucket='noAlliance';reason=null;}
  else{bucket='unlocated';reason=loc.authoritative?'Not in the original alliance roster; new location not yet found.':'Not listed in the latest roster (roster completeness unverified); new location not yet found.';}
  if(bucket==='unlocated'&&o.kind==='unseen'&&loc.allianceKey!==orig)reason='Last seen elsewhere, then not listed; location not yet found.';
 }
 // "Returned" requires an observed departure AFTER capture and a later observed return.
 let departedAt=null,returnedAt=null;
 const after=list.filter(o=>ms(o.observedAt)>ms(baselineAt)).sort((a,b)=>ms(a.observedAt)-ms(b.observedAt));
 for(const o of after){
  if(departedAt==null&&departureEvidence(o,orig)){departedAt=o.observedAt;continue;}
  if(departedAt!=null&&returnedAt==null){const l=locationOf(o);if(l?.status==='located'&&l.allianceKey===orig)returnedAt=o.observedAt;}
 }
 const returned=bucket==='inOriginal'&&departedAt!=null&&returnedAt!=null;
 return {bucket,reason,allianceKey:current?.loc.status==='located'?current.loc.allianceKey:null,
  at:current?.o.observedAt||null,observedKind:current?.o.kind||null,departedAt,returnedAt:returned?returnedAt:null,returned};
}

// Summarise a whole cohort. `members` are snapshot members; `lookup(fid)` gives observations.
export function cohortLocations(store,snapshot,{asOf=null}={}){
 const c=snapshot.content||snapshot;
 const rows=c.members.map(m=>({member:m,...memberStatus(store.observations[m.fid],{orig:c.allianceKey,baselineAt:m.observedAt||c.rosterObservedAt,asOf})}));
 const counts={inOriginal:0,elsewhere:0,noAlliance:0,unlocated:0,returned:0};
 for(const r of rows){counts[r.bucket]++;if(r.returned)counts.returned++;}
 // Elsewhere breakdown is state-qualified: [TAG] S1234 stays distinct from [TAG] S5678.
 const places=new Map();
 for(const r of rows){
  const k=r.bucket==='elsewhere'?r.allianceKey:r.bucket;
  places.set(k,(places.get(k)||0)+1);
 }
 return {rows,counts,places:[...places].map(([key,count])=>({key,count})).sort((a,b)=>b.count-a.count||String(a.key).localeCompare(String(b.key)))};
}

// Pre-battle regrouping: original registration cohort vs the original alliance's latest roster.
export function regroup(store,snapshot,{asOf=null}={}){
 const c=snapshot.content||snapshot;
 const loc=cohortLocations(store,snapshot,{asOf});
 const cohort=new Set(c.members.map(m=>m.fid));
 const roster=store.rosters[c.allianceKey];
 const newPlayers=(roster?.fids||[]).filter(f=>!cohort.has(f));
 return {
  present:loc.rows.filter(r=>r.bucket==='inOriginal'),
  elsewhere:loc.rows.filter(r=>r.bucket==='elsewhere'||r.bucket==='noAlliance'),
  unlocated:loc.rows.filter(r=>r.bucket==='unlocated'),
  returned:loc.rows.filter(r=>r.returned),
  newPlayers,rosterObservedAt:roster?.observedAt||null,counts:loc.counts,total:c.members.length,
 };
}

// ---- Strength ---------------------------------------------------------------
const METRICS=[
 ['lab','Labyrinth score',m=>m.lab?.score,l=>l.lab?.value?.score,m=>m.lab?.at,l=>l.lab?.at],
 ['power','City power',m=>m.power,l=>l.power?.value,m=>m.powerAt,l=>l.power?.at],
 ['troopPower','Troop power',m=>m.troopPower,l=>l.troop?.value?.power,m=>m.troopPowerAt,l=>l.troop?.at],
];
export const strengthMetrics=METRICS.map(m=>({key:m[0],label:m[1]}));
const pct=(delta,base)=>base>0?delta/base*100:null; // zero baseline => no percentage, never Infinity

export function strength(store,members,{topN=[10,30],now=Date.now()}={}){
 const result={cohort:members.length,metrics:{},furnace:null,tiers:null,improvements:{},declines:{}};
 for(const [key,label,base,cur,baseAt,curAt] of METRICS){
  const rows=[];let missingBase=0,missingLatest=0,stale=0,older=0;
  for(const m of members){
   const b=base(m),latest=store.players[m.fid]?.latest||{},l=cur(latest);
   if(!known(b)){missingBase++;continue;}
   if(!known(l)){missingLatest++;continue;}
   // Comparable only when the latest value is not older than the captured one.
   if(ms(curAt(latest))!=null&&ms(baseAt(m))!=null&&ms(curAt(latest))<ms(baseAt(m))){older++;continue;}
   if(isStale(curAt(latest),now))stale++;
   rows.push({fid:m.fid,name:m.name,base:Number(b),latest:Number(l),delta:Number(l)-Number(b)});
  }
  const bt=rows.reduce((n,r)=>n+r.base,0),lt=rows.reduce((n,r)=>n+r.latest,0);
  const metric={label,matched:rows.length,cohort:members.length,missingBase,missingLatest,olderThanBaseline:older,stale,
   baseline:bt,latest:lt,delta:lt-bt,percent:rows.length?pct(lt-bt,bt):null,zeroBaseline:rows.length>0&&bt===0,
   upgraded:rows.filter(r=>r.delta>0).length,declined:rows.filter(r=>r.delta<0).length,unchanged:rows.filter(r=>r.delta===0).length,top:{}};
  // Top-N is a FIXED set of identities (the top N at capture), compared with themselves now.
  const ranked=members.filter(m=>known(base(m))).sort((a,b)=>base(b)-base(a)||a.fid.localeCompare(b.fid));
  for(const n of topN){
   const ids=ranked.slice(0,n),byId=new Map(rows.map(r=>[r.fid,r]));
   const matched=ids.map(m=>byId.get(m.fid)).filter(Boolean);
   const b=matched.reduce((s,r)=>s+r.base,0),l=matched.reduce((s,r)=>s+r.latest,0);
   metric.top[n]={requested:n,available:ids.length,matched:matched.length,baseline:b,latest:l,delta:l-b,percent:matched.length?pct(l-b,b):null,
    capturedTotal:ids.reduce((s,m)=>s+Number(base(m)),0),complete:ids.length===n&&matched.length===n};
  }
  result.metrics[key]=metric;
  result.improvements[key]=[...rows].sort((a,b)=>b.delta-a.delta||a.fid.localeCompare(b.fid)).filter(r=>r.delta>0).slice(0,5);
  result.declines[key]=[...rows].sort((a,b)=>a.delta-b.delta||a.fid.localeCompare(b.fid)).filter(r=>r.delta<0).slice(0,5);
 }
 // Furnace: matched players only, on the provider's ordered scale.
 const fr=[];let fMissing=0;
 for(const m of members){
  const b=furnaceRank(m.furnace),l=furnaceRank(store.players[m.fid]?.latest?.furnace?.value);
  if(b==null||l==null){fMissing++;continue;}
  fr.push({fid:m.fid,name:m.name,from:m.furnace,to:store.players[m.fid].latest.furnace.value,steps:l-b});
 }
 result.furnace={matched:fr.length,cohort:members.length,missing:fMissing,upgraded:fr.filter(r=>r.steps>0).length,downgraded:fr.filter(r=>r.steps<0).length,
  largest:[...fr].sort((a,b)=>b.steps-a.steps).filter(r=>r.steps>0).slice(0,5)};
 // Troop tiers are manual intelligence only: report coverage, never an estimate.
 const withTiers=members.filter(m=>m.troopTiers&&Object.values(m.troopTiers).some(Boolean));
 const changed=[];
 for(const m of withTiers){
  const now=store.players[m.fid]?.manual?.troops;
  if(!now)continue;
  const diffs=['infantry','lancer','marksman'].filter(k=>m.troopTiers[k]&&now[k]&&m.troopTiers[k]!==now[k]);
  if(diffs.length)changed.push({fid:m.fid,name:m.name,diffs:diffs.map(k=>({troop:k,from:m.troopTiers[k],to:now[k]}))});
 }
 result.tiers={knownAtCapture:withTiers.length,cohort:members.length,changed};
 return result;
}

// ---- Observed changes feed -----------------------------------------------------
// Compare each player's consecutive observations of the same field.
export function changesFor(store,fids,{since=null}={}){
 const events=[];
 for(const fid of fids){
  const obs=store.observations[fid]||[];
  const prev={name:null,furnace:null,lab:null,state:null,loc:null};
  for(const o of obs){
   const at=o.observedAt,push=(type,before,after,extra={})=>{if(since==null||ms(at)>=ms(since))events.push({fid,at,type,before,after,previousAt:extra.previousAt||null,id:fid+':'+type+':'+at+':'+String(after)});};
   if(o.name){if(prev.name&&prev.name.v!==o.name)push('name',prev.name.v,o.name,{previousAt:prev.name.at});if(!prev.name||ms(at)>=ms(prev.name.at))prev.name={v:o.name,at};}
   if(o.furnace){if(prev.furnace&&prev.furnace.v!==o.furnace&&furnaceRank(prev.furnace.v)!=null)push('furnace',prev.furnace.v,o.furnace,{previousAt:prev.furnace.at});if(!prev.furnace||ms(at)>=ms(prev.furnace.at))prev.furnace={v:o.furnace,at};}
   if(known(o.labScore)){if(prev.lab&&prev.lab.v!==o.labScore)push('lab',prev.lab.v,o.labScore,{previousAt:prev.lab.at});if(!prev.lab||ms(at)>=ms(prev.lab.at))prev.lab={v:o.labScore,at};}
   if(o.state&&o.kind!=='unseen'){if(prev.state&&prev.state.v!==o.state)push('state',prev.state.v,o.state,{previousAt:prev.state.at});if(!prev.state||ms(at)>=ms(prev.state.at))prev.state={v:o.state,at};}
   const loc=locationOf(o);
   if(loc&&loc.status!=='unseen'){
    const key=loc.status==='none'?null:loc.allianceKey;
    if(prev.loc&&prev.loc.key!==key)push('alliance',prev.loc.key,key,{previousAt:prev.loc.at});
    if(!prev.loc||ms(at)>=ms(prev.loc.at))prev.loc={key,at};
   }
  }
 }
 return events.sort((a,b)=>ms(b.at)-ms(a.at)||a.id.localeCompare(b.id));
}
export {STALE_MS,allianceKey,splitKey};
