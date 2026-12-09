import {useMemo,useState} from 'react';
import {useIntel} from './ctx.js';
import {Chips,Toolbar,Notice} from './parts.jsx';
import {PlayerCard,PlayerTable,standardColumns,Kv,TroopTiers,whereLabel} from './PlayerList.jsx';
import {playerDirectory,PLAYER_SORT_LABELS,trackedStates,defaultDir} from '../directory.js';
import {setWatch,setTroopTiers,setNote} from '../manual.js';
import {changesFor} from '../analysis.js';
import {exactNumber,signed,utc,ageLabel,locationLabel} from '../core.js';
import {playerCsv} from '../portable.js';
import {FileDownload} from './parts.jsx';
import {TIER_OPTIONS} from '../../../../src/utils/constants.js';

const PAGE=60;
export function toDisplay(row){return {...row,id:row.fid,where:whereLabel(row),lastKnown:row.lab?Date.now()-Date.parse(row.lab.at)>6*3600*1000:false};}

export function PlayersView({preset}){
 const {store,prefs,setPref}=useIntel();
 const [search,setSearch]=useState(''),[expanded,setExpanded]=useState(null),[limit,setLimit]=useState(PAGE),[filters,setFilters]=useState(false);
 const [alliances,setAlliances]=useState(preset?[preset]:[]),[states,setStates]=useState([]),[watchOnly,setWatchOnly]=useState(false),[known,setKnown]=useState(false),[min,setMin]=useState(''),[max,setMax]=useState('');
 const {sort,dir,view}=prefs.players;const set=p=>setPref('players',p);
 const allStates=trackedStates(store);
 const num=v=>v===''||!/^\d+$/.test(v.replace(/,/g,''))?null:Number(v.replace(/,/g,''));
 const rows=useMemo(()=>playerDirectory(store,{states,alliances,search,watchOnly,knownOnly:known,min:num(min),max:num(max),sort,dir}).map(toDisplay),[store,states,alliances,search,watchOnly,known,min,max,sort,dir]);
 const total=useMemo(()=>playerDirectory(store,{}).length,[store]);
 const keys=Object.values(store.alliances).filter(a=>!a.archivedAt).map(a=>a.key);
 const shown=rows.slice(0,limit);
 const filterCount=alliances.length+states.length+(watchOnly?1:0)+(known?1:0)+(min?1:0)+(max?1:0);
 return <div>
  <input className="intel-search" type="search" aria-label="Search players" placeholder="Search name or player ID" value={search} onChange={e=>{setSearch(e.target.value);setLimit(PAGE);}}/>
  {allStates.length>1&&<Chips label="Filter by state" allLabel="All states" multi items={allStates.map(s=>[s,'S'+s])} value={states} onChange={v=>{setStates(v);setLimit(PAGE);}}/>}
  <Toolbar sortLabel="Sort players" sort={sort} options={PLAYER_SORT_LABELS} onSort={v=>set({sort:v,dir:defaultDir(v)})} dir={dir} onDir={v=>set({dir:v})}>
   <button type="button" style={{width:76}} aria-pressed={view==='table'} onClick={()=>set({view:view==='table'?'cards':'table'})}>{view==='table'?'Cards':'Table'}</button>
  </Toolbar>
  <div className="row" style={{justifyContent:'space-between'}}>
   <button type="button" className="quiet" aria-expanded={filters} onClick={()=>setFilters(!filters)}>Filters{filterCount?' ('+filterCount+')':''}</button>
   <button type="button" className="quiet" disabled={!rows.length} onClick={()=>FileDownload('intelligence-players.csv',playerCsv(rows),'text/csv')}>Export CSV</button>
  </div>
  {filters&&<div className="intel-card" style={{marginTop:8}}>
   <Chips label="Quick filters" multi items={[['watch','Watchlist'],['known','Known scores only']]} value={[watchOnly&&'watch',known&&'known'].filter(Boolean)} onChange={v=>{setWatchOnly(v.includes('watch'));setKnown(v.includes('known'));}}/>
   <div className="row"><label className="field grow"><span>Minimum Labyrinth score</span><input type="text" inputMode="numeric" value={min} onChange={e=>setMin(e.target.value)} placeholder="e.g. 9,000,000"/></label>
    <label className="field grow"><span>Maximum Labyrinth score</span><input type="text" inputMode="numeric" value={max} onChange={e=>setMax(e.target.value)} placeholder="No limit"/></label></div>
   <small className="muted">Score ranges only include players with a known score. Unknown is not zero.</small>
   <details open={alliances.length>0}><summary>Alliances ({alliances.length||'all'})</summary>
    <div className="pick" role="group" aria-label="Filter by alliance">{keys.map(k=><label key={k}><input type="checkbox" checked={alliances.includes(k)} onChange={()=>setAlliances(a=>a.includes(k)?a.filter(x=>x!==k):[...a,k])}/><span>{locationLabel(k)}</span></label>)}</div>
   </details>
   <button type="button" className="quiet" onClick={()=>{setAlliances([]);setStates([]);setWatchOnly(false);setKnown(false);setMin('');setMax('');}}>Clear filters</button>
  </div>}
  <p className="muted" style={{margin:'10px 0 0'}} role="status">{rows.length===total?total+' players':rows.length+' of '+total+' players'}{' · State rank is the rank on the state’s published top 100, not among tracked players'}</p>
  {rows.length===0?<div className="empty">{total===0?'No players yet. Add alliances and refresh to retrieve their rosters.':'No players match these filters.'}</div>
   :view==='table'?<PlayerTable rows={shown} columns={standardColumns} caption="Players" expandedId={expanded} onToggle={id=>setExpanded(expanded===id?null:id)} renderDetail={r=><PlayerDetail row={r}/>}/>
   :<div className="intel-grid">{shown.map(r=><PlayerCard key={r.id} row={r} sort={sort} expanded={expanded===r.id} onToggle={()=>setExpanded(expanded===r.id?null:r.id)}><PlayerDetail row={r}/></PlayerCard>)}</div>}
  {rows.length>limit&&<p style={{textAlign:'center',marginTop:12}}><button type="button" onClick={()=>setLimit(limit+PAGE)}>Show {Math.min(PAGE,rows.length-limit)} more</button></p>}
 </div>;
}

