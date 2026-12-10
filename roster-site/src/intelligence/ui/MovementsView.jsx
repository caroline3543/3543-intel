import {BUCKET_LABEL} from '../analysis.js';
import {locationLabel} from '../core.js';
export function MovementsView({rows,places,counts,candidates,onSelect,onLocate,busy,tag}){
 const total=rows.length||1;
 const entries=[
  ...(counts.inOriginal?[{id:'inOriginal',label:'In '+tag,count:counts.inOriginal}]:[]),
  ...places.filter(p=>p.key!=='inOriginal'&&p.key!=='noAlliance'&&p.key!=='unlocated'&&p.key!=='elsewhere').map(p=>({id:'place:'+p.key,label:locationLabel(p.key)+' (elsewhere)',count:p.count})),
  ...(counts.noAlliance?[{id:'noAlliance',label:'No alliance',count:counts.noAlliance}]:[]),
  ...(counts.unlocated?[{id:'unlocated',label:'Unlocated',count:counts.unlocated,hint:'Location not found yet. Not treated as left, transferred or inactive.'}]:[]),
  ...(counts.returned?[{id:'returned',label:'Observed returning to original alliance',count:counts.returned}]:[]),
 ];
 return <div>
  <h2>Current locations</h2>
  <small className="muted">Based only on what was observed at each manual refresh. Movements between refreshes are not inferred. Selecting a location shows only the captured players there, not the whole alliance.</small>
  {entries.map(e=><button type="button" key={e.id} className="intel-card loc-row" onClick={()=>onSelect(e.id)} aria-label={e.label+', '+e.count+' players. Show these players.'}>
   <div className="row" style={{flexWrap:'nowrap'}}><span className="grow intel-name">{e.label}</span><span className="num">{e.count} players ›</span></div>
   <div className="intel-bar"><i style={{width:e.count/total*100+'%'}}/></div>{e.hint&&<small className="muted">{e.hint}</small>}</button>)}
  {entries.length===0&&<div className="empty">No observations yet.</div>}
  <div className="section">
   <button type="button" disabled={!candidates.length||!!busy} onClick={onLocate}>Find unlocated players ({candidates.length})</button>
   <p className="muted" style={{marginTop:6}}>Looks each player up by ID, wherever they are now. One provider request per player, at most 25 at a time; overlapping snapshots share a single lookup.</p>
  </div>
 </div>;
}
export {BUCKET_LABEL};
