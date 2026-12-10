import {useMemo,useState} from 'react';
import {useIntel} from './ctx.js';
import {Modal,Notice,Chips,Toolbar} from './parts.jsx';
import {PlayerCard,Kv,whereLabel} from './PlayerList.jsx';
import {checkpointsOf,captureCheckpoint} from '../snapshots.js';
import {regroup,BUCKET_LABEL} from '../analysis.js';
import {exactNumber,utc,locationLabel,ageLabel} from '../core.js';
import {snapshotTitle} from './SnapshotsView.jsx';

export function Regroup({id}){
 const {store}=useIntel();
 const snap=store.snapshots[id];
 const g=useMemo(()=>regroup(store,snap),[store,snap]);
 const tag=snap.content.tag;
 const cells=[['Original players present',g.present.length,'In ['+tag+'] as last observed'],['Original players elsewhere',g.elsewhere.length,'In another alliance or none'],['Unlocated',g.unlocated.length,'Location not found'],['Observed returning',g.returned.length,'Left, then seen back'],['New in ['+tag+']',g.newPlayers.length,'Not in the original snapshot']];
 return <section className="intel-card" aria-label="Regrouping" style={{marginTop:12}}>
  <h3>Regrouping: registration vs current roster</h3>
  <small className="muted">Current roster observed {g.rosterObservedAt?utc(g.rosterObservedAt)+' ('+ageLabel(g.rosterObservedAt)+')':'never'}</small>
  <div className="stack" style={{marginTop:8}}>{cells.map(([k,n,h])=><div className="intel-kv" key={k}><span>{k}<br/><small className="muted">{h}</small></span><span className="intel-score">{n}<small className="muted"> / {g.total}</small></span></div>)}</div>
  {g.newPlayers.length>0&&<details><summary>New players ({g.newPlayers.length})</summary>{g.newPlayers.map(f=><div className="intel-kv" key={f}><span className="intel-name">{store.players[f]?.latest?.name?.value||f}</span><small>{exactNumber(store.players[f]?.latest?.lab?.value.score)}</small></div>)}</details>}
  <small className="muted" style={{display:'block',marginTop:8}}>Observed membership is not confirmed event registration or battle participation. Players not listed in a roster are “not listed”, not proven to have left.</small>
 </section>;
}
export function HistoryView({id}){
 const {store,api,notify}=useIntel();
 const [open,setOpen]=useState(null),[adding,setAdding]=useState(false);
 const cps=checkpointsOf(store,id);
 const root=store.snapshots[id];
 if(open)return <CheckpointView id={open} onBack={()=>setOpen(null)}/>;
 const card=(s,isRoot)=>{const c=s.content;const counts=c.counts;
  return <article className="intel-card" key={c.id} style={{marginTop:10}}>
   <div className="row"><div className="grow"><b>{isRoot?'Registration · at capture':c.checkpoint}</b><br/><small>{isRoot?'Captured':'Frozen'} {utc(c.createdAt)} · roster observed {c.rosterObservedAt?utc(c.rosterObservedAt):'—'}</small></div>
    {!isRoot&&<button type="button" onClick={()=>setOpen(c.id)} aria-label={'Open checkpoint '+c.checkpoint}>Open ›</button>}</div>
   <p className="muted" style={{marginTop:6}}>{isRoot?'Original players in ['+c.tag+'] · '+c.members.length+'/'+c.members.length:'Original players in ['+c.tag+'] · '+counts.inOriginal+'/'+c.members.length+' · elsewhere '+(counts.elsewhere+counts.noAlliance)+' · unlocated '+counts.unlocated+' · new '+c.newPlayers.length}</p>
  </article>;};
 return <div>
  <div className="row"><h2 className="grow">Checkpoints</h2><button type="button" className="primary" onClick={()=>setAdding(true)}>Capture checkpoint</button></div>
  <small className="muted">A checkpoint freezes what was observed at that moment. It never changes afterwards, even after later refreshes.</small>
  <Regroup id={id}/>
  {card(root,true)}
  {cps.map(s=>card(s,false))}
  {adding&&<AddCheckpoint id={id} onClose={()=>setAdding(false)} onDone={cid=>{setAdding(false);notify('Checkpoint captured.');setOpen(cid);}}/>}
 </div>;
}
function AddCheckpoint({id,onClose,onDone}){
 const {api}=useIntel();const [cp,setCp]=useState('Pre-battle'),[custom,setCustom]=useState(''),[err,setErr]=useState('');
 const go=async()=>{try{let cid;await api.update(s=>{const r=captureCheckpoint(s,{snapshotId:id,label:cp==='Custom'?custom.trim()||'Checkpoint':cp});cid=r.snapshot.content.id;return r.store;});onDone(cid);}catch(e){setErr(e.message);}};
 return <Modal title="Capture checkpoint" onClose={onClose} labelledBy="intel-cp">
  <p className="muted">Freezes the current observed locations and statistics of every tracked player. Refresh first if you want newer information.</p>
  <label className="field"><span>Checkpoint</span><select value={cp} onChange={e=>setCp(e.target.value)}>{['Post-registration','Pre-battle','Custom'].map(c=><option key={c}>{c}</option>)}</select></label>
  {cp==='Custom'&&<label className="field"><span>Name</span><input type="text" value={custom} onChange={e=>setCustom(e.target.value)} maxLength={40}/></label>}
  {err&&<Notice kind="error">{err}</Notice>}
  <div className="row section"><button type="button" onClick={onClose}>Cancel</button><button type="button" className="primary grow" onClick={go}>Capture checkpoint</button></div>
 </Modal>;
}
// A checkpoint shows ITS OWN stored observations, never the latest roster.
function CheckpointView({id,onBack}){
 const {store}=useIntel();
 const s=store.snapshots[id];const c=s?.content;
 const [f,setF]=useState('all'),[q,setQ]=useState('');
 if(!c)return <div className="empty">Checkpoint not found. <button type="button" onClick={onBack}>Back</button></div>;
 const list=c.members.filter(m=>(f==='all'||m.bucket===f||(f==='returned'&&m.returned))&&(!q||(m.name+m.fid).toLowerCase().includes(q.toLowerCase())));
 return <div>
  <button type="button" className="quiet" onClick={onBack}>‹ Checkpoints</button>
  <h2>{c.checkpoint}</h2><small>Frozen {utc(c.createdAt)} · roster observed {c.rosterObservedAt?utc(c.rosterObservedAt):'—'}{c.staleAtCapture?' · outdated at capture':''}</small>
  <section className="intel-card" style={{marginTop:10}}>
   {[['In ['+c.tag+']',c.counts.inOriginal],['Elsewhere',c.counts.elsewhere],['No alliance',c.counts.noAlliance],['Unlocated',c.counts.unlocated],['Observed returning',c.counts.returned],['New in ['+c.tag+']',c.newPlayers.length]].map(([k,n])=><div className="intel-kv" key={k}><span>{k}</span><span>{n}</span></div>)}
  </section>
  <input className="intel-search" type="search" aria-label="Search checkpoint players" placeholder="Search players" value={q} onChange={e=>setQ(e.target.value)} style={{marginTop:10}}/>
  <Chips label="Checkpoint location" value={f} onChange={setF} items={[['all','All'],['inOriginal','In '+c.tag],['elsewhere','Elsewhere'],['noAlliance','No alliance'],['unlocated','Unlocated'],['returned','Returned']]}/>
  <p className="muted" role="status">{list.length} of {c.members.length} players · values as observed at this checkpoint</p>
  <div className="intel-grid">{list.map(m=>{
   const row={id:m.fid,fid:m.fid,name:m.name,furnace:m.furnace,lab:m.lab?{score:m.lab.score,rank:m.lab.rank,at:m.lab.at}:null,power:m.power,lastKnown:m.bucket==='unlocated',
    where:(m.bucket==='inOriginal'?locationLabel(c.allianceKey):m.bucket==='elsewhere'?locationLabel(m.locKey):m.bucket==='noAlliance'?'No alliance':'Location unknown')+(m.returned?' · returned':'')};
   return <PlayerCard key={m.fid} row={row} expanded={false} onToggle={()=>{}}/>;})}</div>
  {c.newPlayers.length>0&&<section className="section"><h3>New players at this checkpoint</h3>{c.newPlayers.map(p=><div key={p.fid} className="intel-kv"><span className="intel-name">{p.name}</span><small>{p.fid}</small></div>)}</section>}
 </div>;
}
