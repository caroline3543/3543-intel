import {ms,known,furnaceAtLeast,furnaceRank,splitKey,allianceKey,tagKey,isStale,STALE_MS} from './core.js';
import {trackedFids,isArchived} from './snapshots.js';

// ---- Alliance directory ---------------------------------------------------------
// Known Helios counts unique members with at least one confirmed Helios troop type (never troop types).
// A member with no recorded tier is unknown, not non-Helios. Tiers are the confirmed manual tiers kept per player.
const TROOP_TYPES=['infantry','lancer','marksman'];
export const tierInfo=troops=>{
 const values=TROOP_TYPES.map(k=>String(troops?.[k]||'').trim()).filter(Boolean);
 return {known:values.length>0,helios:values.some(v=>/^helios/i.test(v))};
};
export function allianceStats(store,rec){
 const roster=store.rosters[rec.key];
 const fids=roster?.fids||[];
 const board=store.boards[rec.state+':labyrinth'];
 let fc8=0,fc8Unknown=0,top100=0,tiersKnown=0,helios=0;const scores=[];
 for(const f of fids){
  const l=store.players[f]?.latest;
  if(l?.furnace?.value){if(furnaceAtLeast(l.furnace.value,'FC8'))fc8++;}else fc8Unknown++;
  const tier=tierInfo(store.players[f]?.manual?.troops);if(tier.known)tiersKnown++;if(tier.helios)helios++;
  // "State top 100" = present in the latest state Labyrinth board capture (not merely once).
  if(board&&l?.lab&&l.lab.value.rank!=null&&ms(l.lab.at)>=ms(board.observedAt)){top100++;scores.push(l.lab.value.score);}
 }
 scores.sort((a,b)=>b-a);
 const top30=board?{total:scores.slice(0,30).reduce((a,b)=>a+b,0),count:Math.min(30,scores.length),complete:scores.length>=30}:null;
 const problems=[];
 if(!roster)problems.push('No roster retrieved');
 else{
  if(rec.stats?.unknownPower)problems.push(rec.stats.unknownPower+' players without power');
  if(fc8Unknown)problems.push(fc8Unknown+' without furnace level');
 }
 if(!board)problems.push('No state Labyrinth ranking retrieved');
 else if(roster&&top100<fids.length)problems.push((fids.length-top100)+' of '+fids.length+' members outside the state top 100 (Labyrinth score unknown)');
 return {members:roster?fids.length:null,power:roster?rec.stats?.power??null:null,powerComplete:rec.stats?.powerComplete===true,fc8:roster?fc8:null,fc8Unknown,helios:roster&&tiersKnown>0?helios:null,tiersKnown,heliosLowerBound:Boolean(roster)&&tiersKnown<fids.length,
  top100Total:fids.length,
  top100:board?top100:null,top30,rosterObservedAt:roster?.observedAt||null,boardObservedAt:board?.observedAt||null,problems,
  partial:problems.length>0};
}
// The members counted by a card metric, so a tapped metric opens exactly the players behind its number.
export function metricFids(store,rec,metric){
 const fids=store.rosters[rec.key]?.fids||[];const board=store.boards[rec.state+':labyrinth'];
 return new Set(fids.filter(f=>{
  const l=store.players[f]?.latest;
  if(metric==='fc8')return Boolean(l?.furnace?.value)&&furnaceAtLeast(l.furnace.value,'FC8');
  if(metric==='helios')return tierInfo(store.players[f]?.manual?.troops).helios;
  if(metric==='top100')return Boolean(board&&l?.lab&&l.lab.value.rank!=null&&ms(l.lab.at)>=ms(board.observedAt));
  return true;
 }));
}
const ALLIANCE_SORTS={
 power:s=>s.power,members:s=>s.members,fc8:s=>s.fc8,helios:s=>s.helios,top100:s=>s.top100,top30:s=>s.top30?.total??null,
 freshness:(s,r)=>ms(r.lastSuccessAt),name:(s,r)=>r.tag,
};
export const ALLIANCE_SORT_LABELS=[['power','Alliance power'],['fc8','FC8 members'],['helios','Known Helios'],['top100','Top 100 Lab'],['members','Members'],['top30','Top 30 Labyrinth total'],['freshness','Last retrieved'],['name','Tag']];
export function nullsLast(get,dir=-1){
 return (a,b)=>{const x=get(a),y=get(b);
  const xn=x==null||Number.isNaN(x),yn=y==null||Number.isNaN(y);
  if(xn&&yn)return 0;if(xn)return 1;if(yn)return -1;
  const c=typeof x==='string'?x.localeCompare(y):x-y;return c*dir;};
}
export function allianceDirectory(store,{states=[],search='',sort='power',dir='desc',archived=false}={}){
 const q=search.trim().toLowerCase();
 const rows=Object.values(store.alliances)
  .filter(r=>Boolean(r.archivedAt)===archived&&(!states.length||states.includes(r.state)))
  .map(r=>({rec:r,stats:allianceStats(store,r)}))
  .filter(({rec})=>!q||(rec.tag+' '+rec.state+' s'+rec.state+' '+(rec.name||'')).toLowerCase().includes(q));
 const get=ALLIANCE_SORTS[sort]||ALLIANCE_SORTS.power;
 rows.sort((a,b)=>nullsLast(x=>get(x.stats,x.rec),dir==='asc'?1:-1)(a,b)||a.rec.key.localeCompare(b.rec.key));
 return rows;
}
export const trackedStates=store=>[...new Set(Object.values(store.alliances).map(r=>r.state))].sort((a,b)=>Number(a)-Number(b));

