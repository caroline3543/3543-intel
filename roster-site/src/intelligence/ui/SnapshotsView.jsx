import {requestCompare} from '../../compare/state.js';
import {sourceId} from '../../compare/sources.js';
import {useMemo,useState} from 'react';
import {useIntel} from './ctx.js';
import {Chips,Modal,Notice} from './parts.jsx';
import {rootSnapshots,combinedMembers,isArchived,archiveCollection,restoreCollection,archiveSnapshot,restoreSnapshot,updateCollection,captureReadiness,captureSnapshot,checkpointsOf,ensureCollection} from '../snapshots.js';
import {splitKey,utc,ageLabel,ms,exactNumber} from '../core.js';

export function snapshotTitle(store,id){const c=store.snapshots[id]?.content;return store.snapshotMeta[id]?.name||c?.defaultName||'Snapshot';}
export function SnapshotsView({onOpen,onOpenCollection,onCapture}){
 const {store,api}=useIntel();
 const [archived,setArchived]=useState(false),[renaming,setRenaming]=useState(null);
 const roots=rootSnapshots(store);
 const archivedCount=roots.filter(r=>isArchived(store,r.content.id)).length+Object.values(store.collections).filter(c=>c.archivedAt).length;
 const view=useMemo(()=>{
  const colls=Object.values(store.collections).filter(c=>Boolean(c.archivedAt)===archived).sort((a,b)=>ms(b.createdAt)-ms(a.createdAt));
  const inColl=id=>roots.filter(r=>store.snapshotMeta[r.content.id]?.collectionId===id&&(archived?true:!store.snapshotMeta[r.content.id]?.archivedAt)).sort((a,b)=>ms(b.content.createdAt)-ms(a.content.createdAt));
  const standalone=roots.filter(r=>{const m=store.snapshotMeta[r.content.id];return !m?.collectionId&&Boolean(m?.archivedAt)===archived;}).sort((a,b)=>ms(b.content.createdAt)-ms(a.content.createdAt));
  // an archived snapshot inside an active collection is listed under Archived on its own
  const loose=archived?roots.filter(r=>{const m=store.snapshotMeta[r.content.id];return m?.collectionId&&m.archivedAt&&!store.collections[m.collectionId]?.archivedAt;}):[];
  return {colls:colls.map(c=>({c,items:inColl(c.id)})),standalone,loose};
 },[store,archived]);
 const row=r=>{
  const c=r.content,id=c.id,cps=checkpointsOf(store,id).length;
  return <div className="intel-detail row" key={id} style={{flexWrap:'nowrap'}}>
   <div className="grow"><b>[{c.tag}] · S{c.state}</b><br/><small>{c.checkpoint} · {c.members.length} {c.selection==='selected'?'selected ':''}players · captured {utc(c.createdAt).slice(0,10)}{cps?' · '+cps+' checkpoint'+(cps>1?'s':''):''}</small>
    {store.snapshotMeta[id]?.name&&store.snapshotMeta[id].name!==c.defaultName&&<><br/><small>{store.snapshotMeta[id].name}</small></>}</div>
   <button type="button" onClick={()=>onOpen(id)} aria-label={'Open '+snapshotTitle(store,id)}>Open ›</button>
   <button type="button" className="quiet" onClick={()=>requestCompare([sourceId.snapshot(id,'capture')])} aria-label={'Compare '+snapshotTitle(store,id)}>Compare</button>
   <button type="button" className="quiet" onClick={()=>api.update(s=>(isArchived(s,id)?restoreSnapshot:archiveSnapshot)(s,id,new Date().toISOString()))}>{store.snapshotMeta[id]?.archivedAt?'Restore':'Archive'}</button>
  </div>;
 };
 return <div>
  <div className="row" style={{justifyContent:'space-between'}}>
   <Chips label="Snapshot list" items={[['a','Active'],['r','Archived'+(archivedCount?' ('+archivedCount+')':'')]]} value={archived?'r':'a'} onChange={v=>setArchived(v==='r')}/>
   <button type="button" className="primary" onClick={()=>onCapture(null)}>Capture roster</button>
  </div>
  {view.colls.map(({c,items})=>{
   const {members,duplicates}=combinedMembers(store,items.map(i=>i.content.id));
   return <article className="intel-card section" style={{marginTop:12}} key={c.id}>
    <div className="row" style={{alignItems:'flex-start'}}>
     <div className="grow"><h3>{c.name}</h3><p className="muted">{items.length} snapshot{items.length===1?'':'s'} · {members.length} unique players{duplicates?' ('+duplicates+' captured more than once)':''}</p></div>
     {items.length>0&&<button type="button" onClick={()=>onOpenCollection(c.id)}>Combined</button>}
    </div>
    {items.map(row)}
    {items.length===0&&<p className="muted" style={{marginTop:8}}>No snapshots in this collection.</p>}
    <div className="row" style={{marginTop:10}}>
     <button type="button" className="quiet" onClick={()=>setRenaming(c)}>Rename</button>
     <button type="button" className="quiet" onClick={()=>api.update(s=>(c.archivedAt?restoreCollection:archiveCollection)(s,c.id,new Date().toISOString()))}>{c.archivedAt?'Restore collection':'Archive collection'}</button>
    </div>
   </article>;})}
  {(view.standalone.length>0||view.loose.length>0)&&<article className="intel-card" style={{marginTop:12}}><h3>Standalone snapshots</h3>{[...view.standalone,...view.loose].map(row)}</article>}
  {!view.colls.length&&!view.standalone.length&&!view.loose.length&&<div className="empty"><p>{archived?'Nothing archived.':'No roster snapshots yet.'}</p>{!archived&&<p className="muted">Capture an alliance roster to keep the exact players present and keep tracking them after they leave.</p>}</div>}
  {archived&&<small className="muted">Archived records keep all their data. They are left out of default refresh and can be restored at any time.</small>}
  {renaming&&<Rename coll={renaming} onClose={()=>setRenaming(null)}/>}
 </div>;
}
function Rename({coll,onClose}){
 const {api}=useIntel();const [name,setName]=useState(coll.name);
 return <Modal title="Rename collection" onClose={onClose} labelledBy="intel-rename"><label className="field"><span>Name</span><input type="text" value={name} onChange={e=>setName(e.target.value)} maxLength={80}/></label>
  <div className="row"><button type="button" onClick={onClose}>Cancel</button><button type="button" className="primary grow" disabled={!name.trim()} onClick={()=>{api.update(s=>updateCollection(s,coll.id,{name:name.trim()}));onClose();}}>Save</button></div></Modal>;
}

