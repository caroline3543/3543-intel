import {useCallback,useEffect,useMemo,useRef,useState,useSyncExternalStore} from 'react';
import './compare.css';
import {useIntelligence} from '../../intelligence/ui/useIntelligence.js';
import {refreshAlliances} from '../../intelligence/retrieval.js';
import {mightpulseRequest} from '../../../../src/services/mightpulseService.js';
import {normalizeRosterResponse} from '../../svs/RosterFurnace.jsx';
import {listSources,resolveAll,nameSources,sourceId,parseSourceId,externalFromRoster,MIN_SOURCES} from '../sources.js';
import {analyse,freshnessText,DEFAULT_HELIOS} from '../engine.js';
import {compareState,takeIntent,INTENT_EVENT} from '../state.js';
import {utc} from '../../intelligence/core.js';
import {Id,slotStyle,reducedMotion,plural} from './parts.jsx';
import {Furnace} from './Furnace.jsx';
import {Helios} from './Helios.jsx';
import {Power} from './Power.jsx';
import {Labyrinth} from './Labyrinth.jsx';
import {SourcePicker} from './SourcePicker.jsx';
import {ReportDialog} from './ReportDialog.jsx';

// Kept for the whole visit so leaving Compare and coming back restores the same view.
const memory={external:{},ui:{furnaceMode:'players',furnaceBin:4,helios:DEFAULT_HELIOS,heliosScale:'players',labView:'side'}};
const SECTIONS=[['cmp-furnace','Furnace'],['cmp-helios','Helios'],['cmp-power','City power'],['cmp-lab','Labyrinth']];
const plain=e=>e?.status===429?'The game service is busy right now.':'The game service could not be reached.';

