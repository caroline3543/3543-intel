import {assignmentLabel,roleName} from './screenshotImportPlan.js';

const place=(assignment,alliance,legion)=>!assignment?'Unassigned'
  :assignment.alliance===alliance&&assignment.legion===legion?roleName(assignment.role):assignmentLabel(assignment);
const n=value=>Number(value).toLocaleString();

function Row({category,row,alliance,legion,disabled,onExclude,onRestore}) {
  const value=category.id==='new'?n(row.after)
    :category.id==='updated'?<><span className="ri-from">{n(row.before)}</span><span aria-hidden="true"> → </span><strong>{n(row.after)}</strong><span className="ri-sr"> to </span></>
    :category.id==='teams'?'Leaves '+row.team+(row.from?' · moves from Legion '+row.from.legion:'')
    :category.id==='excluded'?null
    :<><span className="ri-from">{place(row.before,alliance,legion)}</span><span aria-hidden="true"> → </span><strong>{place(row.after,alliance,legion)}</strong></>;
  const summary=<><span className="ri-change-name">{row.name}</span>{value!==null&&<span className="ri-change-value">{value}</span>}</>;
  if(category.id==='excluded')return <li className="ri-change-row">{summary}
    <button type="button" disabled={disabled} onClick={()=>onRestore(row.id)} aria-label={'Restore '+row.name}>Restore</button></li>;
  // Routine rows stay flat; before/after and the per-player exclusion open on demand.
  const detail=category.id==='new'?['Troop power','Not recorded → '+n(row.after)]
    :category.id==='updated'?['Troop power',n(row.before)+' → '+n(row.after)]
    :category.id==='teams'?['Team allocation','Leaves '+row.team+(row.from?' · moves from Legion '+row.from.legion:'')]
    :['Registration',place(row.before,alliance,legion)+' → '+place(row.after,alliance,legion)];
  return <li><details className="ri-change-item">
    <summary className="ri-change-row" aria-label={row.name+' details'}>{summary}</summary>
    <div className="ri-change-detail"><small>{detail[0]}</small><p>{detail[1]}</p>
      {category.id!=='teams'&&category.id!=='conflicts'&&<button type="button" disabled={disabled} onClick={()=>onExclude(row.id)} aria-label={'Exclude '+row.name}>Exclude player</button>}</div>
  </details></li>;
}

// Source (the pasted list), matched (players found in the roster) and projected (what the roster holds after saving)
// are three different numbers; showing them apart is what lets an organiser see where a gap came from.
function Totals({totals}) {
  if(!totals)return null;
  const {capacity,source,matched,projected}=totals;
  return <div className="ri-totals" role="group" aria-label="Registration totals">
    <div className="ri-total" data-tone="confirmed"><strong>{source.join}/{capacity.join}</strong><span>Combatants in source</span></div>
    <div className="ri-total" data-tone="substitute"><strong>{source.sub}/{capacity.sub}</strong><span>Substitutes in source</span></div>
    <p className="ri-total-line">Matched {matched.join} combatants · {matched.sub} substitutes. After saving {projected.join}/{capacity.join} · {projected.sub}/{capacity.sub}.</p>
  </div>;
}

export function ImportChangeReview({summary,alliance,legion,disabled,onExclude,onRestore,heldCount=0,total,totals}) {
  const attention=summary.categories.some(category=>category.attention);
  return <div className="ri-review" aria-label="Import changes">
    <p className="ri-review-scope">Only this event will be updated.</p>
    <p className="ri-review-lead" role="status">{total} {total===1?'player':'players'} · {attention?summary.categories.filter(c=>c.attention).length+' to check':'nothing needs attention'}</p>
    {!attention&&<p className="ri-review-clear">No cross-legion conflicts or team changes.</p>}
    <Totals totals={totals}/>
    {summary.categories.map(category=><details key={category.id} className={'ri-change-group'+(category.attention?' ri-attention':'')} open={category.attention}>
      <summary><span className="ri-group-label"><span>{category.label}</span><small>{category.count} {category.count===1?'player':'players'}</small></span></summary>
      {category.id==='unresolved'
        ?<p className="ri-change-note">{heldCount>0?heldCount+' held-back '+(heldCount===1?'entry isn’t':'entries aren’t')+' part of this import. ':''}Match these players before saving.</p>
        :<ul className="ri-change-list">{category.rows.map(row=><Row key={category.id+row.id} category={category} row={row} alliance={alliance} legion={legion} disabled={disabled} onExclude={onExclude} onRestore={onRestore}/>)}</ul>}
    </details>)}
  </div>;
}