export function CaptureDialog({presetKey,onClose,onCaptured}){
 const {store,api,refresh,notify}=useIntel();
 const keys=Object.values(store.alliances).filter(a=>!a.archivedAt&&store.rosters[a.key]).map(a=>a.key);
 const [key,setKey]=useState(presetKey&&store.rosters[presetKey]?presetKey:keys[0]||'');
 const [mode,setMode]=useState('all'),[chosen,setChosen]=useState(null),[q,setQ]=useState('');
 const [event,setEvent]=useState(''),[cp,setCp]=useState('Registration'),[custom,setCustom]=useState(''),[name,setName]=useState('');
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const ready=key?captureReadiness(store,key):{ready:false};
 const roster=key?store.rosters[key]:null;
 const members=(roster?.fids||[]).map(f=>({fid:f,name:store.players[f]?.latest?.name?.value||f,lab:store.players[f]?.latest?.lab?.value.score}));
 const shown=members.filter(m=>(m.name+m.fid).toLowerCase().includes(q.toLowerCase()));
 const sel=chosen??new Set(members.map(m=>m.fid));
 const label=cp==='Custom'?(custom.trim()||'Checkpoint'):cp;
 const auto=key?'['+splitKey(key).tag+'] S'+splitKey(key).state+' · '+label+' · '+new Date().toISOString().slice(0,10):'';
 const events=Object.values(store.collections).filter(c=>!c.archivedAt).map(c=>c.name);
 const go=async()=>{
  setError('');setBusy(true);
  try{
   let id=null;
   await api.update(s=>{const r=captureSnapshot(s,{key,fids:mode==='all'?null:[...sel],name:name.trim()||null,event:event.trim()||null,checkpoint:label});id=r.snapshot.content.id;return r.store;});
   notify('Roster captured. '+(mode==='all'?members.length:sel.size)+' players are now tracked by ID.');
   onCaptured(id);
  }catch(e){setError(e.message);}finally{setBusy(false);}
 };
 return <Modal title="Capture roster" onClose={onClose} labelledBy="intel-capture">
  {!keys.length?<Notice kind="warn">No alliance has a retrieved roster yet. Add an alliance and refresh it first.</Notice>:<>
  <label className="field"><span>Alliance</span><select value={key} onChange={e=>{setKey(e.target.value);setChosen(null);}} aria-label="Alliance to capture">{keys.map(k=><option key={k} value={k}>[{splitKey(k).tag}] · S{splitKey(k).state} · {store.rosters[k].fids.length} players</option>)}</select></label>
  {roster&&<p className="muted">Roster observed {utc(roster.observedAt)} ({ageLabel(roster.observedAt)}) · retrieved {utc(roster.retrievedAt)}</p>}
  {ready.stale&&<Notice kind="warn">{ready.message} <button type="button" disabled={busy} className="quiet" onClick={async()=>{setBusy(true);await refresh([key]);setBusy(false);}}>Refresh now</button></Notice>}
  {roster&&!roster.authoritative&&<p className="muted" style={{marginTop:8}}>The provider does not guarantee a complete roster; players it omits will not be in this snapshot.</p>}
  <Chips label="Who to capture" items={[['all','Entire roster ('+members.length+')'],['pick','Choose players']]} value={mode} onChange={v=>{setMode(v);if(v==='pick'&&!chosen)setChosen(new Set(members.map(m=>m.fid)));}}/>
  {mode==='pick'&&<div className="stack"><input type="search" className="intel-search" aria-label="Search roster" placeholder="Search roster" value={q} onChange={e=>setQ(e.target.value)}/>
   <div className="pick" role="group" aria-label="Players to capture">{shown.map(m=><label key={m.fid}><input type="checkbox" checked={sel.has(m.fid)} onChange={()=>{const n=new Set(sel);n.has(m.fid)?n.delete(m.fid):n.add(m.fid);setChosen(n);}}/><span className="grow intel-name">{m.name}</span><small className="num">{m.lab!=null?exactNumber(m.lab):'Unknown'}</small></label>)}</div>
   <div className="row"><button type="button" className="quiet" onClick={()=>setChosen(new Set(members.map(m=>m.fid)))}>Select all</button><button type="button" className="quiet" onClick={()=>setChosen(new Set())}>Clear</button><small className="muted">{sel.size} selected</small></div></div>}
  <label className="field"><span>Event (optional collection)</span><input type="text" list="intel-events" value={event} onChange={e=>setEvent(e.target.value)} placeholder="e.g. December Frostdragon Tyrant" maxLength={80}/><datalist id="intel-events">{events.map(e=><option key={e} value={e}/>)}</datalist></label>
  <label className="field"><span>Checkpoint</span><select value={cp} onChange={e=>setCp(e.target.value)}>{['Registration','Post-registration','Pre-battle','Custom'].map(c=><option key={c}>{c}</option>)}</select></label>
  {cp==='Custom'&&<label className="field"><span>Checkpoint name</span><input type="text" value={custom} onChange={e=>setCustom(e.target.value)} maxLength={40}/></label>}
  <label className="field"><span>Name</span><input type="text" value={name} onChange={e=>setName(e.target.value)} placeholder={auto} maxLength={100}/></label>
  <p className="muted">Original membership and statistics are preserved exactly. These players will be tracked by player ID, wherever they go.</p>
  {error&&<Notice kind="error">{error}</Notice>}
  </>}
  <div className="row section"><button type="button" onClick={onClose}>Cancel</button><button type="button" className="primary grow" disabled={busy||!keys.length||!key||(mode==='pick'&&sel.size===0)} onClick={go}>{busy?'Capturing…':'Capture & track'}</button></div>
 </Modal>;
}
export {ensureCollection};
