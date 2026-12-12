import {useState,useRef} from 'react'
import {links,change} from '../../services/relationships.js'
import './relationships.css'
const labels={preferred:'Works well with',together:'Must stay together',apart:'Keep apart'}
const icons={
 preferred:'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M9 11a4 4 0 1 0 0-8 4 4 0 1 0 0 8 M22 21v-2a4 4 0 0 0-3-4 M16 3a4 4 0 0 1 0 8',
 apart:'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M9 11a4 4 0 1 0 0-8 4 4 0 1 0 0 8 M17 8l5 5 M22 8l-5 5',
 together:'M20.8 4.6a5.5 5.5 0 0 0-7.8 0l-1 1-1-1a5.5 5.5 0 0 0-7.8 7.8l8.8 8.8 8.8-8.8a5.5 5.5 0 0 0 0-7.8 M12 5.6 8.7 9a2 2 0 0 0 3 3l1-1a2 2 0 0 1 3 0l3 3 M15 18l-2-2 M17 16l-2-2'}
export function Relationships({id,people=[],prefs={},save,profile=false,issues=[]}){
 const dialog=useRef(),[q,search]=useState(''),[selected,select]=useState([]),[type,set]=useState('preferred'),[filter,show]=useState(''),[error,warn]=useState(''),[undo,remember]=useState(null)
 if(!save)return null
 const me=String(id),name=p=>p?.username||p?.name||p?.alias||p?.id
 const label=x=>name(people.find(p=>String(p.id)===x))||x
 const rows=links(prefs).filter(([a,b])=>a===me||b===me).map(([a,b,t])=>[a===me?b:a,t])
 const edit=(x,t)=>{select([x]);set(t);search('');warn('');if(!dialog.current.open)dialog.current.showModal()}
 const chips=t=>rows.filter(([x,k])=>!t||k===t).map(([x,k])=><button type="button" key={x} className={'rel-chip '+k} aria-label={labels[k]+' '+label(x)} onClick={()=>edit(x,k)}><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d={icons[k]}/></svg>{label(x)}</button>)
 function apply(v){
  const next=change(prefs,me,selected,v)
  if(!next)return warn('These players must also stay together. Check their relationships.')
  remember({before:prefs,after:next});save(next);select([]);search('');warn('')
 }
 return <div className="rel">
 {profile?Object.keys(labels).map(t=><div key={t}>{labels[t]}<div>{chips(t).length?chips(t):'None added'}</div></div>):chips()}
 <button type="button" className="rel-open" aria-label={'Relationships for '+label(me)} onClick={()=>dialog.current.showModal()}>{profile?'Edit relationships':'+ Relationships'}</button>
 <dialog ref={dialog} aria-label="Relationships" className="rel-dialog">
 <button type="button" style={{float:'right'}} onClick={()=>dialog.current.close()}>Done</button>
 <h3>Relationships</h3><p>{label(me)}</p>
 <select aria-label="Filter relationships" value={filter} onChange={e=>show(e.target.value)}><option value="">All relationships</option>{Object.keys(labels).map(k=><option key={k} value={k}>{k==='preferred'?'Preferred':k==='apart'?'Apart':'Together'}</option>)}<option value="conflicts">Conflicts</option></select>
 {rows.filter(([x,k])=>!filter||filter===k||filter==='conflicts'&&issues.some(([a,b])=>[a,b].includes(x)&&[a,b].includes(me))).map(([x,k])=><div key={x}><button type="button" onClick={()=>edit(x,k)}>{label(x)} · {labels[k]}</button></div>)}
 <h4>{selected.length?'Edit relationship':'Add relationship'}</h4>
 <select aria-label="Relationship type" value={type} onChange={e=>set(e.target.value)}>{Object.entries(labels).map(([k,l])=><option key={k} value={k}>{l}</option>)}</select>
 <input aria-label="Player name or ID" placeholder="Player name or ID" value={q} onChange={e=>search(e.target.value)}/>
 {q.trim()&&people.filter(p=>String(p.id)!==me&&[name(p),p.alias,p.id,p.fid].some(x=>String(x||'').toLowerCase().includes(q.trim().toLowerCase()))).slice(0,10).map(p=><button type="button" key={p.id} onClick={()=>{select([...new Set([...selected,String(p.id)])]);search('')}}>{name(p)} · {p.fid||p.id}</button>)}
 <div>{selected.map(x=><button type="button" key={x} onClick={()=>select(selected.filter(y=>x!==y))}>{label(x)} ×</button>)}</div>
 {error&&<p role="alert">{error}</p>}
 <button type="button" disabled={!selected.length} onClick={()=>apply(type)}>Save</button>
 {!!selected.length&&<button type="button" onClick={()=>apply(null)}>Remove</button>}
 {undo&&<button type="button" onClick={()=>{if(JSON.stringify(links(prefs))!==JSON.stringify(links(undo.after)))return warn('Relationships changed. Review them before editing.');save({...prefs,pairs:undo.before.pairs||[],rules:undo.before.rules||{}});remember(null)}}>Undo</button>}
 </dialog></div>
}
