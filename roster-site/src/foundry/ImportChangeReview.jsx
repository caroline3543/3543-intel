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
  return <li className="ri-change-row">
    <span className="ri-change-name">{row.name}</span>
    {value!==null&&<span className="ri-change-value">{value}</span>}
    {category.id==='excluded'
      ?<button type="button" disabled={disabled} onClick={()=>onRestore(row.id)} aria-label={'Restore '+row.name}>Restore</button>
      :category.id!=='teams'&&category.id!=='conflicts'&&<button type="button" disabled={disabled} onClick={()=>onExclude(row.id)} aria-label={'Exclude '+row.name}>Exclude</button>}
  </li>;
}

// Categories open when they need attention; routine first-time records stay collapsed.
export function ImportChangeReview({summary,alliance,legion,disabled,onExclude,onRestore,heldCount=0,total}) {
  const attention=summary.categories.some(category=>category.attention);
  return <div className="ri-review" aria-label="Import changes">
    <p className="ri-review-lead" role="status">{total} {total===1?'player':'players'} · {attention?summary.categories.filter(c=>c.attention).length+' to check':'nothing needs attention'}</p>
    {!attention&&<p className="ri-review-clear">No cross-legion conflicts or team changes.</p>}
    {summary.categories.map(category=><details key={category.id} className={'ri-change-group'+(category.attention?' ri-attention':'')} open={category.attention}>
      <summary><span>{category.label}</span><strong>{category.count}</strong></summary>
      {category.id==='unresolved'
        ?<p className="ri-change-note">{heldCount>0?heldCount+' held-back '+(heldCount===1?'entry isn’t':'entries aren’t')+' part of this import. ':''}Match these players before saving.</p>
        :<ul className="ri-change-list">{category.rows.map(row=><Row key={category.id+row.id} category={category} row={row} alliance={alliance} legion={legion} disabled={disabled} onExclude={onExclude} onRestore={onRestore}/>)}</ul>}
    </details>)}
  </div>;
}