// ---- Player directory -----------------------------------------------------------
export function labGrowth(obs){
 const labs=(obs||[]).filter(o=>known(o.labScore)).sort((a,b)=>ms(a.observedAt)-ms(b.observedAt));
 if(labs.length<2||labs[0].observedAt===labs.at(-1).observedAt)return null;
 return {delta:labs.at(-1).labScore-labs[0].labScore,from:labs[0].labScore,fromAt:labs[0].observedAt,toAt:labs.at(-1).observedAt};
}
export function playerRow(store,fid){
 const p=store.players[fid],l=p?.latest||{};
 return {fid,name:l.name?.value||'Unknown',state:l.state?.value||null,
  allianceKey:l.location?.value?.status==='located'?l.location.value.allianceKey:null,
  locationStatus:l.location?.value?.status||'unknown',locationAt:l.location?.at||null,
  lab:l.lab?{score:l.lab.value.score,rank:l.lab.value.rank,scope:l.lab.value.scope,at:l.lab.at}:null,
  power:l.power?.value??null,powerAt:l.power?.at||null,furnace:l.furnace?.value||null,troopPower:l.troop?.value?.power??null,
  troopTiers:p?.manual?.troops||null,growth:labGrowth(store.observations[fid]),seenAt:l.seenAt||null,watch:p?.watch===true,
  tracked:false};
}
export function directoryFids(store,{includeArchivedAlliances=false}={}){
 const out=new Set();
 for(const r of Object.values(store.alliances)){if(r.archivedAt&&!includeArchivedAlliances)continue;for(const f of store.rosters[r.key]?.fids||[])out.add(f);}
 for(const f of trackedFids(store))out.add(f);
 for(const p of Object.values(store.players))if(p.watch)out.add(p.fid);
 return out;
}
const PLAYER_SORTS={
 lab:r=>r.lab?.score??null,
 rank:r=>r.lab?.rank??null, // lower rank first, handled by direction
 power:r=>r.power,growth:r=>r.growth?.delta??null,furnace:r=>furnaceRank(r.furnace),name:r=>r.name.toLowerCase(),
};
export const PLAYER_SORT_LABELS=[['lab','Labyrinth score'],['rank','State Labyrinth rank'],['power','City power'],['growth','Score growth'],['furnace','Furnace level'],['name','Name']];
export const defaultDir=sort=>sort==='rank'||sort==='name'?'asc':'desc';
export function playerDirectory(store,{states=[],alliances=[],search='',watchOnly=false,min=null,max=null,sort='lab',dir=null,knownOnly=false,fids=null}={}){
 const tracked=trackedFids(store);const q=search.trim().toLowerCase();
 const rows=[...directoryFids(store)].map(f=>({...playerRow(store,f),tracked:tracked.has(f)})).filter(r=>{
  if(fids&&!fids.has(r.fid))return false;
  if(states.length&&!states.includes(r.state))return false;
  if(alliances.length&&!alliances.includes(r.allianceKey))return false;
  if(watchOnly&&!r.watch)return false;
  if(q&&!(r.name.toLowerCase().includes(q)||r.fid.includes(q)))return false;
  if(knownOnly&&!r.lab)return false;
  // Range filters apply to KNOWN scores only; an unknown score is neither 0 nor in range.
  if(min!=null||max!=null){if(!r.lab)return false;if(min!=null&&r.lab.score<min)return false;if(max!=null&&r.lab.score>max)return false;}
  return true;
 });
 const d=(dir||defaultDir(sort))==='asc'?1:-1;
 const get=PLAYER_SORTS[sort]||PLAYER_SORTS.lab;
 rows.sort((a,b)=>nullsLast(get,d)(a,b)||a.name.localeCompare(b.name)||a.fid.localeCompare(b.fid));
 return rows;
}
export {allianceKey,tagKey,splitKey,isArchived,isStale,STALE_MS};
