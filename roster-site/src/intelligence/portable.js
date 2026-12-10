import {SCHEMA,VERSION,hash,fid as validFid,ms,utc,known,exactNumber} from './core.js';
import {normalizeStore} from './model.js';
import {mergeStores} from './merge.js';
import {combinedMembers,isArchived} from './snapshots.js';
import {cohortLocations,BUCKET_LABEL} from './analysis.js';

// Versioned portable exchange. The file holds intelligence data only: never credentials,
// tokens, session data or any own-state workspace content.
export const EXPORT_SCHEMA=SCHEMA+'.export';
const FORBIDDEN=/(api[_-]?key|secret|token|password|authorization|bearer|cookie)/i;

export function exportJson(store,{snapshotIds=null,now=new Date().toISOString()}={}){
 const ids=snapshotIds?new Set(snapshotIds):null;
 const snaps=Object.fromEntries(Object.entries(store.snapshots).filter(([id])=>!ids||ids.has(id)||ids.has(store.snapshots[id].content.parentId)));
 const fids=new Set(Object.values(snaps).flatMap(s=>[...s.content.members.map(m=>m.fid)]));
 const data=snapshotIds
  ?{...normalizeStore(null),snapshots:snaps,snapshotMeta:Object.fromEntries(Object.entries(store.snapshotMeta).filter(([id])=>snaps[id])),
    observations:Object.fromEntries([...fids].map(f=>[f,store.observations[f]||[]]).filter(([,o])=>o.length)),
    players:Object.fromEntries([...fids].filter(f=>store.players[f]).map(f=>[f,{...store.players[f],latest:null}])),
    collections:Object.fromEntries(Object.entries(store.collections).filter(([id])=>Object.values(store.snapshotMeta).some(m=>m.collectionId===id&&true))),
    confirmations:Object.fromEntries(Object.entries(store.confirmations).filter(([,c])=>snaps[c.snapshotId]))}
  :{...store,players:Object.fromEntries(Object.entries(store.players).map(([k,p])=>[k,{...p,latest:null}]))};
 const body=JSON.stringify(data);
 return {schema:EXPORT_SCHEMA,version:VERSION,exportedAt:now,counts:{snapshots:Object.keys(data.snapshots).length,players:Object.keys(data.players).length,
  observations:Object.values(data.observations).reduce((n,a)=>n+a.length,0)},checksum:hash(body),data};
}
export function validateImport(file){
 const errors=[];
 if(!file||typeof file!=='object')return {ok:false,errors:['This is not a valid intelligence file.']};
 if(file.schema!==EXPORT_SCHEMA)errors.push('Unrecognised file type.');
 if(!Number.isInteger(file.version))errors.push('Missing file version.');
 else if(file.version>VERSION)errors.push('This file was created by a newer version of the app ('+file.version+').');
 const data=file.data;
 if(!data||typeof data!=='object')errors.push('The file has no data.');
 if(errors.length)return {ok:false,errors};
 if(file.checksum&&file.checksum!==hash(JSON.stringify(data)))errors.push('The file was modified after export (checksum mismatch).');
 const text=JSON.stringify(data);
 // Reject anything that looks like a credential sneaking in via an edited file.
 for(const m of text.matchAll(/"([^"]{1,40})":/g))if(FORBIDDEN.test(m[1])){errors.push('The file contains a field named "'+m[1]+'" and was refused.');break;}
 if(/wos_[\x21-\x7E]{8,}/.test(text))errors.push('The file appears to contain a provider key and was refused.');
 for(const [f,list] of Object.entries(data.observations||{})){
  if(!validFid(f)||!Array.isArray(list)){errors.push('Invalid player record '+f+'.');break;}
  if(list.some(o=>o.fid!==f||!Number.isFinite(ms(o.observedAt))||!o.id)){errors.push('Invalid observation for player '+f+'.');break;}
 }
 for(const [id,s] of Object.entries(data.snapshots||{}))if(!s?.content||hash(s.content)!==s.integrity||s.content.id!==id){errors.push('Snapshot '+id+' failed its integrity check.');}
 return {ok:errors.length===0,errors};
}
export function importJson(store,file,{now}={}){
 const check=validateImport(file);
 if(!check.ok)return {ok:false,errors:check.errors,store};
 const {store:next,report}=mergeStores(store,file.data,{now});
 return {ok:true,errors:[],store:next,report};
}