export function PlayerDetail({row}){
 const {store,api}=useIntel();
 const obs=store.observations[row.fid]||[];
 const tiers=store.players[row.fid]?.manual?.troops;
 const changes=useMemo(()=>changesFor(store,[row.fid]).slice(0,5),[store,row.fid]);
 const [edit,setEdit]=useState(false),[draft,setDraft]=useState({});
 const l=store.players[row.fid]?.latest||{};
 return <>
  <Kv k="Labyrinth score">{row.lab?exactNumber(row.lab.score):'Unknown'}</Kv>
  <Kv k="State Labyrinth rank">{row.lab?.rank!=null?'#'+row.lab.rank+' · '+(row.lab.scope?.replace(/^state:(\d+):top(\d+)$/,'S$1 top $2')||'state'):'Not on the state top 100'}</Kv>
  {row.lab&&<Kv k="Score observed">{utc(row.lab.at)}</Kv>}
  <Kv k="City power">{exactNumber(row.power)}</Kv>
  <Kv k="Furnace">{row.furnace||'Unknown'}</Kv>
  <Kv k="Troop power">{row.troopPower!=null?exactNumber(row.troopPower):'Unknown'}</Kv>
  <Kv k="Known troop tiers">{tiers?<TroopTiers tiers={tiers}/>:<span className="muted">Unknown</span>}</Kv>
  <Kv k="Score growth">{row.growth?signed(row.growth.delta)+' since '+utc(row.growth.fromAt).slice(0,10):'No earlier score'}</Kv>
  <Kv k="Location observed">{row.locationAt?utc(row.locationAt)+' ('+ageLabel(row.locationAt)+')':'Never'}</Kv>
  <Kv k="Player ID"><span style={{userSelect:'all'}}>{row.fid}</span></Kv>
  <Kv k="Observations">{obs.length}</Kv>
  {changes.length>0&&<div><small className="muted">Recent observed changes</small>{changes.map(c=><div key={c.id} className="intel-kv"><span>{c.type==='alliance'?'Alliance':c.type==='lab'?'Labyrinth':c.type==='name'?'Name':c.type==='state'?'State':'Furnace'}</span><span>{fmtChange(c)}<br/><small className="muted">{utc(c.at)}</small></span></div>)}</div>}
  {edit?<div className="stack"><div className="row">{['infantry','lancer','marksman'].map(k=><label className="field grow" key={k} style={{margin:0}}><span style={{textTransform:'capitalize'}}>{k}</span><select value={draft[k]||''} onChange={e=>setDraft({...draft,[k]:e.target.value})}><option value="">Unknown</option>{TIER_OPTIONS.map(t=><option key={t}>{t}</option>)}</select></label>)}</div>
    <div className="row"><button type="button" className="primary" onClick={()=>{api.update(s=>setTroopTiers(s,row.fid,draft));setEdit(false);}}>Save tiers</button><button type="button" onClick={()=>setEdit(false)}>Cancel</button></div>
    <small className="muted">Entered by hand; never overwritten by a refresh.</small></div>
   :<div className="row"><button type="button" onClick={()=>{setDraft({...tiers});setEdit(true);}}>Edit troop tiers</button>
    <button type="button" aria-pressed={row.watch} onClick={()=>api.update(s=>setWatch(s,row.fid,!row.watch))}>{row.watch?'★ Remove from watchlist':'☆ Watch'}</button></div>}
 </>;
}
export const fmtChange=c=>c.type==='alliance'?(c.before?locationLabel(c.before):'No alliance')+' → '+(c.after?locationLabel(c.after):'No alliance'):c.type==='lab'?exactNumber(c.before)+' → '+exactNumber(c.after)+' ('+signed(c.after-c.before)+')':c.type==='state'?'S'+c.before+' → S'+c.after:c.before+' → '+c.after;
