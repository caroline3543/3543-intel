import {useState,useRef,useEffect} from 'react'
import {links,change} from '../../services/relationships.js'
import {RelationshipIcon,RELATIONSHIP_LABELS as labels} from './RelationshipIcon.jsx'
import {PlayerAvatar} from './PlayerAvatar.jsx'
import './relationships.css'
export function Relationships({id,people=[],prefs={},save,profile=false,issues=[],editorRef}){
 const dialog=useRef(),[q,search]=useState(''),[selected,select]=useState([]),[type,set]=useState('preferred'),[filter,show]=useState(''),[error,warn]=useState(''),[undo,remember]=useState(null)
 useEffect(()=>{if(editorRef)editorRef.current=()=>dialog.current?.showModal()},[editorRef])
 if(!save)return null
 const me=String(id),name=p=>p?.username||p?.name||p?.alias||p?.id
 const label=x=>name(people.find(p=>String(p.id)===x))||x
 const rows=links(prefs).filter(([a,b])=>a===me||b===me).map(([a,b,t])=>[a===me?b:a,t])
 const edit=(x,t)=>{select([x]);set(t);search('');warn('');if(!dialog.current.open)dialog.current.showModal()}
 const chips=t=>rows.filter(([x,k])=>!t||k===t).map(([x,k])=><button type="button" key={x} className={'rel-chip '+k} aria-label={labels[k]+' '+label(x)} onClick={()=>edit(x,k)}><RelationshipIcon type={k}/>{label(x)}</button>)
 // Profile: one row per relationship type with compact player chips (avatar, username, alliance).
 const person=x=>people.find(p=>String(p.id)===x)
 const profileRows=Object.keys(labels).map(t=>{const mine=rows.filter(([,k])=>k===t);return <div key={t} className="rel-row">
  <span className={'rel-tile '+t}><RelationshipIcon type={t} size={20} strokeWidth={1.7}/></span>
  <div className="rel-row-body"><p className="rel-row-title">{labels[t]}</p>
   {mine.length?<div className="rel-people">{mine.map(([x])=>{const p=person(x);return <button type="button" key={x} className={'rel-person '+t}
     aria-label={labels[t]+' '+label(x)+(p?.allianceTag?', '+p.allianceTag:'')+'. Edit'} onClick={()=>edit(x,t)}>
     <PlayerAvatar player={p||{username:label(x)}} size={22}/><span className="rel-person-name">{label(x)}</span>{p?.allianceTag&&<small>{p.allianceTag}</small>}</button>})}</div>
   :<p className="rel-none">None added</p>}</div></div>})
 function apply(v){
  const next=change(prefs,me,selected,v)
  if(!next)return warn('These players must also stay together. Check their relationships.')
  remember({before:prefs,after:next});save(next);select([]);search('');warn('')
 }
 return <div className={profile?'rel rel-profile':'rel'}>
 {profile?profileRows:chips()}
 {!profile&&<button type="button" className="rel-open" aria-label={'Relationships for '+label(me)} onClick={()=>dialog.current.showModal()}>+ Relationships</button>}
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
