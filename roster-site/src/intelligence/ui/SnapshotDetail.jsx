import {requestCompare} from '../../compare/state.js';
import {sourceId} from '../../compare/sources.js';
import {useMemo,useState} from 'react';
import {useIntel} from './ctx.js';
import {Tabs,Chips,Toolbar,Notice,Modal,FileDownload} from './parts.jsx';
import {PlayerCard,PlayerTable,Kv,TroopTiers} from './PlayerList.jsx';
import {cohortRows,combinedMembers,checkpointsOf,isArchived,archiveSnapshot,restoreSnapshot,updateMeta,setConfirmation,trackedFids} from '../snapshots.js';
import {strength,BUCKET_LABEL} from '../analysis.js';
import {locateCandidates,planRefresh} from '../retrieval.js';
import {snapshotCsv,snapshotText,exportJson} from '../portable.js';
import {exactNumber,signed,utc,ageLabel,locationLabel,ms,splitKey} from '../core.js';
import {nullsLast,playerRow} from '../directory.js';
import {PlayerProfile} from './PlayerProfile.jsx';
import {snapshotTitle} from './SnapshotsView.jsx';
import {StrengthView} from './StrengthView.jsx';
import {MovementsView} from './MovementsView.jsx';
import {HistoryView} from './HistoryView.jsx';

