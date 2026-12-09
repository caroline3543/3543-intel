import {sourceMembers} from '../intelligence/compare.js';
import {rootSnapshots,checkpointsOf,isArchived} from '../intelligence/snapshots.js';
import {known,ms,isoOrNull,splitKey,tagKey} from '../intelligence/core.js';
import {troopProfile} from './troops.js';
import {labyrinth} from '../tal/labyrinth.js';

// One catalogue and one resolver for every comparable source. Each source resolves to the
// same shape, so the comparison engine never needs to know where the members came from.
// Resolving only READS source records; nothing here writes to Members, Intelligence or Events.
export const MIN_SOURCES=2,MAX_SOURCES=4;
export const OWN_STATE='3573';

export const sourceId={
 own:tag=>'own:'+tagKey(tag),
 alliance:key=>'alliance:'+key,
 external:(state,tag)=>'ext:'+String(state).trim()+':'+String(tag).trim(),
 snapshot:(id,mode='capture')=>'snap:'+id+':'+mode,
 collection:(id,mode='capture')=>'coll:'+id+':'+mode,
 team:id=>'team:'+id,
};
export function parseSourceId(id){
 const s=String(id||'');
 const i=s.indexOf(':');if(i<0)return null;
 const type=s.slice(0,i),rest=s.slice(i+1);
 if(type==='own'&&rest)return {type,tag:rest};
 if(type==='alliance'&&rest.includes(':'))return {type,key:rest};
 if(type==='ext'&&rest.includes(':')){const j=rest.indexOf(':');return {type,state:rest.slice(0,j),tag:rest.slice(j+1)};}
 if(type==='snap'||type==='coll'){const j=rest.lastIndexOf(':');return j>0?{type,id:rest.slice(0,j),mode:rest.slice(j+1)==='latest'?'latest':'capture'}:null;}
 if(type==='team'&&rest)return {type,id:rest};
 return null;
}
export const validSelection=ids=>Array.isArray(ids)&&ids.length>=MIN_SOURCES&&ids.length<=MAX_SOURCES&&new Set(ids).size===ids.length&&ids.every(i=>parseSourceId(i));

const dayLabel=iso=>{const t=isoOrNull(iso);return t?t.slice(0,10):null;};
function times(members,extra=[]){
 const t=[...members.flatMap(m=>[m.labAt,m.powerAt,m.observedAt,m.troopsAt]),...extra].map(ms).filter(v=>v!=null);
 return {from:t.length?new Date(Math.min(...t)).toISOString():null,to:t.length?new Date(Math.max(...t)).toISOString():null};
}
function ownMembers(players,tag){
 const seen=new Set(),out=[];
 for(const p of players){
  if(p.membershipStatus==='transferred_out'||tagKey(p.allianceTag)!==tagKey(tag))continue;
  const fid=String(p.fid||p.id||'');
  if(!fid||seen.has(fid))continue;seen.add(fid);
  const l=labyrinth(p);
  const power=known(p.power)?Number(p.power):known(p.providerStats?.power)?Number(p.providerStats.power):null;
  out.push({fid,name:p.username||p.alias||'Unknown',power,powerAt:p.providerStats?.retrievedAt||null,lab:l.score,labAt:p.providerRankings?.labyrinth?.retrievedAt||null,
   labScope:l.score!=null?'state:'+OWN_STATE:null,furnace:p.furnaceLevel||null,troops:troopProfile(p.troops),troopsAt:null,observedAt:p.profileLastUpdated||p.providerStats?.retrievedAt||null});
 }
 return out;
}
const base=(o)=>({note:null,duplicates:0,capturedAt:null,refreshedAt:null,current:false,missing:false,association:null,...o});

