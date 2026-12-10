import {useMemo,useState} from 'react';
import {useIntel} from './ctx.js';
import {Chips} from './parts.jsx';
import {changesFor} from '../analysis.js';
import {directoryFids} from '../directory.js';
import {trackedFids} from '../snapshots.js';
import {utc} from '../core.js';
import {fmtChange} from './PlayersView.jsx';

const LABEL={alliance:'Alliance move',name:'Name change',furnace:'Furnace',lab:'Labyrinth score',state:'State change'};
export function ChangesView(){
 const {store}=useIntel();
 const [filter,setFilter]=useState('all'),[limit,setLimit]=useState(50),[trackedOnly,setTrackedOnly]=useState(false);
 const events=useMemo(()=>{
  const fids=trackedOnly?[...trackedFids(store)]:[...new Set([...directoryFids(store),...trackedFids(store)])];
  return changesFor(store,fids);
 },[store,trackedOnly]);
 const list=events.filter(e=>filter==='all'||(filter==='moves'?e.type==='alliance'||e.type==='state':e.type===filter));
 return <div>
  <p className="muted">Only changes seen between two refreshes are listed. When a change happened between them is not known.</p>
  <Chips label="Change type" value={filter} onChange={v=>{setFilter(v);setLimit(50);}} items={[['all','All'],['moves','Moves'],['name','Names'],['furnace','Furnace'],['lab','Score']]}/>
  <Chips label="Scope" multi value={trackedOnly?['t']:[]} onChange={v=>setTrackedOnly(v.includes('t'))} items={[['t','Tracked snapshot players only']]}/>
  {list.length===0?<div className="empty">No observed changes yet. Refresh alliances over time to see movement.</div>
   :<div className="intel-grid">{list.slice(0,limit).map(e=><article className="intel-card" key={e.id}>
    <div className="row" style={{flexWrap:'nowrap',alignItems:'flex-start'}}>
     <div className="grow"><span className="intel-name">{store.players[e.fid]?.latest?.name?.value||e.fid}</span><br/><small>{LABEL[e.type]}{e.previousAt?' · seen between '+utc(e.previousAt).slice(5)+' and '+utc(e.at).slice(5):' · observed '+utc(e.at)}</small></div>
     <div className={'num '+(e.type==='lab'?(e.after>e.before?'green':'warn'):'')} style={{whiteSpace:'normal',maxWidth:'55%'}}>{fmtChange(e)}</div></div></article>)}</div>}
  {list.length>limit&&<p style={{textAlign:'center',marginTop:12}}><button type="button" onClick={()=>setLimit(limit+50)}>Show more</button></p>}
 </div>;
}
