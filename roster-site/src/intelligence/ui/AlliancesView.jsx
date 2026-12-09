import {useMemo,useState} from 'react';
import {useIntel} from './ctx.js';
import {Chips,Toolbar,Notice,Freshness,Modal,Progress} from './parts.jsx';
import {allianceDirectory,trackedStates,ALLIANCE_SORT_LABELS} from '../directory.js';
import {trackAlliance,archiveAlliance} from '../ingest.js';
import {exactNumber,ageLabel,utc,splitKey} from '../core.js';
import {normalizeRankings} from '../../../../src/services/stateRankingsService.js';
import {REQUEST_SOFT_LIMIT,planRefresh} from '../retrieval.js';
import {requestCompare} from '../../compare/state.js';
import {sourceId} from '../../compare/sources.js';

const power=v=>v==null?'—':v>=1e9?(v/1e9).toFixed(1)+'B':v>=1e6?(v/1e6).toFixed(1)+'M':exactNumber(v);
export function AlliancesView({onPlayers,onCapture}){
 const {store,api,refresh,prefs,setPref,busy}=useIntel();
 const [search,setSearch]=useState(''),[open,setOpen]=useState(null),[adding,setAdding]=useState(false),[selecting,setSelecting]=useState(false),[picked,setPicked]=useState([]);
 const [archived,setArchived]=useState(false);
 const states=trackedStates(store);
 const {states:fs,sort,dir,group}=prefs.alliances;
 const set=patch=>setPref('alliances',patch);
 const rows=useMemo(()=>allianceDirectory(store,{states:fs.filter(s=>states.includes(s)),search,sort,dir,archived}),[store,fs,search,sort,dir,archived]);
 const groups=group?[...new Set(rows.map(r=>r.rec.state))].map(s=>[s,rows.filter(r=>r.rec.state===s)]):[['',rows]];
 const archivedCount=Object.values(store.alliances).filter(r=>r.archivedAt).length;
 const activeKeys=rows.map(r=>r.rec.key);
 const toggle=k=>setPicked(p=>p.includes(k)?p.filter(x=>x!==k):[...p,k]);
 const plan=planRefresh(store,picked.length?picked:activeKeys);
 const refreshKeys=async keys=>{
  if(!keys.length)return;
  const p=planRefresh(store,keys);
  if(p.overSoftLimit&&!window.confirm('This will use about '+p.requests+' provider requests from the shared allowance. Continue?'))return;
  await refresh(keys);
 };
 return <div>
  <input className="intel-search" type="search" aria-label="Search alliances" placeholder="Search alliance, state or name" value={search} onChange={e=>setSearch(e.target.value)}/>
  {states.length>1&&<Chips label="Filter by state" allLabel="All states" multi items={[...states.map(s=>[s,'S'+s])]} value={fs} onChange={v=>set({states:v})}/>}
  {states.length>1&&fs.length>0&&<small>Showing {fs.map(s=>'S'+s).join(', ')} · <button type="button" className="quiet" style={{minHeight:44}} onClick={()=>set({states:[]})}>Show all states</button></small>}
  <Toolbar sortLabel="Sort alliances" sort={sort} options={ALLIANCE_SORT_LABELS} onSort={v=>set({sort:v})} dir={dir} onDir={v=>set({dir:v})}>
   <button type="button" disabled={!!busy||!rows.length} onClick={()=>refreshKeys(picked.length?picked:activeKeys)}>{picked.length?'Refresh '+picked.length:'Refresh all'}</button>
  </Toolbar>
  <div className="row" style={{justifyContent:'space-between'}}>
   <div className="row">
    <button type="button" className="quiet" onClick={()=>{setSelecting(!selecting);setPicked([]);}} aria-pressed={selecting}>{selecting?'Done selecting':'Select'}</button>
    <button type="button" className="quiet" aria-pressed={group} onClick={()=>set({group:!group})}>Group by state</button>
    {archivedCount>0&&<button type="button" className="quiet" aria-pressed={archived} onClick={()=>setArchived(!archived)}>{archived?'Show active':'Archived ('+archivedCount+')'}</button>}
   </div>
   <button type="button" className="primary" onClick={()=>setAdding(true)}>Add alliances</button>
  </div>
  {plan.requests>0&&!archived&&<small className="muted" style={{display:'block',marginTop:6}}>Refreshing {picked.length||activeKeys.length} {(picked.length||activeKeys.length)===1?'alliance':'alliances'} uses about {plan.requests} provider {plan.requests===1?'request':'requests'}.</small>}
  {rows.length===0&&<div className="empty"><p>{archived?'No archived alliances.':Object.keys(store.alliances).length?'No alliances match these filters.':'No alliances tracked yet.'}</p>{!archived&&!Object.keys(store.alliances).length&&<p className="section"><button type="button" className="primary" onClick={()=>setAdding(true)}>Add alliances</button></p>}</div>}
  {groups.map(([s,list])=><section key={s||'all'} aria-label={s?'State '+s:'All tracked alliances'}>
   {group&&<h3 className="section">State {s} <small>· {list.length} alliances</small></h3>}
   <div className="intel-grid">{list.map(({rec,stats})=>{
    const isOpen=open===rec.key;
    return <article className="intel-card" key={rec.key} data-alliance={rec.key}>
     <div className="row" style={{flexWrap:'nowrap'}}>
      {selecting&&<input type="checkbox" aria-label={'Select '+rec.tag+' S'+rec.state} checked={picked.includes(rec.key)} onChange={()=>toggle(rec.key)} style={{width:24,height:24}}/>}
      <button type="button" className="intel-card-main" aria-expanded={isOpen} onClick={()=>setOpen(isOpen?null:rec.key)} style={{flex:1}}>
       <div className="row" style={{flexWrap:'nowrap',alignItems:'flex-start'}}>
        <div className="intel-avatar" aria-hidden="true">♜</div>
        <div className="grow"><b>[{rec.tag}]</b> {rec.name&&<small>{rec.name}</small>}<br/><small>S{rec.state} · {stats.members==null?'No roster':stats.members+' members'}</small></div>
        <div className="num"><div className="intel-score">{power(stats.power)}</div><small>{stats.power==null?'Power unknown':stats.powerComplete?'Alliance power':'Power'}</small></div>
       </div>
       <div className="intel-lines"><small>FC8 · {stats.fc8??'—'}　State top 100 Lab · {stats.top100??'—'}{stats.top30&&(stats.top30.complete?<>　Top 30 · {exactNumber(stats.top30.total)}</>:<>　Top 30 · {stats.top30.count}/30 scored</>)}</small>
        <small>{rec.lastSuccessAt?<>Roster observed {ageLabel(stats.rosterObservedAt,Date.now())}</>:'Never retrieved'}{rec.lastError&&<span className="danger"> · Last refresh failed</span>}{stats.partial&&<span className="badge-warn"> · Partial data</span>}</small></div>
      </button>
     </div>
     {isOpen&&<div className="intel-detail">
      <div className="intel-kv"><span>Roster observed</span><span>{stats.rosterObservedAt?utc(stats.rosterObservedAt):'Never'}</span></div>
      <div className="intel-kv"><span>Last retrieved</span><span>{rec.lastSuccessAt?utc(rec.lastSuccessAt):'Never'}</span></div>
      <div className="intel-kv"><span>Labyrinth ranking</span><span>{stats.boardObservedAt?utc(stats.boardObservedAt):'Not retrieved'}</span></div>
      {rec.lastError&&<Notice kind="error">Last refresh failed ({utc(rec.lastError.at)}): {rec.lastError.message}. Earlier data is kept.</Notice>}
      {stats.problems.length>0&&<Notice kind="warn"><b>Incomplete data</b><ul style={{margin:'4px 0 0',paddingLeft:18}}>{stats.problems.map(p=><li key={p}>{p}</li>)}</ul></Notice>}
      {rec.stats&&!rec.stats.authoritative&&<small className="muted">The provider does not guarantee a complete roster, so players missing from it are recorded as “not listed”, not as having left.</small>}
      <div className="row">
       <button type="button" onClick={()=>onPlayers(rec.key)}>View players</button>
       <button type="button" disabled={!stats.members} onClick={()=>onCapture(rec.key)}>Capture snapshot</button>
       <button type="button" disabled={!stats.members} onClick={()=>requestCompare([sourceId.alliance(rec.key)])}>Compare</button>
       <button type="button" disabled={!!busy} onClick={()=>refreshKeys([rec.key])}>Refresh</button>
       <button type="button" className="quiet" onClick={()=>api.update(s=>archiveAlliance(s,rec.key,new Date().toISOString(),!rec.archivedAt))}>{rec.archivedAt?'Restore':'Archive'}</button>
      </div>
     </div>}
    </article>;})}</div>
  </section>)}
  {adding&&<AddAlliances onClose={()=>setAdding(false)}/>}
 </div>;
}