export function resolveSource(id,ctx){
 const {store,players=[],plan=null,external={}}=ctx;
 const p=parseSourceId(id);
 if(!p)return base({id,type:'unknown',group:'saved',title:'Unknown source',tag:null,state:null,kindLabel:'Unavailable',members:[],missing:true,note:'This source could not be read.'});
 if(p.type==='own'){
  const members=ownMembers(players,p.tag),t=times(members);
  return base({id,type:'own',group:'own',title:p.tag,tag:p.tag,state:OWN_STATE,kindLabel:'Current alliance · our state',current:true,members,observedFrom:t.from,observedTo:t.to,refreshedAt:t.to,
   missing:!members.length,note:members.length?null:'No members are recorded for this alliance.'});
 }
 if(p.type==='ext'){
  const e=external[id];
  const members=e?.members||[];
  return base({id,type:'ext',group:'tracked',title:p.tag,tag:p.tag,state:p.state,kindLabel:'Current alliance · looked up',current:true,members,
   observedFrom:e?.retrievedAt||null,observedTo:e?.retrievedAt||null,refreshedAt:e?.retrievedAt||null,missing:!e,note:e?null:'This alliance has not been looked up in this session.'});
 }
 if(!store)return base({id,type:p.type,group:'saved',title:'Saved intelligence',tag:null,state:null,kindLabel:'Unavailable',members:[],missing:true,note:'Saved intelligence is not available.'});
 if(p.type==='alliance'){
  const rec=store.alliances[p.key],roster=store.rosters[p.key];
  const {state,tag}=splitKey(p.key);
  if(!rec||!roster)return base({id,type:'alliance',group:'tracked',title:tag,tag,state,kindLabel:'Current alliance · tracked',current:true,members:[],missing:true,note:'No roster has been retrieved for this alliance yet.'});
  const r=sourceMembers(store,{type:'alliance',key:p.key},{players,plan});const t=times(r.members,[roster.observedAt]);
  return base({id,type:'alliance',group:'tracked',title:tag,tag,state,kindLabel:'Current alliance · tracked',current:true,members:r.members,observedFrom:t.from,observedTo:roster.observedAt||t.to,refreshedAt:roster.retrievedAt||null,
   authoritative:roster.authoritative===true});
 }
 if(p.type==='snap'){
  const s=store.snapshots[p.id];
  if(!s)return base({id,type:'snap',group:'saved',title:'Missing snapshot',tag:null,state:null,kindLabel:'Saved team',members:[],missing:true,note:'This saved roster is no longer available.'});
  const c=s.content,name=store.snapshotMeta[p.id]?.name||c.defaultName;
  const mode=c.kind==='registration'?p.mode:'capture';
  const r=sourceMembers(store,{type:'snapshot',id:p.id,mode},{players,plan});
  const t=times(r.members,[c.rosterObservedAt]);
  const checkpoint=c.kind==='checkpoint';
  let association=null;
  if(mode==='latest'){
   const a={original:c.allianceKey,sameAlliance:0,elsewhere:0,noAlliance:0,unknown:0};
   for(const m of c.members){const loc=store.players[m.fid]?.latest?.location?.value;
    if(!loc||loc.status==='unseen')a.unknown++;else if(loc.status==='none')a.noAlliance++;else if(loc.allianceKey===c.allianceKey)a.sameAlliance++;else a.elsewhere++;}
   association=a;
  }
  return base({id,type:'snap',group:'saved',title:c.tag||name,tag:c.tag||null,state:c.state||null,subtitle:name,
   kindLabel:checkpoint?'Historical checkpoint':mode==='latest'?'Saved team · latest data':'Saved team · when saved',current:false,mode,members:r.members,capturedAt:c.createdAt||null,
   observedFrom:mode==='latest'?t.from:(c.rosterObservedAt||t.from),observedTo:mode==='latest'?t.to:(c.rosterObservedAt||t.to),refreshedAt:null,
   rosterSizeAtCapture:c.rosterSize??null,association,duplicates:0});
 }
 if(p.type==='coll'){
  const col=store.collections[p.id];
  if(!col)return base({id,type:'coll',group:'saved',title:'Missing collection',tag:null,state:null,kindLabel:'Saved collection',members:[],missing:true,note:'This collection is no longer available.'});
  const r=sourceMembers(store,{type:'collection',id:p.id,mode:p.mode},{players,plan});const t=times(r.members);
  return base({id,type:'coll',group:'saved',title:col.name,tag:null,state:null,subtitle:(r.snapshots||0)+' saved rosters',kindLabel:p.mode==='latest'?'Saved collection · latest data':'Saved collection · when saved',current:false,mode:p.mode,
   members:r.members,observedFrom:t.from,observedTo:t.to,duplicates:r.duplicates||0});
 }
 if(p.type==='team'){
  const team=plan?.teams?.find(t=>t.id===p.id);
  if(!team)return base({id,type:'team',group:'saved',title:'Missing team',tag:null,state:null,kindLabel:'Event team',members:[],missing:true,note:'This event team is no longer in the plan.'});
  const r=sourceMembers(store,{type:'team',id:p.id},{players,plan});const t=times(r.members);
  return base({id,type:'team',group:'saved',title:(team.host?team.host+' ':'')+'Legion '+(team.number??''),tag:team.host||null,state:OWN_STATE,kindLabel:'Event team · our state',current:false,members:r.members,observedFrom:t.from,observedTo:t.to});
 }
 return base({id,type:p.type,group:'saved',title:'Unknown source',tag:null,state:null,kindLabel:'Unavailable',members:[],missing:true});
}
const finish=s=>({...s,rosterSize:s.members.length,label:s.tag&&s.state?s.tag+' · S'+s.state:s.title});

