import {useMemo,useState} from 'react';
import {useIntel} from './ctx.js';
import {Chips,Toolbar,Notice,Freshness,Modal,Progress} from './parts.jsx';
import {allianceDirectory,trackedStates,ALLIANCE_SORT_LABELS,isStale} from '../directory.js';
import {trackAlliance,archiveAlliance} from '../ingest.js';
import {exactNumber,ageLabel,utc,splitKey} from '../core.js';
import {normalizeRankings} from '../../../../src/services/stateRankingsService.js';
import {REQUEST_SOFT_LIMIT,planRefresh} from '../retrieval.js';
import {requestCompare} from '../../compare/state.js';
import {sourceId} from '../../compare/sources.js';

const power=v=>v==null?'—':v>=1e9?(v/1e9).toFixed(1)+'B':v>=1e6?(v/1e6).toFixed(1)+'M':exactNumber(v);
const fmt=v=>v==null?'Unknown':exactNumber(v);
const Sparkle=()=><svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true" fill="currentColor" style={{marginLeft:3,verticalAlign:'-1px'}}><path d="M12 2l1.8 6.2L20 10l-6.2 1.8L12 18l-1.8-6.2L4 10l6.2-1.8zM19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9z"/></svg>;
const METRICS=[['fc8','FC8 members','Members whose recorded furnace level is FC8 or higher. Members without a furnace level are not counted.'],
 ['helios','Known Helios','Unique members with at least one confirmed Helios troop type. Members with no recorded troop tier are unknown, not non-Helios, so this is a lower bound.'],
 ['top100','Top 100 Lab','Listed members who appear in the state’s top 100 Labyrinth ranking. This is not alliance rank.']];