const SORTS=[['lab','Labyrinth score'],['rank','State Labyrinth rank'],['power','City power'],['growth','Score growth since capture'],['name','Name']];
export function SnapshotDetail({id,collectionId,onBack}){
 const {store,api,refresh,locate,busy,actor,notify,prefs,setPref}=useIntel();
 const ids=useMemo(()=>collectionId?Object.entries(store.snapshotMeta).filter(([i,m])=>m.collectionId===collectionId&&store.snapshots[i]?.content.kind==='registration'&&!m.archivedAt).map(([i])=>i):[id],[store.snapshotMeta,store.snapshots,collectionId,id]);
 const combined=Boolean(collectionId);
 const root=store.snapshots[combined?ids[0]:id];
 const [section,setSection]=useState('Roster'),[period,setPeriod]=useState('Latest'),[loc,setLoc]=useState('all'),[search,setSearch]=useState(''),[expanded,setExpanded]=useState(null),[limit,setLimit]=useState(60),[menu,setMenu]=useState(false),[rename,setRename]=useState(false);
 const {sort,dir,view}=prefs.snapshotRoster;const set=p=>setPref('snapshotRoster',p);
 const {rows,counts,members,places}=useMemo(()=>cohortRows(store,ids),[store,ids]);
 const st=useMemo(()=>strength(store,members,{now:Date.now()}),[store,members]);
 if(!root)return <div className="empty">This snapshot no longer exists. <button type="button" onClick={onBack}>Back</button></div>;
 const c=root.content;
 const title=combined?(store.collections[collectionId]?.name||'Collection')+' · combined':snapshotTitle(store,id);
 const origKeys=[...new Set(rows.map(r=>r.origKey))];
 const located=rows.length-counts.unlocated;
 const lab=st.metrics.lab;
 const last=origKeys.map(k=>store.alliances[k]?.lastSuccessAt).filter(Boolean).sort().at(-1);
 const archived=!combined&&isArchived(store,id);
 const refreshKeys=[...new Set([...origKeys,...rows.map(r=>r.allianceKey).filter(k=>k&&store.alliances[k]&&!store.alliances[k].archivedAt)])];
 const cands=locateCandidates(store,{snapshotIds:ids});
 const tag=origKeys.length===1?splitKey(origKeys[0]).tag:'original alliance';
 const filtered=rows.filter(r=>{
  if(loc==='inOriginal'&&r.bucket!=='inOriginal')return false;
  if(loc==='elsewhere'&&r.bucket!=='elsewhere')return false;
  if(loc==='noAlliance'&&r.bucket!=='noAlliance')return false;
  if(loc==='unlocated'&&r.bucket!=='unlocated')return false;
  if(loc==='returned'&&!r.returned)return false;
  if(loc.startsWith('place:')&&!(r.bucket==='elsewhere'&&r.allianceKey===loc.slice(6)))return false;
  const q=search.trim().toLowerCase();
  return !q||(r.member.name+' '+r.member.fid+' '+(store.players[r.member.fid]?.latest?.name?.value||'')).toLowerCase().includes(q);
 });
 const display=filtered.map(r=>toRow(store,r,period)).sort((a,b)=>nullsLast(x=>sortValue(x,sort),dir==='asc'?1:-1)(a,b)||a.name.localeCompare(b.name));
 const shown=display.slice(0,limit);
 const runRefresh=async()=>{const p=planRefresh(store,refreshKeys);if(p.overSoftLimit&&!window.confirm('This uses about '+p.requests+' provider requests. Continue?'))return;await refresh(refreshKeys);};
 const runLocate=async()=>{const n=Math.min(25,cands.length);if(!window.confirm('Look up '+n+' players by ID ('+n+' provider requests'+(cands.length>25?', '+(cands.length-25)+' more remain':'')+')?'))return;await locate(cands,{snapshotIds:ids});};
 return <div>
  <div className="row head"><button type="button" className="quiet" onClick={onBack} aria-label="Back to snapshots">‹ Snapshots</button></div>
  <div className="row">
   <div className="grow"><h2>{combined?title:'['+c.tag+'] · S'+c.state}</h2>
    <small>{combined?ids.length+' snapshots · ':(store.collections[store.snapshotMeta[id]?.collectionId]?.name?store.collections[store.snapshotMeta[id].collectionId].name+' · ':'')+c.checkpoint+' · '}{combined?'Combined roster':'Captured '+utc(c.createdAt)}</small>
    {!combined&&<><br/><small className="muted">Roster observed {utc(c.rosterObservedAt)}{c.staleAtCapture?' · was outdated at capture':''}</small></>}</div>
   <button type="button" onClick={()=>requestCompare([combined?sourceId.collection(collectionId,'capture'):sourceId.snapshot(id,'capture')])}>Compare</button>
   <button type="button" disabled={!!busy} onClick={runRefresh}>Refresh</button>
   <button type="button" aria-haspopup="menu" aria-expanded={menu} aria-label="More actions" onClick={()=>setMenu(!menu)}>⋯</button>
  </div>
  {menu&&<div className="intel-card" role="menu" style={{marginTop:6}}>
   <div className="row">
    {!combined&&<button role="menuitem" type="button" onClick={()=>{setMenu(false);setRename(true);}}>Rename</button>}
    {!combined&&<button role="menuitem" type="button" onClick={()=>{FileDownload('snapshot-'+id+'.csv',snapshotCsv(store,id),'text/csv');setMenu(false);}}>Export CSV</button>}
    {!combined&&<button role="menuitem" type="button" onClick={async()=>{try{await navigator.clipboard.writeText(snapshotText(store,id));notify('Roster copied.');}catch{notify('Copy is not available here. Use Export CSV.');}setMenu(false);}}>Copy roster</button>}
    <button role="menuitem" type="button" onClick={()=>{FileDownload('intelligence-'+(combined?collectionId:id)+'.json',JSON.stringify(exportJson(store,{snapshotIds:ids})),'application/json');setMenu(false);}}>Export JSON</button>
    {!combined&&<button role="menuitem" type="button" onClick={()=>{api.update(s=>(archived?restoreSnapshot:archiveSnapshot)(s,id,new Date().toISOString()));setMenu(false);}}>{archived?'Restore':'Archive'}</button>}
   </div></div>}
  <div className="intel-metrics">
   <div><small>Tracked</small><strong>{members.length}</strong></div>
   <div><small>In {tag}</small><strong>{counts.inOriginal}/{members.length}</strong></div>
   <div><small>Lab growth</small><strong className={lab.percent==null?'':lab.delta<0?'warn':'green'}>{lab.matched===0?'—':lab.percent==null?signed(lab.delta):(lab.percent>0?'+':lab.percent<0?'−':'')+Math.abs(lab.percent).toFixed(1)+'%'}</strong>{lab.matched>0&&<small className="muted">{lab.matched}/{lab.cohort} matched</small>}</div>
  </div>
  <small role="status">{last?'Updated '+ageLabel(last)+' · ':'Not refreshed since capture · '}{located}/{rows.length} located{counts.unlocated?' · '+counts.unlocated+' unlocated':''}</small>
  {archived&&<Notice kind="warn" style={{marginTop:8}}>Archived. Left out of default refresh; all data is kept.</Notice>}
  <Tabs label="Snapshot sections" items={['Roster','Strength','Movements','History'].map(x=>[x,x])} value={section} onChange={setSection}/>
  {section==='Roster'&&<>
   <Tabs label="Roster period" className="sub" items={[['Latest','Latest'],['At capture','At capture'],['Compare','Compare']]} value={period} onChange={setPeriod}/>
   <input className="intel-search" type="search" aria-label="Search roster" placeholder="Search players" value={search} onChange={e=>{setSearch(e.target.value);setLimit(60);}}/>
   <Chips label="Location" items={[['all','All'],['inOriginal','In '+tag],['elsewhere','Elsewhere'],['noAlliance','No alliance'],['unlocated','Unlocated'],['returned','Returned']]} value={loc.startsWith('place:')?'':loc} onChange={v=>{setLoc(v);setLimit(60);}}/>
   {loc.startsWith('place:')&&<small>Showing players now in {locationLabel(loc.slice(6))} · <button type="button" className="quiet" onClick={()=>setLoc('all')}>Clear</button></small>}
   <Toolbar sortLabel="Sort roster" sort={sort} options={SORTS} onSort={v=>set({sort:v,dir:v==='rank'||v==='name'?'asc':'desc'})} dir={dir} onDir={v=>set({dir:v})}>
    <button type="button" style={{width:76}} aria-pressed={view==='table'} onClick={()=>set({view:view==='table'?'cards':'table'})}>{view==='table'?'Cards':'Table'}</button>
   </Toolbar>
   <p className="muted" role="status">{display.length} of {rows.length} players{period==='At capture'?' · values as captured':period==='Compare'?' · captured vs latest':' · latest observed values'}</p>
   {period==='Latest'&&<small className="muted">Unlocated players show last known values with their dates, never zero.</small>}
   {display.length===0?<div className="empty">No players match.</div>:view==='table'
    ?<PlayerTable rows={shown} caption="Snapshot roster" expandedId={expanded} onToggle={i=>setExpanded(expanded===i?null:i)} renderDetail={r=><RosterDetail row={r} ids={ids}/>} columns={tableColumns(period)}/>
    :<div className="intel-grid">{shown.map(r=><PlayerCard key={r.id} row={r} sort={sort==='name'?'lab':sort} expanded={period==='Compare'||expanded===r.id} onToggle={()=>setExpanded(expanded===r.id?null:r.id)}><RosterDetail row={r} ids={ids}/></PlayerCard>)}</div>}
   {display.length>limit&&<p style={{textAlign:'center',marginTop:12}}><button type="button" onClick={()=>setLimit(limit+60)}>Show more</button></p>}
  </>}
  {section==='Strength'&&<StrengthView st={st} combined={combined}/>}
  {section==='Movements'&&<MovementsView rows={rows} places={places} counts={counts} candidates={cands} onSelect={v=>{setLoc(v);setSection('Roster');setPeriod('Latest');}} onLocate={runLocate} busy={busy} tag={tag}/>}
  {section==='History'&&(combined?<Notice>Checkpoints belong to a single roster snapshot. Open one snapshot to capture and review checkpoints.</Notice>:<HistoryView id={id} onOpenRoster={()=>setSection('Roster')}/>)}
  {rename&&<RenameSnap id={id} onClose={()=>setRename(false)}/>}
 </div>;
}
function RenameSnap({id,onClose}){
 const {store,api}=useIntel();const [name,setName]=useState(snapshotTitle(store,id));
 return <Modal title="Rename snapshot" onClose={onClose} labelledBy="intel-rename-snap"><label className="field"><span>Name (the captured data does not change)</span><input type="text" value={name} onChange={e=>setName(e.target.value)} maxLength={100}/></label>
  <div className="row"><button type="button" onClick={onClose}>Cancel</button><button type="button" className="primary grow" disabled={!name.trim()} onClick={()=>{api.update(s=>updateMeta(s,id,{name:name.trim()}));onClose();}}>Save</button></div></Modal>;
}
function sortValue(r,sort){return sort==='lab'?r.lab?.score:sort==='rank'?r.lab?.rank:sort==='power'?r.power:sort==='growth'?r.growth?.delta:r.name.toLowerCase();}
function tableColumns(period){
 return [{key:'name',label:'Player'},
  {key:'lab',label:'Labyrinth score',render:r=>r.lab?<span>{exactNumber(r.lab.score)}{r.lastKnown&&period!=='At capture'&&<><br/><small className="warn">Last known</small></>}</span>:<span className="muted">Unknown</span>},
  ...(period==='Compare'?[{key:'cap',label:'At capture',render:r=>r.captured.lab?exactNumber(r.captured.lab.score):'Unknown'}]:[]),
  {key:'rank',label:'State rank',render:r=>r.lab?.rank!=null?'#'+r.lab.rank:'—'},
  {key:'power',label:'City power',render:r=>exactNumber(r.power)},
  {key:'growth',label:'Change',render:r=>r.growth?signed(r.growth.delta):'—'}];
}
// One display row for a cohort member, using HISTORICAL fields for "At capture" (never current values with a historical label).
function toRow(store,r,period){
 const m=r.member,cap=m,l=store.players[m.fid]?.latest||{};
 const latestLab=l.lab?{score:l.lab.value.score,rank:l.lab.value.rank,scope:l.lab.value.scope,at:l.lab.at}:null;
 const capLab=cap.lab?{score:cap.lab.score,rank:cap.lab.rank,scope:cap.lab.scope,at:cap.lab.at}:null;
 const at=period==='At capture';
 const lab=at?capLab:latestLab??capLab;
 const growth=capLab&&latestLab&&ms(latestLab.at)>=ms(capLab.at)?{delta:latestLab.score-capLab.score,fromAt:capLab.at,toAt:latestLab.at}:null;
 const where=at?'Original: '+locationLabel(r.origKey)+' · '+(store.snapshots[r.rootId].content.checkpoint):
  r.bucket==='inOriginal'?locationLabel(r.origKey)+(r.returned?' · returned':''):
  r.bucket==='elsewhere'?locationLabel(r.allianceKey):r.bucket==='noAlliance'?'No alliance':'Location unknown · last seen '+(r.at?ageLabel(r.at):'never');
 return {id:m.fid,fid:m.fid,name:at?m.name:(l.name?.value||m.name),furnace:at?cap.furnace:(l.furnace?.value||cap.furnace),where,lab,power:at?(cap.power??null):(l.power?.value??cap.power??null),growth,
  lastKnown:r.bucket==='unlocated'||(lab&&Date.now()-ms(lab.at)>6*3600*1000),status:r,captured:{lab:capLab,power:cap.power??null,furnace:cap.furnace,name:m.name,tiers:cap.troopTiers},latest:{lab:latestLab,power:l.power?.value??null,furnace:l.furnace?.value,name:l.name?.value}};
}
function RosterDetail({row,ids}){
 const {store}=useIntel();
 const base=playerRow(store,row.fid);
 return <PlayerProfile row={{...base,...row,troopPower:base.troopPower,watch:base.watch,furnace:row.latest?.furnace||base.furnace,locationAt:row.status?.at||base.locationAt}}>
  <RosterFacts row={row} ids={ids}/>
 </PlayerProfile>;
}
function RosterFacts({row,ids}){
 const {store,api,actor,locate}=useIntel();
 const r=row.status,s=r.rootId;
 const conf=['registered','battle'].map(k=>store.confirmations[s+':'+row.fid+':'+k]);
 return <>
  <Kv k="Labyrinth at capture">{row.captured.lab?exactNumber(row.captured.lab.score)+' · '+(row.captured.lab.rank!=null?'#'+row.captured.lab.rank:'no rank'):'Unknown'}</Kv>
  <Kv k="Labyrinth latest">{row.latest.lab?exactNumber(row.latest.lab.score)+' · '+utc(row.latest.lab.at).slice(0,10):'Unknown'}</Kv>
  <Kv k="Change">{row.growth?signed(row.growth.delta):'Not comparable'}</Kv>
  <Kv k="City power (capture → latest)">{exactNumber(row.captured.power)+' → '+exactNumber(row.latest.power)}</Kv>
  <Kv k="Furnace (capture → latest)">{(row.captured.furnace||'Unknown')+' → '+(row.latest.furnace||'Unknown')}</Kv>
  <Kv k="Username at capture">{row.captured.name}</Kv>
  {row.captured.tiers&&<Kv k="Tiers at capture"><TroopTiers tiers={row.captured.tiers}/></Kv>}
  <Kv k="Where now">{BUCKET_LABEL[r.bucket]}{r.allianceKey?' · '+locationLabel(r.allianceKey):''}</Kv>
  <Kv k="Location observed">{r.at?utc(r.at):'Never since capture'}</Kv>
  {r.bucket==='unlocated'&&<Notice kind="warn">Location unknown. {r.reason} This does not mean the player left the game, transferred or became inactive; their last known statistics are kept.
   <div><button type="button" className="quiet" onClick={()=>locate([row.fid],{snapshotIds:ids})}>Find this player (1 request)</button></div></Notice>}
  {r.departedAt&&<Kv k="Observed leaving">{utc(r.departedAt)}</Kv>}
  {r.returned&&<Kv k="Observed returning">{utc(r.returnedAt)}</Kv>}
  <div><small className="muted">Observed alliance membership is not confirmed event registration or battle participation.</small>
   {['registered','battle'].map((k,i)=>{const cf=conf[i];return <div className="intel-kv" key={k}><span>{k==='registered'?'Registration confirmed':'Battle participation confirmed'}</span>
    <span>{cf?.confirmed?<>Yes · {cf.by} · {utc(cf.at).slice(0,10)} (manual)</>:<span className="muted">Not confirmed</span>}
     <br/><button type="button" className="quiet" onClick={()=>api.update(x=>setConfirmation(x,{snapshotId:s,fid:row.fid,kind:k,confirmed:!cf?.confirmed,by:actor}))}>{cf?.confirmed?'Withdraw':'Confirm manually'}</button></span></div>;})}
  </div>
 </>;
}
export {RosterDetail,toRow};