// Every source the user can pick, grouped for the chooser.
export function listSources(ctx){
 const {store,players=[],plan=null,external={}}=ctx;
 const ids={own:[],tracked:[],saved:[]};
 const ownTags=[...new Set(players.filter(p=>p.membershipStatus!=='transferred_out'&&p.allianceTag).map(p=>tagKey(p.allianceTag)))].sort();
 for(const t of ownTags)ids.own.push(sourceId.own(t));
 if(store){
  for(const a of Object.values(store.alliances).filter(a=>!a.archivedAt&&store.rosters[a.key]))ids.tracked.push(sourceId.alliance(a.key));
 }
 for(const id of Object.keys(external))ids.tracked.push(id);
 if(store){
  const roots=rootSnapshots(store).filter(s=>!isArchived(store,s.content.id));
  for(const r of roots){
   ids.saved.push(sourceId.snapshot(r.content.id,'capture'),sourceId.snapshot(r.content.id,'latest'));
   for(const c of checkpointsOf(store,r.content.id))ids.saved.push(sourceId.snapshot(c.content.id,'capture'));
  }
  for(const c of Object.values(store.collections).filter(c=>!c.archivedAt))ids.saved.push(sourceId.collection(c.id,'capture'),sourceId.collection(c.id,'latest'));
 }
 for(const t of (plan?.teams||[]).filter(t=>t.members?.length||t.candidates?.length))ids.saved.push(sourceId.team(t.id));
 const resolve=id=>finish(resolveSource(id,ctx));
 return {own:ids.own.map(resolve).filter(s=>!s.missing),tracked:ids.tracked.map(resolve),saved:ids.saved.map(resolve).filter(s=>!s.missing)};
}
export const resolveAll=(ids,ctx)=>ids.map(id=>finish(resolveSource(id,ctx)));

// Short unique display names for the selected sources (never colour alone).
export function nameSources(sources){
 const baseName=s=>s.tag||s.title;
 const count={};for(const s of sources){const k=baseName(s).toLowerCase();count[k]=(count[k]||0)+1;}
 return sources.map((s,i)=>{
  const b=baseName(s);let short=b;
  if(count[b.toLowerCase()]>1){
   const sameTag=sources.filter(o=>baseName(o).toLowerCase()===b.toLowerCase());
   const states=new Set(sameTag.map(o=>o.state));
   short=states.size>1&&s.state?b+' · S'+s.state:s.current?b+' (current)':b+' (saved'+(dayLabel(s.capturedAt)?' '+dayLabel(s.capturedAt):'')+')';
   if(sources.some((o,j)=>j<i&&o.short===short))short+=' #'+(i+1);
  }
  return {...s,short};
 });
}
// Search by alliance tag, state number or saved team name.
export function searchSources(list,query){
 const q=String(query||'').trim().toLowerCase();
 if(!q)return list;
 return list.filter(s=>[s.title,s.tag,s.subtitle,s.state?'s'+s.state:'',s.state,s.kindLabel,s.label].filter(Boolean).join(' ').toLowerCase().includes(q));
}
// Why the current selection can or cannot be compared.
export function selectionProblem(ids){
 if(ids.length<MIN_SOURCES)return 'Choose at least two alliances to compare.';
 if(ids.length>MAX_SOURCES)return 'You can compare up to four at a time.';
 return null;
}
export function externalFromRoster(state,tag,members,retrievedAt){
 return {state:String(state),tag:String(tag),retrievedAt,members:members.map(m=>({fid:m.fid,name:m.name,power:m.power??null,powerAt:retrievedAt,lab:m.labScore??null,labAt:m.labScore!=null?retrievedAt:null,labScope:m.labScore!=null?'state:'+state+':roster':null,
  furnace:m.level&&m.level!=='Unknown'?m.level:null,troops:troopProfile(null),troopsAt:null,observedAt:retrievedAt}))};
}