export function CompareWorkspace({players=[],plan=null,request=mightpulseRequest,onStates=null}){
 const {api,store,ready,loadError}=useIntelligence();
 const sel=useSyncExternalStore(compareState.subscribe,compareState.get,compareState.get);
 const [ui,setUiState]=useState(memory.ui);
 const setUi=useCallback(patch=>{memory.ui={...memory.ui,...patch};setUiState(memory.ui);},[]);
 const [external,setExternal]=useState(memory.external);
 const [picker,setPicker]=useState(null),[sharing,setSharing]=useState(false);
 const [busy,setBusy]=useState(false),[outcome,setOutcome]=useState(null),[lookup,setLookup]=useState({busy:false,message:''});
 const busyRef=useRef(false);
 const ctx=useMemo(()=>({store:ready?store:null,players,plan,external}),[ready,store,players,plan,external]);
 const catalogue=useMemo(()=>listSources(ctx),[ctx]);
 const resolved=useMemo(()=>nameSources(resolveAll(sel.ids,ctx)),[sel.ids,ctx]);
 const usable=resolved.filter(s=>!s.missing&&s.rosterSize>0);
 const unavailable=resolved.filter(s=>s.missing||s.rosterSize===0);
 const analysis=useMemo(()=>usable.length>=MIN_SOURCES?analyse(usable,ui.helios):null,[usable,ui.helios]);

 const openPicker=useCallback((draft)=>setPicker({draft}),[]);
 // Requests from Members, Intelligence and Events: apply complete pairs, otherwise pre-fill the chooser.
 const handleIntent=useCallback(()=>{
  const i=takeIntent();if(!i)return;
  const current=compareState.get().ids;
  if(i.ids.length>=MIN_SOURCES)compareState.apply(i.ids);
  else openPicker([...new Set([...i.ids,...current])].slice(0,4));
 },[openPicker]);
 useEffect(()=>{handleIntent();window.addEventListener(INTENT_EVENT,handleIntent);return()=>window.removeEventListener(INTENT_EVENT,handleIntent);},[handleIntent]);

 const lookUp=useCallback(async(state,tag)=>{
  setLookup({busy:true,message:''});
  try{
   const response=await request('alliance',{state:Number(state),tag});
   const members=normalizeRosterResponse(response,state,tag);
   const id=sourceId.external(state,tag);
   memory.external={...memory.external,[id]:externalFromRoster(state,tag,members,new Date().toISOString())};
   setExternal(memory.external);setLookup({busy:false,message:'Found '+tag+' in state '+state+' with '+plural(members.length,'player')+'.'});
   return id;
  }catch(e){
   setLookup({busy:false,message:e?.status===404||/does not match|different state|missing|not found/i.test(e?.message||'')?'No alliance was found with that tag in that state. Check the spelling; capital letters matter.':plain(e)});
   return null;
  }
 },[request]);

 const refresh=useCallback(async()=>{
  if(busyRef.current)return;
  busyRef.current=true;setBusy(true);setOutcome(null);
  const done=[],failed=[],skipped=[];
  const tracked=resolved.filter(s=>s.type==='alliance'),exts=resolved.filter(s=>s.type==='ext');
  for(const s of resolved)if(s.type==='own')skipped.push({s,why:'is refreshed from Members'});else if(s.type!=='alliance'&&s.type!=='ext')skipped.push({s,why:'is a saved team and does not change'});
  if(tracked.length&&api){
   try{
    const r=await refreshAlliances(api,tracked.map(s=>parseSourceId(s.id).key),{request,paceMs:250});
    for(const s of tracked){const key=parseSourceId(s.id).key;if(r.ok.includes(key))done.push(s);else{const f=r.failed.find(x=>x.key===key);failed.push({s,why:f?plain(f):r.aborted?'was not reached because the service asked us to slow down':'could not be refreshed'});}}
   }catch(e){for(const s of tracked)failed.push({s,why:plain(e)});}
  }
  for(const s of exts){
   const p=parseSourceId(s.id);
   const id=await lookUp(p.state,p.tag);
   (id?done:failed).push(id?s:{s,why:'could not be looked up'});
  }
  setOutcome({done:done.map(x=>x.short||x.s?.short),failed:failed.map(f=>({name:f.s.short,why:f.why,since:f.s.observedTo})),skipped,at:new Date().toISOString()});
  busyRef.current=false;setBusy(false);
 },[resolved,api,request,lookUp]);

 const go=id=>{const el=document.getElementById(id);el?.scrollIntoView?.({behavior:reducedMotion()?'auto':'smooth',block:'start'});el?.focus?.({preventScroll:true});};
 const apply=ids=>{compareState.apply(ids);setPicker(null);};
 const refreshable=resolved.some(s=>s.type==='alliance'||s.type==='ext');
 const needsLookup=unavailable.filter(s=>s.type==='ext');

 return <div className="cmp" data-testid="compare-workspace">
  {!sel.persisted&&<div className="cmp-notice" role="status">This device can’t remember your comparison. It will stay while this page is open.</div>}
  {loadError&&!ready&&<div className="cmp-notice error" role="alert">Saved intelligence could not be opened, so tracked alliances and saved teams are not available. Our alliances still work.</div>}
  <div className="cmp-title">
   <div><h2>Compare</h2><p className="muted">Compare alliance and battle team strength.</p></div>
   {analysis&&<button type="button" className="gold" onClick={()=>setSharing(true)}>Share report</button>}
  </div>
  <div className="cmp-bar">
   {onStates&&<button type="button" aria-pressed="false" onClick={onStates}>States</button>}
   <button type="button" aria-pressed="true" aria-current="page" disabled>Alliances</button>
   {resolved.length>=MIN_SOURCES&&<>
    <button type="button" onClick={()=>openPicker(sel.ids)}>Change alliances</button>
    <button type="button" onClick={refresh} disabled={busy||!refreshable} aria-busy={busy} title={refreshable?undefined:'Our alliances refresh from Members, and saved teams do not change.'}>{busy?'Refreshing…':'Refresh data'}</button>
   </>}
  </div>
  {resolved.length<MIN_SOURCES?<EmptyState onChoose={()=>openPicker(sel.ids)} recents={sel.recents} onRecent={ids=>apply(ids)} names={id=>[...catalogue.own,...catalogue.tracked,...catalogue.saved].find(s=>s.id===id)?.label||id}/>:<>
   {busy&&<div role="status" aria-live="polite"><small>Refreshing data. This can take a few seconds.</small><div className="cmp-progress"><i/></div></div>}
   {outcome&&<Outcome outcome={outcome} onRetry={refresh} busy={busy}/>}
   <div className="cmp-chips" aria-label="Selected alliances">{resolved.map((s,i)=><div className="cmp-chip" style={slotStyle(i)} key={s.id}>
    <b><span className={'cmp-mark k'+(i%4)} aria-hidden="true"/>{s.short}{s.state&&!String(s.short).includes('S'+s.state)?' · S'+s.state:''}</b>
    <small>{s.rosterSize} {s.rosterSize===1?'player':'players'} · {s.current?'Current alliance':s.kindLabel.split(' · ')[0]}</small>
   </div>)}</div>
   <details className="cmp-fresh"><summary>Source dates and details</summary>
    {resolved.map((s,i)=><div key={s.id} style={{margin:'8px 0'}}><Id source={s} i={i}/> <small>· {s.kindLabel}{s.subtitle?' · '+s.subtitle:''}</small>
     <small style={{display:'block'}}>{freshnessText(s)}</small>
     {s.association&&<small style={{display:'block'}}>Saved membership unchanged · {s.association.elsewhere} of {s.rosterSize} now in other alliances</small>}
     {s.duplicates>0&&<small style={{display:'block'}}>{s.duplicates} duplicate entries combined</small>}
     {s.missing&&<small className="cmp-flag" style={{display:'block'}}>{s.note}</small>}</div>)}
   </details>
   {unavailable.length>0&&<div className="cmp-notice" role="status">{unavailable.map(s=>s.short||s.label).join(', ')} {unavailable.length===1?'is':'are'} not available and left out.{needsLookup.length?' Use Refresh data to look '+(needsLookup.length===1?'it':'them')+' up again.':' Use Change alliances to replace '+(unavailable.length===1?'it':'them')+'.'}</div>}
   {analysis?<>
    {(analysis.sizeNote||analysis.typeNote)&&<div className="cmp-notice" role="note">{[analysis.typeNote,analysis.sizeNote].filter(Boolean).join(' ')}</div>}
    <nav className="cmp-nav" aria-label="Jump to section">{SECTIONS.map(([id,t])=><a href={'#'+id} key={id} onClick={e=>{e.preventDefault();go(id);}}>{t} ↓</a>)}</nav>
    <Furnace rows={analysis.rows} uiState={ui} setUi={setUi}/>
    <Helios rows={analysis.rows} uiState={ui} setUi={setUi}/>
    <Power rows={analysis.rows}/>
    <Labyrinth rows={analysis.rows} labWarnings={analysis.labWarnings} uiState={ui} setUi={setUi}/>
    <small className="muted">Percentages use each roster’s full size. Based on available data; not a battle outcome prediction.</small>
   </>:<div className="cmp-notice" role="status">At least two alliances with players are needed. Use Change alliances to choose more.</div>}
  </>}
  {picker&&<SourcePicker sources={catalogue} initial={picker.draft} lookup={lookup} onLookup={lookUp} onApply={apply} onCancel={()=>setPicker(null)}/>}
  {sharing&&analysis&&<ReportDialog sources={usable} helios={ui.helios} onClose={()=>setSharing(false)}/>}
 </div>;
}
function EmptyState({onChoose,recents,onRecent,names}){
 return <div className="cmp-empty">
  <h3>Compare alliances</h3>
  <p className="muted">Pick two to four alliances or saved teams to see furnace levels, Helios troops, city power and Labyrinth scores side by side.</p>
  <button type="button" className="gold" onClick={onChoose}>Choose alliances</button>
  {recents.length>0&&<div className="cmp-recents"><small>Recent comparisons</small>{recents.map(r=><button type="button" key={r.join('|')} onClick={()=>onRecent(r)}>{r.map(names).join(' vs ')}</button>)}</div>}
 </div>;
}
function Outcome({outcome,onRetry,busy}){
 const {done,failed,skipped}=outcome;
 return <div className={'cmp-notice'+(failed.length?' error':'')} role={failed.length?'alert':'status'}>
  {done.length>0&&<div>Updated {done.join(', ')}.</div>}
  {failed.map((f,i)=><div key={i}>Couldn’t refresh {f.name}: {f.why}. Your earlier information for it is still shown{f.since?' (data from '+utc(f.since)+')':''}.</div>)}
  {skipped.length>0&&<div className="muted">Not refreshed here: {skipped.map(x=>x.s.short+' '+x.why).join('; ')}.</div>}
  {failed.length>0&&<button type="button" onClick={onRetry} disabled={busy}>Try again</button>}
 </div>;
}
