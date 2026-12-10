import {allianceRows} from '../../../src/services/allianceImportService.js';
import {normalizeRankings} from '../../../src/services/stateRankingsService.js';
import {providerFurnaceLevel} from '../../../src/services/providerProfileService.js';
import {assessAllianceRoster} from '../../../src/services/allianceRosterValidation.js';
import {allianceKey,stateId,tagKey,isoOrNull,ms,known,fid as validFid,splitKey} from './core.js';
import {appendObservations,makeObservation,blankPlayer,locationOf} from './observations.js';

// Provider responses -> observations. Every function validates BEFORE it changes
// anything and throws on a bad response, so a failed or partial refresh leaves the
// existing intelligence exactly as it was.

function touchState(store,state,at){
 const prior=store.states[state];
 return {...store,states:{...store.states,[state]:{addedAt:prior?.addedAt||at,updatedAt:at}}};
}
export function trackAlliance(store,{state,tag,name=null},now=new Date().toISOString()){
 const key=allianceKey(state,tag);
 if(!key)throw new Error('Enter a valid state and alliance tag.');
 const prior=store.alliances[key];
 const rec={key,state:stateId(state),tag:tagKey(tag),name:name||prior?.name||null,trackedAt:prior?.trackedAt||now,archivedAt:null,updatedAt:now,
  aid:prior?.aid||null,tagHistory:prior?.tagHistory||[],lastAttemptAt:prior?.lastAttemptAt||null,lastSuccessAt:prior?.lastSuccessAt||null,lastError:prior?.lastError||null,stats:prior?.stats||null};
 return touchState({...store,alliances:{...store.alliances,[key]:rec}},rec.state,now);
}
export function archiveAlliance(store,key,at=new Date().toISOString(),archived=true){
 const rec=store.alliances[key];if(!rec)return store;
 return {...store,alliances:{...store.alliances,[key]:{...rec,archivedAt:archived?at:null,updatedAt:at}}};
}
export function recordFailure(store,key,error,at=new Date().toISOString()){
 const rec=store.alliances[key];if(!rec)return store;
 return {...store,alliances:{...store.alliances,[key]:{...rec,lastAttemptAt:at,lastError:{message:String(error?.message||error||'Retrieval failed').slice(0,200),category:error?.category||null,at},updatedAt:at}}};
}

export function ingestRoster(store,{response,state,tag,now=new Date().toISOString()}){
 const st=stateId(state),key=allianceKey(state,tag);
 if(!st||!key)throw new Error('Invalid alliance.');
 const rows=allianceRows(response,st,tagKey(tag)); // throws on cross-state data: nothing imported
 const assessment=assessAllianceRoster(response,{stateId:st,allianceTag:tag});
 const retrievedAt=isoOrNull(response?.retrieved_at)||now;
 const obs=rows.map(r=>makeObservation({fid:r.fid,kind:'roster',name:r.username,state:st,allianceKey:key,power:r.power,kills:r.kills,
  furnace:providerFurnaceLevel(r.furnaceLabel)||providerFurnaceLevel(r.furnaceLevel),observedAt:r.capturedAt||r.retrievedAt,retrievedAt}));
 const rosterAt=obs.reduce((m,o)=>!m||ms(o.observedAt)>ms(m)?o.observedAt:m,null)||retrievedAt;
 let next=store;
 const listed=new Set(rows.map(r=>r.fid));
 // Tracked players last seen in this alliance but absent from a non-empty roster are
 // recorded as "unseen", NOT as departed: the provider does not promise a complete
 // roster, so absence only proves departure when the response is authoritative.
 const unseen=[];
 if(rows.length>0)for(const [id,p] of Object.entries(store.players)){
  const loc=p.latest?.location;
  if(loc?.value.status==='located'&&loc.value.allianceKey===key&&!listed.has(id)&&ms(loc.at)<=ms(rosterAt))
   unseen.push({fid:id,kind:'unseen',allianceKey:key,state:st,observedAt:rosterAt,retrievedAt,authoritative:assessment.authoritative});
 }
 ({store:next}=appendObservations(next,[...obs,...unseen]));
 const info=response?.data?.alliance||{};
 const prior=store.alliances[key];
 const power=rows.every(r=>known(r.power))&&rows.length?rows.reduce((n,r)=>n+r.power,0):null;
 const rec={...(prior||{key,state:st,tag:tagKey(tag),trackedAt:now,tagHistory:[]}),key,state:st,tag:tagKey(tag),archivedAt:prior?.archivedAt||null,
  name:info.name||prior?.name||null,aid:info.aid!=null?String(info.aid):prior?.aid||null,
  lastAttemptAt:now,lastSuccessAt:now,lastError:null,updatedAt:now,
  stats:{members:rows.length,power,powerComplete:power!=null,observedAt:rosterAt,retrievedAt,authoritative:assessment.authoritative,problems:assessment.problems,
   unknownPower:rows.filter(r=>!known(r.power)).length}};
 next={...next,alliances:{...next.alliances,[key]:rec},rosters:{...next.rosters,[key]:{key,observedAt:rosterAt,retrievedAt,fids:[...listed].sort(),authoritative:assessment.authoritative,problems:assessment.problems}}};
 return {store:touchState(next,st,now),rows:rows.length,unseen:unseen.length,assessment};
}

