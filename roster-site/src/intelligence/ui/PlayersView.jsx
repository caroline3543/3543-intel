import {useMemo,useState} from 'react';
import {useIntel} from './ctx.js';
import {Chips,Toolbar,Notice} from './parts.jsx';
import {PlayerCard,PlayerTable,standardColumns,Kv,TroopTiers,whereLabel} from './PlayerList.jsx';
import {playerDirectory,PLAYER_SORT_LABELS,trackedStates,defaultDir,metricFids} from '../directory.js';
import {setWatch,setTroopTiers,setNote} from '../manual.js';
import {changesFor} from '../analysis.js';
import {exactNumber,signed,utc,ageLabel,locationLabel} from '../core.js';
import {playerCsv} from '../portable.js';
import {FileDownload} from './parts.jsx';
import {PlayerProfile,fmtChange} from './PlayerProfile.jsx';
export {fmtChange};

const PAGE=60;
export function toDisplay(row){return {...row,id:row.fid,where:whereLabel(row),lastKnown:row.lab?Date.now()-Date.parse(row.lab.at)>6*3600*1000:false};}

const METRIC_LABELS={fc8:'FC8 members',helios:'Known Helios',top100:'Top 100 Lab'};
export function PlayersView({preset,metric=null}){
 const {store,prefs,setPref}=useIntel();
 const [search,setSearch]=useState(''),[expanded,setExpanded]=useState(null),[limit,setLimit]=useState(PAGE),[filters,setFilters]=useState(false);
 const [alliances,setAlliances]=useState(preset?[preset]:[]),[states,setStates]=useState([]),[watchOnly,setWatchOnly]=useState(false),[known,setKnown]=useState(false),[min,setMin]=useState(''),[max,setMax]=useState('');
 const {sort,dir,view}=prefs.players;const set=p=>setPref('players',p);
 const allStates=trackedStates(store);
 const num=v=>v===''||!/^\d+$/.test(v.replace(/,/g,''))?null:Number(v.replace(/,/g,''));
 const [metricOn,setMetricOn]=useState(Boolean(metric&&preset));
 const metricSet=useMemo(()=>metricOn&&preset&&store.alliances[preset]?metricFids(store,store.alliances[preset],metric):null,[metricOn,preset,metric,store]);
 const rows=useMemo(()=>playerDirectory(store,{states,alliances,search,watchOnly,knownOnly:known,min:num(min),max:num(max),sort,dir,fids:metricSet}).map(toDisplay),[store,states,alliances,search,watchOnly,known,min,max,sort,dir,metricSet]);
 const total=useMemo(()=>playerDirectory(store,{}).length,[store]);
 const keys=Object.values(store.alliances).filter(a=>!a.archivedAt).map(a=>a.key);
 const shown=rows.slice(0,limit);
 const filterCount=alliances.length+states.length+(watchOnly?1:0)+(known?1:0)+(min?1:0)+(max?1:0);
 return <div>
  <input className="intel-search" type="search" aria-label="Search players" placeholder="Search name or player ID" value={search} onChange={e=>{setSearch(e.target.value);setLimit(PAGE);}}/>
  {allStates.length>1&&<Chips label="Filter by state" allLabel="All states" multi items={allStates.map(s=>[s,'S'+s])} value={states} onChange={v=>{setStates(v);setLimit(PAGE);}}/>}
  {metricSet&&<div className="intel-chips"><button type="button" aria-pressed="true" aria-label={'Remove filter: '+METRIC_LABELS[metric]+' in '+locationLabel(preset)} onClick={()=>setMetricOn(false)}>{METRIC_LABELS[metric]} · {locationLabel(preset)} ✕</button></div>}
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

export function PlayerDetail({row}){return <PlayerProfile row={row}/>;}