// ---- CSV / text ---------------------------------------------------------------------
// Cells starting with = + - @ would execute as formulas in a spreadsheet, and player
// names are untrusted, so such cells are prefixed with an apostrophe.
export function csvCell(v){
 let s=v==null?'':String(v);
 if(/^[=+\-@\t\r]/.test(s)&&!/^-?\d+(\.\d+)?$/.test(s))s="'"+s;
 return /[",\n\r]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;
}
export const toCsv=(headers,rows)=>[headers,...rows].map(r=>r.map(csvCell).join(',')).join('\r\n')+'\r\n';
export const SNAPSHOT_HEADERS=['Snapshot','Event','Original state','Original alliance','Player ID','Username at capture','Labyrinth score','Labyrinth rank','Labyrinth scope','City power','Troop power','Furnace level','Infantry tier','Lancer tier','Marksman tier','Roster observed (UTC)','Captured (UTC)','Current location','Current location observed (UTC)'];
export function snapshotRows(store,id){
 const s=store.snapshots[id];if(!s)throw new Error('Unknown snapshot.');
 const c=s.content,meta=store.snapshotMeta[id]||{},evt=store.collections[meta.collectionId]?.name||'';
 const loc=c.kind==='registration'?cohortLocations(store,s):null;
 const byFid=new Map((loc?.rows||[]).map(r=>[r.member.fid,r]));
 return c.members.map(m=>{
  const r=byFid.get(m.fid);
  const where=c.kind==='checkpoint'?BUCKET_LABEL[m.bucket]||'':r?(r.bucket==='elsewhere'?r.allianceKey:BUCKET_LABEL[r.bucket]):'';
  return [meta.name||c.defaultName,evt,'S'+c.state,c.tag,m.fid,m.name,m.lab?.score??'',m.lab?.rank??'',m.lab?.scope??'',m.power??'',m.troopPower??'',m.furnace??'',m.troopTiers?.infantry??'',m.troopTiers?.lancer??'',m.troopTiers?.marksman??'',m.observedAt||'',c.createdAt,where,(c.kind==='checkpoint'?m.locAt:r?.at)||''];
 });
}
export const snapshotCsv=(store,id)=>toCsv(SNAPSHOT_HEADERS,snapshotRows(store,id));
export function snapshotText(store,id){
 const rows=snapshotRows(store,id);const c=store.snapshots[id].content;
 return ['['+c.tag+'] S'+c.state+' · '+(store.snapshotMeta[id]?.name||c.defaultName),'Captured '+utc(c.createdAt)+' · roster observed '+utc(c.rosterObservedAt),'',
  ...rows.map(r=>r[5]+' · '+r[4]+' · Labyrinth '+(r[6]===''?'unknown':Number(r[6]).toLocaleString('en-US'))+' · City power '+(r[9]===''?'unknown':Number(r[9]).toLocaleString('en-US')))].join('\n');
}
export const PLAYER_HEADERS=['Player ID','Username','State','Alliance','Labyrinth score','Labyrinth rank','Labyrinth scope','Labyrinth observed (UTC)','City power','Furnace level','Last observed (UTC)'];
export function playerCsv(rows){
 return toCsv(PLAYER_HEADERS,rows.map(r=>[r.fid,r.name,r.state?'S'+r.state:'',r.allianceKey?.split(':')[1]||'',r.lab?.score??'',r.lab?.rank??'',r.lab?.scope??'',r.lab?.at??'',r.power??'',r.furnace??'',r.seenAt??'']));
}
export {combinedMembers,isArchived,known,exactNumber};