function AddAlliances({onClose}){
 const {store,api,request,refresh,notify}=useIntel();
 const [state,setState]=useState(''),[tag,setTag]=useState(''),[list,setList]=useState(null),[sel,setSel]=useState([]),[err,setErr]=useState(''),[loading,setLoading]=useState(false),[q,setQ]=useState(''),[refreshNow,setRefreshNow]=useState(true);
 const valid=/^[1-9]\d{0,4}$/.test(state);
 const find=async()=>{
  setErr('');setLoading(true);
  try{
   const response=await request('rankings',{state:Number(state),board:'alliance_power',limit:100});
   const r=normalizeRankings(response,state,'alliance_power');
   setList(r.rows.filter(x=>x.allianceTag||x.username).map(x=>({tag:(x.allianceTag||'').trim(),name:x.username,power:x.score,rank:x.rank})).filter(x=>x.tag));
   setSel([]);
  }catch(e){setErr(e.message||'Could not load the alliance list.');}finally{setLoading(false);}
 };
 const add=async tags=>{
  const keys=[];
  await api.update(s=>{let n=s;for(const t of tags){n=trackAlliance(n,{state,tag:t.tag,name:t.name||null});keys.push(state+':'+t.tag.toUpperCase());}return n;});
  notify(tags.length+(tags.length===1?' alliance':' alliances')+' added.');
  onClose();
  if(refreshNow)refresh(keys);
 };
 const shown=(list||[]).filter(a=>(a.tag+' '+a.name).toLowerCase().includes(q.toLowerCase()));
 return <Modal title="Add alliances" onClose={onClose} labelledBy="intel-add-title">
  <p className="muted">Choose a state, then import only the alliances you want to track. Alliances can be in any state.</p>
  <label className="field"><span>State</span><input type="text" inputMode="numeric" value={state} onChange={e=>{setState(e.target.value.trim());setList(null);}} placeholder="e.g. 3581" aria-label="State number"/></label>
  <div className="row"><button type="button" disabled={!valid||loading} onClick={find}>{loading?'Loading…':'Find alliances in this state'}</button></div>
  {err&&<Notice kind="error" style={{marginTop:10}}>{err}</Notice>}
  {list&&<div className="stack" style={{marginTop:12}}>
   <small className="muted">The state’s top {list.length} alliances by power. Alliances outside this list can be added by tag below.</small>
   <input type="search" className="intel-search" aria-label="Filter alliance list" placeholder="Filter" value={q} onChange={e=>setQ(e.target.value)}/>
   <div className="pick" role="group" aria-label="Alliances">{shown.map(a=><label key={a.tag}><input type="checkbox" checked={sel.includes(a.tag)||!!store.alliances[state+':'+a.tag.toUpperCase()]} disabled={!!store.alliances[state+':'+a.tag.toUpperCase()]} onChange={()=>setSel(s=>s.includes(a.tag)?s.filter(x=>x!==a.tag):[...s,a.tag])}/><span className="grow"><b>[{a.tag}]</b> <small>{a.name}</small></span><small className="num">{power(Number(a.power))}</small></label>)}</div>
   <div className="row"><button type="button" className="quiet" onClick={()=>setSel(shown.filter(a=>!store.alliances[state+':'+a.tag.toUpperCase()]).map(a=>a.tag))}>Select all shown</button><button type="button" className="quiet" onClick={()=>setSel([])}>Clear</button></div>
  </div>}
  <label className="field"><span>Or add one alliance by tag</span><input type="text" value={tag} onChange={e=>setTag(e.target.value.trim())} maxLength={16} placeholder="Alliance tag" aria-label="Alliance tag"/></label>
  <label className="row" style={{margin:'8px 0'}}><input type="checkbox" checked={refreshNow} onChange={e=>setRefreshNow(e.target.checked)} style={{width:20,height:20}}/> <span>Retrieve rosters now (1 request per alliance)</span></label>
  <div className="row section"><button type="button" onClick={onClose}>Cancel</button>
   <button type="button" className="primary grow" disabled={!valid||(!sel.length&&!tag)} onClick={()=>add([...sel.map(t=>({tag:t,name:(list||[]).find(a=>a.tag===t)?.name})),...(tag?[{tag}]:[])])}>Add {sel.length+(tag?1:0)||''} {(sel.length+(tag?1:0))===1?'alliance':'alliances'}</button></div>
 </Modal>;
}
export {Freshness,Progress,splitKey};