export function ingestBoard(store,{response,state,board,now=new Date().toISOString()}){
 const st=stateId(state);
 if(!st||!['labyrinth','troop_power'].includes(board))throw new Error('Unsupported ranking.');
 const result=normalizeRankings(response,st,board); // validates state + board
 const kind=board==='labyrinth'?'lab':'troop_power';
 const at=isoOrNull(result.cachedAt)||isoOrNull(result.retrievedAt)||now;
 const scope='state:'+st+':top'+result.rows.length;
 let invalid=0;
 const obs=[];
 for(const row of result.rows){
  if(!row.fid)continue;
  const score=row.score;
  if(!known(score)||!Number.isSafeInteger(Number(score))){invalid++;continue;}
  const loc=row.allianceTag?allianceKey(st,row.allianceTag):null;
  obs.push(makeObservation(kind==='lab'
   ?{fid:row.fid,kind,name:row.username,state:st,allianceKey:loc,labScore:score,labRank:row.rank,labScope:scope,observedAt:at,retrievedAt:result.retrievedAt}
   :{fid:row.fid,kind,name:row.username,state:st,allianceKey:loc,troopPower:score,troopRank:row.rank,observedAt:at,retrievedAt:result.retrievedAt}));
 }
 const {store:next}=appendObservations(store,obs.filter(Boolean));
 const bk=st+':'+board;
 return {store:touchState({...next,boards:{...next.boards,[bk]:{state:st,board,observedAt:at,retrievedAt:result.retrievedAt,size:result.rows.length,scope,invalid}}},st,now),rows:obs.length,invalid};
}

// Single-player lookup by stable ID: finds a player wherever they are now
// (any alliance, no alliance, or another state). Returns the observation only
// when the provider answered for exactly this player.
export function ingestPlayerLookup(store,{response,fid:requested,now=new Date().toISOString()}){
 const id=validFid(requested);
 if(!id)throw new Error('Invalid player ID.');
 const body=response?.data,base=body?.player;
 if(!body||body.ok===false||!base||typeof base!=='object')throw new Error('Provider did not return a player profile.');
 const ids=[body.chief_id,base.chief_id,base.fid].filter(v=>v!=null&&v!=='').map(String);
 if(!ids.length||ids.some(v=>v!==id))throw new Error('Provider returned a different player. Nothing was changed.');
 const st=stateId(base.kid??body.kid);
 const retrievedAt=isoOrNull(response?.retrieved_at)||now;
 const at=isoOrNull(base.cached_at)||isoOrNull(body.cached_at)||retrievedAt;
 const alliance=base.alliance;
 let key=null,noAlliance=false;
 if(alliance===null)noAlliance=true; // explicit "no alliance"
 else if(alliance&&typeof alliance.abbr==='string'&&alliance.abbr.trim()&&st)key=allianceKey(st,alliance.abbr);
 // An absent/blank alliance field is NOT evidence of "no alliance": location stays unknown.
 const o=makeObservation({fid:id,kind:'player',name:base.nick_name,state:st,allianceKey:key,noAlliance,power:base.power,kills:base.kills,
  furnace:providerFurnaceLevel(base.furnace_level_label)||providerFurnaceLevel(base.furnace_level),observedAt:at,retrievedAt});
 if(!o)throw new Error('Provider response had no usable time.');
 const {store:next}=appendObservations(store,[o]);
 const players={...next.players,[id]:{...next.players[id],lookup:{status:'ok',at:now,observedAt:at,error:null}}};
 return {store:st?touchState({...next,players},st,now):{...next,players},location:locationOf(o)};
}
export function recordLookupFailure(store,id,error,now=new Date().toISOString()){
 const p=store.players[id]||blankPlayer(id);
 const status=error?.status===404||error?.providerStatus===404?'not_found':'failed';
 return {...store,players:{...store.players,[id]:{...p,lookup:{status,at:now,error:String(error?.message||error||'Lookup failed').slice(0,200),category:error?.category||null,observedAt:p.lookup?.observedAt||null}}}};
}
export {splitKey};