export function AlliancesView({onPlayers,onCapture}){
 const {store,api,refresh,prefs,setPref,busy}=useIntel();
 const [search,setSearch]=useState(''),[open,setOpen]=useState(null),[adding,setAdding]=useState(false),[selecting,setSelecting]=useState(false),[picked,setPicked]=useState([]);
 const [archived,setArchived]=useState(false),[menu,setMenu]=useState(null),[confirming,setConfirming]=useState(false),[explain,setExplain]=useState(null);
 const states=trackedStates(store);
 const {states:fs,sort,dir,group}=prefs.alliances;
 const set=patch=>setPref('alliances',patch);
 const rows=useMemo(()=>allianceDirectory(store,{states:fs.filter(s=>states.includes(s)),search,sort,dir,archived}),[store,fs,search,sort,dir,archived]);
 const groups=group?[...new Set(rows.map(r=>r.rec.state))].map(s=>[s,rows.filter(r=>r.rec.state===s)]):[['',rows]];
 const archivedCount=Object.values(store.alliances).filter(r=>r.archivedAt).length;
 const activeKeys=rows.map(r=>r.rec.key);
 const toggle=k=>setPicked(p=>p.includes(k)?p.filter(x=>x!==k):[...p,k]);
 const targetKeys=picked.length?picked:activeKeys;
 const plan=planRefresh(store,targetKeys);
 const refreshKeys=async keys=>{
  if(!keys.length)return;
  const p=planRefresh(store,keys);
  if(p.overSoftLimit&&!window.confirm('This will use about '+p.requests+' provider requests from the shared allowance. Continue?'))return;
  setConfirming(false);
  await refresh(keys);
 };
 return <div>
  <div className="row" style={{justifyContent:'space-between',flexWrap:'nowrap'}}>
   <input className="intel-search" type="search" aria-label="Search alliances" placeholder="Search alliance, state or name" value={search} onChange={e=>setSearch(e.target.value)}/>
   <button type="button" className="primary intel-add" aria-label="Track alliance" title="Track alliance" onClick={()=>setAdding(true)}>+</button>
  </div>
  {states.length>1&&<Chips label="Filter by state" allLabel="All states" multi items={[...states.map(s=>[s,'S'+s])]} value={fs} onChange={v=>set({states:v})}/>}
  <Toolbar sortLabel="Sort alliances" sort={sort} options={ALLIANCE_SORT_LABELS} onSort={v=>set({sort:v})} dir={dir} onDir={v=>set({dir:v})}>
   <button type="button" className="gold quiet" disabled={!!busy||!rows.length} aria-expanded={confirming} onClick={()=>setConfirming(v=>!v)}>{picked.length?'Refresh '+picked.length:'Refresh all'}</button>
  </Toolbar>
  {confirming&&<div className="intel-menu" role="group" aria-label="Refresh disclosure">
   <b>Refresh {targetKeys.length} {targetKeys.length===1?'alliance':'alliances'}</b>
   <p className="muted">Uses approximately {plan.requests} provider {plan.requests===1?'request':'requests'} from the shared allowance{picked.length?' (selected alliances)':' (alliances shown)'}. Earlier data is kept if a refresh fails.</p>
   <div className="row"><button type="button" className="primary" disabled={!!busy||!plan.requests} onClick={()=>refreshKeys(targetKeys)}>Refresh {targetKeys.length===1?'alliance':targetKeys.length+' alliances'}</button><button type="button" className="quiet" onClick={()=>setConfirming(false)}>Cancel</button></div>
  </div>}
  <div className="row" style={{justifyContent:'space-between',flexWrap:'nowrap'}}>
   <small role="status">{rows.length} {rows.length===1?'alliance':'alliances'}{fs.length>0&&states.length>1?' · '+fs.map(s=>'S'+s).join(', '):''}</small>
   <div className="row" style={{gap:0,flexWrap:'nowrap'}}>
    {selecting&&picked.length>=2&&<button type="button" className="quiet gold" onClick={()=>requestCompare(picked.map(k=>sourceId.alliance(k)))}>Compare {picked.length}</button>}
    <button type="button" className="quiet" onClick={()=>{setSelecting(!selecting);setPicked([]);}} aria-pressed={selecting}>{selecting?'Done':'Select'}</button>
    <button type="button" className={'quiet'+(group?' gold':'')} aria-pressed={group} aria-label="Group by state" onClick={()=>set({group:!group})}>Group by state</button>
    {archivedCount>0&&<button type="button" className="quiet" aria-pressed={archived} onClick={()=>setArchived(!archived)}>{archived?'Show active':'Archived ('+archivedCount+')'}</button>}
   </div>
  </div>
  {rows.length===0&&<div className="empty"><p>{archived?'No archived alliances.':Object.keys(store.alliances).length?'No alliances match these filters.':'No alliances tracked yet.'}</p>{!archived&&!Object.keys(store.alliances).length&&<p className="section"><button type="button" className="primary" onClick={()=>setAdding(true)}>Track alliance</button></p>}</div>}
  {groups.map(([s,list])=><section key={s||'all'} aria-label={s?'State '+s:'All tracked alliances'}>
   {group&&<h3 className="section intel-group">State {s} <small>· {list.length} {list.length===1?'alliance':'alliances'}</small></h3>}
   <div className="intel-grid">{list.map(({rec,stats})=>{
    const isOpen=open===rec.key,stale=rec.lastSuccessAt&&isStale(rec.lastSuccessAt);
    const metricValue={fc8:stats.fc8,helios:stats.helios,top100:stats.top100};
    return <article className={'intel-card'+(picked.includes(rec.key)?' selected':'')} key={rec.key} data-alliance={rec.key}>
     <div className="row" style={{flexWrap:'nowrap',alignItems:'center'}}>
      {selecting&&<input type="checkbox" aria-label={'Select '+rec.tag+' S'+rec.state} checked={picked.includes(rec.key)} onChange={()=>toggle(rec.key)} style={{width:24,height:24,flex:'none'}}/>}
      <div className="intel-avatar" aria-hidden="true">♜</div>
      <div className="grow"><span className="intel-tag">{rec.tag}</span>{rec.name&&<small> {rec.name}</small>}<br/><small>S{rec.state} · {stats.members==null?'No roster':stats.members+' members'}</small></div>
      <div className="num"><div className="intel-score">{power(stats.power)}</div></div>
     </div>
     <div className="intel-metrics3" role="group" aria-label={rec.tag+' metrics'}>
      {METRICS.map(([key,label])=>{const value=metricValue[key];
       return <button type="button" key={key} className="intel-metric" data-metric={key} aria-label={label+': '+(value==null?'Unknown':exactNumber(value))+'. Show players.'} disabled={stats.members==null} onClick={()=>onPlayers(rec.key,key)}>
        <b className={key==='helios'&&value!=null?'gold':''}>{fmt(value)}{key==='helios'&&value!=null&&<Sparkle/>}</b><small>{label}</small></button>;})}
     </div>
     <div className="row intel-fresh" style={{justifyContent:'space-between',flexWrap:'nowrap'}}>
      <small>{rec.lastSuccessAt?<>Roster observed {ageLabel(stats.rosterObservedAt,Date.now())}{stale&&<span className="badge-warn"> · Stale</span>}</>:'Never retrieved'}{rec.lastError&&<span className="danger"> · Last refresh failed</span>}</small>
      <button type="button" className="quiet" aria-expanded={isOpen} onClick={()=>setOpen(isOpen?null:rec.key)}>Data details {isOpen?'⌃':'⌄'}</button>
     </div>
     {isOpen&&<div className="intel-detail">
      <b>Data coverage</b>
      {stats.top100!=null&&<small>Labyrinth scores available for {stats.top100} of {stats.members} listed members.{stats.members>stats.top100?' Scores for the remaining '+(stats.members-stats.top100)+' are unknown.':''}</small>}
      {stats.top100==null&&<small>No state Labyrinth ranking retrieved. Top 100 Lab is unknown.</small>}
      {stats.members!=null&&<small>{stats.tiersKnown>0?'Troop tiers recorded for '+stats.tiersKnown+' of '+stats.members+' listed members.'+(stats.heliosLowerBound?' Known Helios is a lower bound.':''):'No troop tiers recorded, so Known Helios is unknown.'}</small>}
      {stats.fc8Unknown>0&&<small>{stats.fc8Unknown} {stats.fc8Unknown===1?'member has':'members have'} no furnace level recorded and {stats.fc8Unknown===1?'is':'are'} not counted in FC8 members.</small>}
      {rec.stats?.unknownPower>0&&<small>{rec.stats.unknownPower} {rec.stats.unknownPower===1?'member has':'members have'} no power recorded.</small>}
      {rec.stats&&!rec.stats.authoritative&&<small>Roster coverage may be incomplete. Missing players are marked as not listed, rather than having left.</small>}
      <div className="intel-kv"><span>Top 30 <button type="button" className="intel-info" aria-label="About Top 30" onClick={()=>setExplain(explain==='top30'?null:'top30')}>ⓘ</button></span><strong>{stats.top30?(stats.top30.complete?exactNumber(stats.top30.total):stats.top30.count+'/30 scored'):'Unknown'}</strong></div>
      {explain==='top30'&&<small role="note">Total Labyrinth score of the top 30 listed members in the state ranking.</small>}
      <div className="intel-kv"><span>Roster observed</span><span>{stats.rosterObservedAt?utc(stats.rosterObservedAt):'Never'}</span></div>
      <div className="intel-kv"><span>Last checked</span><span>{rec.lastSuccessAt?utc(rec.lastSuccessAt):'Never'}</span></div>
      <div className="intel-kv"><span>Ranking updated</span><span>{stats.boardObservedAt?utc(stats.boardObservedAt):'Not retrieved'}</span></div>
      <div className="intel-metric-help">{METRICS.map(([key,label,text])=><details key={key}><summary>{label}</summary><small>{text}</small></details>)}</div>
      {rec.lastError&&<Notice kind="error">Last refresh failed ({utc(rec.lastError.at)}): {rec.lastError.message}. Earlier data is kept.</Notice>}
     </div>}
     <div className="row intel-actions" style={{flexWrap:'nowrap'}}>
      <button type="button" className="quiet gold" onClick={()=>onPlayers(rec.key)}>View players</button>
      <span className="grow"/>
      <button type="button" className="quiet" disabled={!stats.members} onClick={()=>requestCompare([sourceId.alliance(rec.key)])}>Compare</button>
      <button type="button" className="quiet" aria-haspopup="menu" aria-expanded={menu===rec.key} aria-label={'More actions for '+rec.tag} onClick={()=>setMenu(menu===rec.key?null:rec.key)}>•••</button>
     </div>
     {menu===rec.key&&<div className="intel-menu" role="menu">
      <button type="button" role="menuitem" disabled={!stats.members} onClick={()=>{setMenu(null);onCapture(rec.key)}}>Save snapshot</button>
      <button type="button" role="menuitem" disabled={!!busy} onClick={()=>{setMenu(null);refreshKeys([rec.key])}}>Refresh alliance</button>
      <button type="button" role="menuitem" onClick={()=>{setMenu(null);api.update(s=>archiveAlliance(s,rec.key,new Date().toISOString(),!rec.archivedAt))}}>{rec.archivedAt?'Restore alliance':'Archive alliance'}</button>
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
 return <Modal title="Track alliance" onClose={onClose} labelledBy="intel-add-title">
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
