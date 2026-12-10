import {useMemo,useState} from 'react';
import {Dialog,plural} from './parts.jsx';
import {searchSources,MIN_SOURCES,MAX_SOURCES,selectionProblem} from '../sources.js';

const GROUPS=[['own','Our alliances','Current rosters from Members.'],['tracked','Tracked opponents','Current rosters kept up to date in Intelligence, or looked up here.'],['saved','Saved teams','Rosters saved at a point in time. Their members do not change.']];
export function SourcePicker({sources,initial,onApply,onCancel,onLookup,lookup}){
 const [draft,setDraft]=useState(initial);
 const [query,setQuery]=useState('');
 const [state,setState]=useState(''),[tag,setTag]=useState('');
 const full=draft.length>=MAX_SOURCES;
 const byId=useMemo(()=>Object.fromEntries([...sources.own,...sources.tracked,...sources.saved].map(s=>[s.id,s])),[sources]);
 const toggle=id=>setDraft(d=>d.includes(id)?d.filter(x=>x!==id):d.length>=MAX_SOURCES?d:[...d,id]);
 const problem=selectionProblem(draft);
 const empty=!sources.own.length&&!sources.tracked.length&&!sources.saved.length;
 const lookupReady=/^[1-9]\d{0,4}$/.test(state.trim())&&tag.trim();
 return <Dialog title="Choose alliances" id="cmp-pick-h" onClose={onCancel}>
  <p className="muted">Choose two to four to compare. “Current” shows an alliance as it is now; “Saved” is a team as it was captured.</p>
  <input type="search" aria-label="Search by alliance tag, state or saved team name" placeholder="Search tag, state or team name" value={query} onChange={e=>setQuery(e.target.value)} style={{marginTop:10}}/>
  <p role="status" style={{marginTop:8,fontWeight:600}}>{plural(draft.length,'alliance')} chosen of {MAX_SOURCES}{full?' · you can compare up to four':''}</p>
  {empty&&<p className="cmp-notice">Nothing to compare yet. Add players in Members, track alliances in Intelligence, or look one up below.</p>}
  {GROUPS.map(([key,title,help])=>{const list=searchSources(sources[key],query);if(!sources[key].length)return null;
   return <div className="cmp-group" key={key}><h3>{title}</h3><small>{help}</small>
    <div className="cmp-opts">{list.length?list.map(s=>{const on=draft.includes(s.id);const blocked=!on&&full;
     return <label key={s.id} className="cmp-opt" data-on={on} data-disabled={blocked}>
      <input type="checkbox" checked={on} disabled={blocked} onChange={()=>toggle(s.id)}/>
      <span style={{minWidth:0}}><span className="t">{s.subtitle&&!s.tag?s.title:(s.tag||s.title)}{s.state?' · S'+s.state:''}</span>
       <small style={{display:'block'}}>{s.subtitle&&s.tag?s.subtitle+' · ':''}{s.kindLabel} · {plural(s.rosterSize,'player')}</small></span></label>;
    }):<small>No match.</small>}</div></div>;})}
  <details style={{marginTop:12}}><summary>Find another alliance</summary>
   <p className="muted">Look up an alliance in any state. It is added to this list for now and is not saved to Intelligence.</p>
   <div className="row" style={{marginTop:8}}>
    <input type="text" inputMode="numeric" aria-label="State number" placeholder="State" value={state} onChange={e=>setState(e.target.value)} style={{width:96}}/>
    <input type="text" aria-label="Alliance tag (capitalisation matters)" placeholder="Alliance tag" value={tag} onChange={e=>setTag(e.target.value)} style={{flex:1,width:'auto',minWidth:120}}/>
    <button type="button" disabled={!lookupReady||lookup.busy} onClick={async()=>{const id=await onLookup(state.trim(),tag.trim());if(id)setDraft(d=>d.includes(id)||d.length>=MAX_SOURCES?d:[...d,id]);}}>{lookup.busy?'Looking up…':'Look up'}</button></div>
   {lookup.message&&<p role="status" className="cmp-notice" style={{marginTop:8}}>{lookup.message}</p>}
  </details>
  <div className="cmp-foot">
   <small style={{marginRight:'auto'}}>{problem&&draft.length<MIN_SOURCES?problem:''}</small>
   <button type="button" onClick={onCancel}>Cancel</button>
   <button type="button" className="gold" disabled={!!problem} onClick={()=>onApply(draft.filter(id=>byId[id]||true))}>{problem?'Compare':'Compare '+draft.length}</button>
  </div>
 </Dialog>;
}
