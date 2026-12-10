import {known,ms,furnaceRank,exactNumber} from './core.js';
import {combinedMembers,isArchived} from './snapshots.js';
import {labyrinth} from '../tal/labyrinth.js';
import {plannedMemberIds} from '../../../src/services/talRosterService.js';
import {troopProfile} from '../compare/troops.js';
// Compare adapters. Each source becomes a flat list of members with exact values and
// their observation times, so the existing Compare workspace can treat live alliances,
// snapshots, combined snapshots, checkpoints and our own teams uniformly.
// Own-team sources are READ-ONLY views of own-state records; nothing here writes back.

const live=(store,f)=>{const p=store.players[f],l=p?.latest||{};return {fid:f,name:l.name?.value||'Unknown',power:l.power?.value??null,powerAt:l.power?.at||null,lab:l.lab?.value.score??null,labAt:l.lab?.at||null,labScope:l.lab?.value.scope||null,furnace:l.furnace?.value||null,troopPower:l.troop?.value?.power??null,troops:troopProfile(p?.manual?.troops),troopsAt:p?.manual?.troops?.updatedAt||null,observedAt:l.seenAt||null};};
const cap=m=>({fid:m.fid,name:m.name,power:m.power??null,powerAt:m.powerAt||null,lab:m.lab?.score??null,labAt:m.lab?.at||null,labScope:m.lab?.scope||null,furnace:m.furnace||null,troopPower:m.troopPower??null,troops:troopProfile(m.troopTiers),troopsAt:m.troopTiers?.at||null,observedAt:m.observedAt||null});

export function sourceMembers(store,src,{players=[],plan=null}={}){
 switch(src.type){
  case 'alliance':{
   const r=store.rosters[src.key];
   if(!r)return {label:src.key,members:[],note:'No roster retrieved.',observedAt:null,kind:'live'};
   return {label:'['+src.key.split(':')[1]+'] S'+src.key.split(':')[0]+' · live',members:r.fids.map(f=>live(store,f)),observedAt:r.observedAt,kind:'live'};
  }
  case 'snapshot':{
   const s=store.snapshots[src.id];if(!s)return {label:'Missing snapshot',members:[],kind:'snapshot'};
   const c=s.content,name=store.snapshotMeta[src.id]?.name||c.defaultName;
   if(src.mode==='latest'&&c.kind==='registration')return {label:name+' · latest',members:c.members.map(m=>live(store,m.fid)),observedAt:null,kind:'snapshot-latest'};
   return {label:name+(c.kind==='checkpoint'?'':' · at capture'),members:c.members.map(cap),observedAt:c.rosterObservedAt,kind:'snapshot'};
  }
  case 'collection':{
   const ids=Object.entries(store.snapshotMeta).filter(([id,m])=>m.collectionId===src.id&&store.snapshots[id]?.content.kind==='registration'&&(src.includeArchived||!m.archivedAt)).map(([id])=>id);
   const {members,duplicates}=combinedMembers(store,ids);
   const name=store.collections[src.id]?.name||'Collection';
   if(src.mode==='latest')return {label:name+' · combined · latest',members:members.map(m=>live(store,m.fid)),observedAt:null,kind:'combined-latest',duplicates,snapshots:ids.length};
   return {label:name+' · combined · at capture',members:members.map(cap),observedAt:null,kind:'combined',duplicates,snapshots:ids.length};
  }
  case 'team':{
   const team=plan?.teams?.find(t=>t.id===src.id);
   if(!team)return {label:'Team',members:[],kind:'own-team'};
   const ids=plannedMemberIds(team);
   const mem=players.filter(p=>ids.has(p.id)).map(p=>{const l=labyrinth(p);return {fid:String(p.fid||p.id),name:p.username||p.alias||'Unknown',power:known(p.power)?Number(p.power):known(p.providerStats?.power)?Number(p.providerStats.power):null,
    lab:l.score,labAt:p.providerRankings?.labyrinth?.retrievedAt||null,labScope:l.score!=null?'state:3573':null,furnace:p.furnaceLevel||null,troopPower:null,troops:troopProfile(p.troops),observedAt:p.providerRankings?.labyrinth?.retrievedAt||p.profileLastUpdated||null};});
   return {label:'Our team · '+(team.host||'')+' Legion '+(team.number??''),members:mem,observedAt:null,kind:'own-team'};
  }
  default:return {label:'Unknown source',members:[],kind:'unknown'};
 }
}
const sum=a=>a.reduce((n,v)=>n+v,0);
export function summarize(source){
 const m=source.members,n=m.length;
 const labs=m.map(x=>x.lab).filter(known).map(Number).sort((a,b)=>b-a);
 const powers=m.map(x=>x.power).filter(known).map(Number);
 const troop=m.map(x=>x.troopPower).filter(known).map(Number);
 const times=m.flatMap(x=>[x.labAt,x.powerAt,x.observedAt]).map(ms).filter(t=>t!=null);
 const top=k=>labs.length>=k?{count:k,total:sum(labs.slice(0,k)),complete:true}:null;
 const totalLab=sum(labs);
 const furn=m.map(x=>furnaceRank(x.furnace)).filter(v=>v!=null);
 return {label:source.label,kind:source.kind,players:n,
  lab:{known:labs.length,missing:n-labs.length,total:totalLab,top8:top(8),top30:top(30),top8Share:labs.length>=8&&totalLab>0?sum(labs.slice(0,8))/totalLab:null},
  power:{known:powers.length,missing:n-powers.length,total:sum(powers),average:powers.length?sum(powers)/powers.length:null},
  troopPower:{known:troop.length,missing:n-troop.length,total:sum(troop)},
  furnace:{known:furn.length,fc8:m.filter(x=>furnaceRank(x.furnace)>=108).length},
  observed:{from:times.length?new Date(Math.min(...times)).toISOString():null,to:times.length?new Date(Math.max(...times)).toISOString():null},
  duplicates:source.duplicates??0,note:source.note||null};
}
// Percentage lead of a over b; null when the lower side is zero (never Infinity).
export function lead(a,b){
 if(a==null||b==null)return null;
 if(a===b)return {winner:-1,percent:0};
 const lo=Math.min(a,b);return {winner:a>b?0:1,percent:lo>0?(Math.max(a,b)-lo)/lo*100:null};
}
export {exactNumber,isArchived};
