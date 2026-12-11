import {useEffect,useMemo,useState} from 'react';
import {CATEGORIES,addPerformance,removePerformance,addGroup,removeGroup,addNote,removeNote,undo,canUndo,validateGroup,sanitiseDraft,draftKey} from '../../../../src/services/foundryV4/review.js';

const TABS=[['attendance','Attendance'],['performance','Performance'],['coordination','Coordination'],['notes','Battle notes']];
const readDraft=slot=>{try{return sanitiseDraft(JSON.parse(localStorage.getItem(draftKey(slot))||'null'))}catch{return sanitiseDraft(null)}};
const writeDraft=(slot,d)=>{try{(d.players.length||d.categories.length||d.note)?localStorage.setItem(draftKey(slot),JSON.stringify(d)):localStorage.removeItem(draftKey(slot))}catch{}};

// Review workspace: attendance (existing component, semantics untouched) plus organiser-private performance,
// coordination and notes. Nothing here is ever included in player-facing messages.
export function ReviewWorkspace({plan,players,subIds,by='Organiser',onReview,attendance,say}){
  const [tab,setTab]=useState('attendance');
  const review=plan.v4?.review||{};
  const slot=(plan.occurrenceId||'slot');
  const [picked,setPicked]=useState([]),[cats,setCats]=useState([]),[query,setQuery]=useState(''),[filter,setFilter]=useState('all');
  const [group,setGroup]=useState({players:[],context:'',notes:''}),[note,setNote]=useState(''),[error,setError]=useState('');
  const [restore,setRestore]=useState(()=>{const d=readDraft(slot);return d.players.length||d.categories.length?d:null});
  useEffect(()=>{if(!restore)writeDraft(slot,{players:picked,categories:cats,note})},[picked,cats,note,restore,slot]);
  const shown=useMemo(()=>players.filter(p=>(!query||p.name.toLowerCase().includes(query.trim().toLowerCase()))&&(filter==='all'||(filter==='subs')===subIds.has(p.id))),[players,query,filter,subIds]);
  const toggle=(list,set,id)=>set(list.includes(id)?list.filter(x=>x!==id):[...list,id]);
  const entries=Object.entries(review.performance||{});
  const nameOf=id=>players.find(p=>p.id===id)?.name||id;
  const savePerf=()=>{
    if(!picked.length||!cats.length){setError(!picked.length?'Select at least one player.':'Choose at least one category.');return}
    const out=addPerformance(review,{players:picked,categories:cats,by});
    onReview(out.review);setError('');
    say(out.added+out.merged?'Saved '+(out.added+out.merged)+' entries':'Already recorded',{undo:()=>onReview(undo(out.review).review)});
    setPicked([]);
  };
  const Row=({p,on,onClick})=><button type="button" key={p.id} className="fv4-row fv4-pick" data-fv4-pick={p.id} aria-pressed={on} onClick={onClick}><span className="fv4-pick-box" aria-hidden="true">{on?'✓':''}</span><span>{p.name}</span>{subIds.has(p.id)&&<span className="fv4-chip">Sub</span>}</button>;
  return <section className="fv4-review" data-fv4-review aria-label="Review">
    <div className="fv4-tabs" role="tablist" aria-label="Review sections">{TABS.map(([id,label])=><button type="button" key={id} role="tab" aria-selected={tab===id} data-fv4-review-tab={id} className="fv4-tab" onClick={()=>setTab(id)}>{label}</button>)}</div>
    {tab==='attendance'&&attendance}
    {tab==='performance'&&<div data-fv4-performance>
      <p className="fv4-sub">Private to organisers. Select players and what they did, then save. Missing data is simply not recorded.</p>
      {restore&&<p className="fv4-warn" role="status" data-fv4-draft>You have an unsaved selection from earlier. <button type="button" className="fv4-link" onClick={()=>{setPicked(restore.players);setCats(restore.categories);setRestore(null)}}>Restore it</button> <button type="button" className="fv4-link" onClick={()=>{setRestore(null)}}>Discard</button></p>}
      <input className="fv4-input" type="search" aria-label="Search players" placeholder="Search players" value={query} onChange={e=>setQuery(e.target.value)}/>
      <div className="fv4-plan-actions" role="group" aria-label="Filter players">{[['all','All'],['combat','Combatants'],['subs','Substitutes']].map(([id,l])=><button type="button" key={id} className="fv4-btn" aria-pressed={filter===id} onClick={()=>setFilter(id)}>{l}</button>)}</div>
      <div className="fv4-plan-actions"><button type="button" className="fv4-btn" data-fv4-select-shown onClick={()=>setPicked([...new Set([...picked,...shown.map(p=>p.id)])])}>Select all shown</button><button type="button" className="fv4-btn" onClick={()=>setPicked([])}>Clear</button><span className="fv4-sub">{picked.length} selected</span></div>
      <div className="fv4-plan-list">{shown.map(p=><Row key={p.id} p={p} on={picked.includes(p.id)} onClick={()=>toggle(picked,setPicked,p.id)}/>)}{!shown.length&&<p className="fv4-sub">No players match.</p>}</div>
      <div className="fv4-plan-actions" role="group" aria-label="Categories">{CATEGORIES.map(c=><button type="button" key={c} className="fv4-btn" aria-pressed={cats.includes(c)} onClick={()=>toggle(cats,setCats,c)}>{c}</button>)}</div>
      {error&&<p className="fv4-warn" role="alert">{error}</p>}
      <div className="fv4-plan-actions"><button type="button" className="fv4-btn fv4-primary" data-fv4-save-next onClick={savePerf}>Save & next</button>
        <button type="button" className="fv4-btn" disabled={!canUndo(review)} onClick={()=>{onReview(undo(review).review);say('Undone')}}>Undo</button></div>
      {entries.length>0&&<details className="fv4-msg" data-fv4-recorded open><summary><span className="fv4-msg-title">Recorded</span><span className="fv4-chip">{entries.length}</span></summary>
        {entries.map(([k,e])=><div key={k} className="fv4-rec"><span>{nameOf(e.playerId)} · {e.category}{e.by.length>1?' · '+e.by.length+' organisers':''}</span><button type="button" className="fv4-link" aria-label={'Remove '+nameOf(e.playerId)+' '+e.category} onClick={()=>onReview(removePerformance(review,[k]))}>Remove</button></div>)}</details>}
    </div>}
    {tab==='coordination'&&<div data-fv4-coordination>
      <p className="fv4-sub">Players who worked together. Choose at least two and say what they did. Pairs are never guessed.</p>
      <div className="fv4-plan-list">{players.map(p=><Row key={p.id} p={p} on={group.players.includes(p.id)} onClick={()=>setGroup({...group,players:group.players.includes(p.id)?group.players.filter(x=>x!==p.id):[...group.players,p.id]})}/>)}</div>
      <input className="fv4-input" aria-label="What did they do together" placeholder="What did they do together?" value={group.context} onChange={e=>setGroup({...group,context:e.target.value})}/>
      <textarea className="fv4-textarea" aria-label="Group notes" placeholder="Notes (optional)" value={group.notes} onChange={e=>setGroup({...group,notes:e.target.value})} rows={2}/>
      {error&&<p className="fv4-warn" role="alert">{error}</p>}
      <button type="button" className="fv4-btn fv4-primary" data-fv4-add-group onClick={()=>{const e=validateGroup(group);if(e){setError(e);return}const out=addGroup(review,{...group,by});onReview(out.review);setGroup({players:[],context:'',notes:''});setError('');say('Group saved')}}>Save group</button>
      {(review.coordination||[]).map(g=><div key={g.id} className="fv4-rec" data-fv4-group><span>{g.players.map(nameOf).join(', ')} · {g.context}</span><button type="button" className="fv4-link" onClick={()=>onReview(removeGroup(review,g.id))}>Remove</button></div>)}
    </div>}
    {tab==='notes'&&<div data-fv4-notes>
      <p className="fv4-sub">Only organisers see these. They are never shared with players.</p>
      <textarea className="fv4-textarea" aria-label="Battle note" value={note} onChange={e=>setNote(e.target.value)} rows={4} placeholder="What should the next plan remember?"/>
      <button type="button" className="fv4-btn fv4-primary" data-fv4-add-note disabled={!note.trim()} onClick={()=>{onReview(addNote(review,{text:note,by}));setNote('');say('Note saved')}}>Save note</button>
      {(review.notes||[]).map(n=><div key={n.id} className="fv4-rec" data-fv4-note><span>{n.text}</span><button type="button" className="fv4-link" onClick={()=>onReview(removeNote(review,n.id))}>Remove</button></div>)}
    </div>}
  </section>;
}
