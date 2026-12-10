import {createIntelligenceStore,memoryAdapter} from '../../roster-site/src/intelligence/store.js';
import {trackAlliance} from '../../roster-site/src/intelligence/ingest.js';
import {refreshAlliances,locatePlayers,locateCandidates} from '../../roster-site/src/intelligence/retrieval.js';
import {captureSnapshot,captureCheckpoint} from '../../roster-site/src/intelligence/snapshots.js';
import {T,member,rosterResponse,boardResponse,playerResponse,playerFid as F,provider,providerError} from './intelligenceFixture.js';

// 7 tracked alliances across 4 states (ACE exists in two states), >300 captured players,
// overlapping snapshots, moves, renames, transfers, failures, stale caches.
export const ALLIANCES=[['3581','ACE',40],['3581','KNG',40],['3581','FOX',50],['3568','ACE',50],['3568','ICE',50],['3601','NVA',50],['3610','WLF',50]];
export const key=(s,t)=>s+':'+t;
// Player index is unique within a state: each alliance of a state gets its own 100-block.
const BLOCK={'3581:ACE':0,'3581:KNG':100,'3581:FOX':200,'3568:ACE':0,'3568:ICE':100,'3601:NVA':0,'3610:WLF':0};
export const idx=(s,t,i)=>BLOCK[key(s,t)]+i;
export const fidIn=(s,t,i)=>F(s,idx(s,t,i));

// World model: where each player is at each moment.
const world={rosters:{},names:{},extra:{}};
export function buildWorld(phase){
 // phase 0 = registration (T10), 1 = after moves (T12-14), 2 = regroup (T16), 3 = late (T18)
 const R={};
 for(const [s,t,n] of ALLIANCES){R[key(s,t)]=[];}
 const add=(k,state,i,extra)=>R[k].push(member(state,i,extra));
 const lab={};
 for(const [s,t,n] of ALLIANCES)for(let i0=1;i0<=n;i0++){
  const i=i0,x=idx(s,t,i0);
  let where=key(s,t),kid=s,extra={};
  if(s==='3581'&&t==='ACE'){
   if(phase>=1){
    if(i<=10)where=key('3581','KNG');
    else if(i<=15)where=null;           // untracked alliance ZZZ (only a lookup can find them)
    else if(i<=20)where='NONE';
    else if(i<=23){where=key('3610','WLF');kid='3610';}
    else if(i<=27)where=null;           // transferred to state 3701 / QQQ
    else if(i<=30)where=null;           // cannot be located at all
    else if(i<=35)where=phase>=2?key('3581','ACE'):key('3581','FOX');  // leave, then return
    if(i>=36&&i<=38&&phase>=1)extra.name='Renamed_'+i;
    if(i===36&&phase>=1)extra.furnace=95;
   }
  }
  if(where&&where!=='NONE')R[where].push(member(kid,x,{...extra,home:s,name:extra.name||('P'+s+'_'+x)}));
 }
 if(phase>=2)for(let j=1;j<=5;j++)R[key('3581','ACE')].push(member('3581',900+j,{name:'Newcomer'+j}));
 // Labyrinth: first 25 members of each alliance are on the state board.
 for(const [s,t] of ALLIANCES){
  for(let i=1;i<=25;i++){
   const base=10_000_000-(Number(s)%100)*1000-i*10000-(t.charCodeAt(0)%7)*100;
   let score=base+(phase>=1?i*500:0);
   if(s==='3581'&&t==='ACE'&&i===2&&phase>=1)score=base-250000; // negative change
   if(s==='3568'&&t==='ICE'&&i===25)score=0;                      // verified zero
   lab[fidIn(s,t,i)]=score;
  }
 }
 return {R,lab};
}
export function lookupFor(fid,phase){
 const n=Number(fid)-800000000,i=n%1000,state=String(Math.floor(n/1000));
 if(state!=='3581'||i>100)return null;
 if(i>=11&&i<=15)return playerResponse(fid,3581,'ZZZ',{name:'P3581_'+i,at:T(12,30)});
 if(i>=16&&i<=20)return playerResponse(fid,3581,null,{name:'P3581_'+i,at:T(12,30)});
 if(i>=24&&i<=27)return playerResponse(fid,3701,'QQQ',{name:'P3581_'+i,at:T(12,30)});
 return null;
}
export function makeProvider(phase,{failAlliances=[]}={}){
 const {R,lab}=buildWorld(phase);
 const at=[T(10),T(12),T(16),T(18)][phase];
 return provider({
  alliance:({state,tag})=>{
   const k=key(String(state),tag);
   if(failAlliances.includes(k))return providerError(502,'Provider unavailable','server_error');
   return rosterResponse(state,tag,R[k],{at});
  },
  rankings:({state})=>{
   const where=new Map();for(const [k,list] of Object.entries(R))for(const m of list)where.set(m.chief_id,k);
   // Board rows carry the alliance the player is in NOW, in the board's own state (or blank when not in a tracked roster).
   const rows=Object.entries(lab).filter(([f])=>f.startsWith(String(800000+Number(state)))&&where.get(f)?.startsWith(String(state)+':')).map(([f,score])=>({fid:f,score,tag:where.get(f).split(':')[1]})).sort((a,b)=>b.score-a.score);
   return boardResponse(state,rows.slice(0,100),{at});
  },
  player:({fid})=>{
   const r=lookupFor(fid,phase);
   if(r)return r;
   const i=(Number(fid)-800000000)%1000;
   if(i>=28&&i<=30)return providerError(500,'Provider error','server_error');
   return undefined;
  },
 });
}
export async function runScenario({paceMs=0}={}){
 const adapter=memoryAdapter();
 const api=createIntelligenceStore({adapter,now:()=>T(10)});
 await api.load();
 for(const [s,t] of ALLIANCES)await api.update(st=>trackAlliance(st,{state:s,tag:t},T(9)));
 const keys=ALLIANCES.map(([s,t])=>key(s,t));
 const out={api,adapter,keys,snaps:{}};
 // T10: registration refresh + captures
 await refreshAlliances(api,keys,{request:makeProvider(0),now:()=>T(10),forceBoards:true});
 await api.update(s=>{
  let st=s;
  const cap=(k,opts)=>{const r=captureSnapshot(st,{key:k,now:T(10,5),...opts});st=r.store;out.snaps[k]=r.snapshot.content.id;};
  cap(key('3581','ACE'),{event:'December Frostdragon Tyrant'});
  cap(key('3568','ACE'),{event:'December Frostdragon Tyrant'});
  cap(key('3568','ICE'),{event:'December Frostdragon Tyrant',fids:Array.from({length:20},(_,i)=>fidIn('3568','ICE',i+1))});
  cap(key('3601','NVA'),{event:'December SvS'});
  cap(key('3610','WLF'),{});
  cap(key('3581','FOX'),{event:'December SvS'});
  return st;
 });
 // T12-14: moves happen, refresh everything, locate who we can
 await refreshAlliances(api,keys,{request:makeProvider(1),now:()=>T(14),forceBoards:true});
 const candidates=locateCandidates(api.get());
 out.candidatesAfterMoves=candidates;
 out.locate1=await locatePlayers(api,candidates,{request:makeProvider(1),max:200,now:()=>T(14,30)});
 // KNG snapshot overlaps ACE: 10 ACE players are now in KNG
 await api.update(s=>{const r=captureSnapshot(s,{key:key('3581','KNG'),now:T(14,40),event:'December Frostdragon Tyrant',checkpoint:'Post-registration'});out.snaps[key('3581','KNG')]=r.snapshot.content.id;return r.store;});
 // T16: regroup — the leavers in FOX return, newcomers join
 await refreshAlliances(api,keys,{request:makeProvider(2),now:()=>T(16),forceBoards:true});
 await api.update(s=>{const r=captureCheckpoint(s,{snapshotId:out.snaps[key('3581','ACE')],label:'Pre-battle',now:T(16,10)});out.preBattle=r.snapshot.content.id;return r.store;});
 return out;
}
