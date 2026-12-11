import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import './intelligence.css';
import {IntelContext} from './ctx.js';
import {useIntelligence} from './useIntelligence.js';
import {Tabs,Notice,Progress,Modal,FileDownload} from './parts.jsx';
import {AlliancesView} from './AlliancesView.jsx';
import {PlayersView} from './PlayersView.jsx';
import {SnapshotsView,CaptureDialog} from './SnapshotsView.jsx';
import {SnapshotDetail} from './SnapshotDetail.jsx';
import {ChangesView} from './ChangesView.jsx';
import {GearScreen} from './GearScreen.jsx';
import {refreshAlliances,locatePlayers} from '../retrieval.js';
import {exportJson,validateImport} from '../portable.js';
import {trackedStates} from '../directory.js';

const PREF_KEY='caroline3573_intel_prefs';
const DEFAULT_PREFS={alliances:{states:[],sort:'power',dir:'desc',group:false},players:{sort:'lab',dir:'desc',view:'cards'},snapshotRoster:{sort:'lab',dir:'desc',view:'cards'},tab:'alliances'};
const readPrefs=()=>{try{const v=JSON.parse(localStorage.getItem(PREF_KEY)||'null');return {...DEFAULT_PREFS,...v,alliances:{...DEFAULT_PREFS.alliances,...v?.alliances},players:{...DEFAULT_PREFS.players,...v?.players},snapshotRoster:{...DEFAULT_PREFS.snapshotRoster,...v?.snapshotRoster}};}catch{return DEFAULT_PREFS;}};

export function IntelligenceWorkspace({request,actor='Organiser'}){
 const {api,store,status,ready,loadError,volatile}=useIntelligence();
 const [prefs,setPrefs]=useState(readPrefs);
 const [tab,setTab]=useState(()=>prefs.tab||'alliances'),[detail,setDetail]=useState(null),[capture,setCapture]=useState(undefined),[presetAlliance,setPresetAlliance]=useState(null),[presetMetric,setPresetMetric]=useState(null),[busy,setBusy]=useState(null),[message,setMessage]=useState(''),[menu,setMenu]=useState(false),[importing,setImporting]=useState(false),[gear,setGear]=useState(null);
 const scrollAt=useRef(0),gearTrigger=useRef(null);
 const abort=useRef(null);
 const setPref=useCallback((group,patch)=>setPrefs(p=>{const next={...p,[group]:{...p[group],...patch}};try{localStorage.setItem(PREF_KEY,JSON.stringify(next));}catch{/* preference simply is not remembered */}return next;}),[]);
 useEffect(()=>{try{localStorage.setItem(PREF_KEY,JSON.stringify({...prefs,tab}));}catch{/* ignore */}},[tab]);
 const notify=useCallback(text=>setMessage(text),[]);
 const refresh=useCallback(async keys=>{
  if(busy)return;
  const ctl=new AbortController();abort.current=ctl;
  setBusy({label:'Refreshing',done:0,total:keys.length});setMessage('');
  try{
   const r=await refreshAlliances(api,keys,{request,signal:ctl.signal,paceMs:250,onProgress:p=>setBusy({label:'Refreshing',...p})});
   const bits=[r.ok.length+' of '+keys.length+' alliances refreshed'];
   if(r.failed.length)bits.push(r.failed.length+' failed. Earlier data was kept ('+r.failed[0].message+')');
   if(r.boardsFailed.length)bits.push('Labyrinth ranking unavailable for '+r.boardsFailed.map(b=>'S'+b.state).join(', '));
   if(r.aborted)bits.push(ctl.signal.aborted?'stopped':'stopped early (provider limit)');
   setMessage(bits.join('. ')+'.');
  }catch(e){setMessage('Refresh failed: '+e.message);}finally{setBusy(null);abort.current=null;}
 },[api,request,busy]);
 const locate=useCallback(async(fids,opts={})=>{
  if(busy)return;
  const ctl=new AbortController();abort.current=ctl;
  setBusy({label:'Finding players',done:0,total:Math.min(25,fids.length)});setMessage('');
  try{
   const r=await locatePlayers(api,fids,{request,max:25,signal:ctl.signal,paceMs:700,onProgress:p=>setBusy({label:'Finding players',...p})});
   setMessage(r.located.length+' of '+r.attempted+' players located'+(r.failed.length?'; '+r.failed.length+' could not be found (their last known data is kept)':'')+(r.remaining?'; '+r.remaining+' remaining':'')+'.');
  }catch(e){setMessage('Lookup failed: '+e.message);}finally{setBusy(null);abort.current=null;}
 },[api,request,busy]);
 const openGear=useCallback(fid=>{scrollAt.current=window.scrollY;gearTrigger.current=document.activeElement;setGear({fid});requestAnimationFrame(()=>window.scrollTo(0,0));},[]);
 const closeGear=useCallback(()=>{setGear(null);requestAnimationFrame(()=>{window.scrollTo(0,scrollAt.current);const t=gearTrigger.current;if(t&&t.isConnected)t.focus({preventScroll:true});});},[]);
 const ctx=useMemo(()=>({api,store,status,request,refresh,locate,busy,notify,actor,prefs,setPref,openGear}),[api,store,status,request,refresh,locate,busy,notify,actor,prefs,setPref,openGear]);
 if(loadError&&!ready)return <div className="intel"><Notice kind="error">Saved intelligence could not be opened: {loadError}. Nothing has been changed. Close other tabs of this site and reload.</Notice></div>;
 if(!ready)return <div className="intel"><p role="status" className="muted">Opening intelligence…</p></div>;
 const states=trackedStates(store),alliances=Object.values(store.alliances).filter(a=>!a.archivedAt).length;
 const go=t=>{setTab(t);setDetail(null);};
 const exportAll=()=>{FileDownload('caroline3573-intelligence-'+new Date().toISOString().slice(0,10)+'.json',JSON.stringify(exportJson(store)),'application/json');setMenu(false);};
 return <IntelContext.Provider value={ctx}>
  <div className="intel" data-testid="intelligence">
   <div className="row head">
    <div className="grow"><h1 style={{fontSize:24,fontWeight:600}}>Intelligence</h1><small>{alliances} tracked alliance{alliances===1?'':'s'} · {states.length} state{states.length===1?'':'s'}</small></div>
    <button type="button" onClick={()=>{setPresetAlliance(null);setCapture(null);}}>Capture</button>
    <button type="button" aria-haspopup="menu" aria-expanded={menu} aria-label="Intelligence options" onClick={()=>setMenu(!menu)}>⋯</button>
   </div>
   {menu&&<div className="intel-card" role="menu"><div className="row"><button role="menuitem" type="button" onClick={exportAll}>Export all (JSON)</button><button role="menuitem" type="button" onClick={()=>{setMenu(false);setImporting(true);}}>Import file…</button></div>
    <small className="muted">Files contain intelligence data only: no passwords, tokens or provider keys.</small></div>}
   {(volatile||status.error)&&<Notice kind="error" style={{marginTop:8}}>{volatile?'Saving on this device is unavailable. Changes will be lost when this page closes; use Export to keep them.':'Changes are not being saved on this device ('+status.error+'). They remain on screen; retry or export.'}</Notice>}
   {status.tampered.length>0&&<Notice kind="error" style={{marginTop:8}}>{status.tampered.length} saved snapshot(s) failed their integrity check and should not be trusted.</Notice>}
   {store.conflicts.length>0&&<Notice kind="warn" style={{marginTop:8}}>{store.conflicts.length} conflicting snapshot copy(ies) from another device were kept separate. Your local copies were not changed.</Notice>}
   <div hidden={!!gear}>
   <Tabs label="Intelligence sections" items={[['alliances','Alliances'],['players','Players'],['snapshots','Snapshots'],['changes','Changes']]} value={tab} onChange={go}/>
   {busy&&<div className="intel-card" role="status" aria-live="polite" style={{marginBottom:10}}><div className="row"><span className="grow">{busy.label}… {busy.done}/{busy.total}</span><button type="button" onClick={()=>abort.current?.abort()}>Stop</button></div><Progress done={busy.done} total={busy.total}/></div>}
   {message&&!busy&&<Notice style={{marginBottom:10}}><span>{message}</span> <button type="button" className="quiet" onClick={()=>setMessage('')}>Dismiss</button></Notice>}
   {tab==='alliances'&&<AlliancesView onPlayers={(k,metric=null)=>{setPresetAlliance(k);setPresetMetric(metric);go('players');}} onCapture={k=>{setPresetAlliance(k);setCapture(k);}}/>}
   {tab==='players'&&<PlayersView key={(presetAlliance||'all')+':'+(presetMetric||'')} preset={presetAlliance} metric={presetMetric}/>}
   {tab==='snapshots'&&(detail?<SnapshotDetail key={detail.id||detail.collectionId} id={detail.id} collectionId={detail.collectionId} onBack={()=>setDetail(null)}/>
    :<SnapshotsView onOpen={id=>setDetail({id})} onOpenCollection={collectionId=>setDetail({collectionId})} onCapture={()=>{setPresetAlliance(null);setCapture(null);}}/>)}
   {tab==='changes'&&<ChangesView/>}
   </div>
   {gear&&<GearScreen key={gear.fid} fid={gear.fid} onBack={closeGear}/>}
   {capture!==undefined&&<CaptureDialog presetKey={capture||presetAlliance} onClose={()=>setCapture(undefined)} onCaptured={id=>{setCapture(undefined);setTab('snapshots');setDetail({id});}}/>}
   {importing&&<ImportDialog onClose={()=>setImporting(false)}/>}
  </div>
 </IntelContext.Provider>;
}
function ImportDialog({onClose}){
 const {api,notify}=useIntelCtx();
 const [result,setResult]=useState(null),[file,setFile]=useState(null);
 const pick=async e=>{
  const f=e.target.files?.[0];if(!f)return;
  try{const json=JSON.parse(await f.text());const check=validateImport(json);setFile(check.ok?json:null);setResult(check.ok?{ok:true,counts:json.counts,exportedAt:json.exportedAt}:{ok:false,errors:check.errors});}
  catch{setFile(null);setResult({ok:false,errors:['This file could not be read as an intelligence export.']});}
 };
 const apply=async()=>{try{const report=await api.absorb(file.data);notify('Imported: '+report.observationsAdded+' observations and '+report.snapshotsAdded+' snapshots added'+(report.conflicts.length?'; '+report.conflicts.length+' conflicts kept separate':'')+'. Nothing was overwritten or deleted.');onClose();}catch(e){setResult({ok:false,errors:[e.message]});}};
 return <Modal title="Import intelligence" onClose={onClose} labelledBy="intel-import">
  <p className="muted">Imports merge with what you have. Existing observations, snapshots and notes are never overwritten or deleted.</p>
  <input type="file" accept="application/json,.json" aria-label="Intelligence export file" onChange={pick}/>
  {result?.ok&&<Notice style={{marginTop:10}}>Valid file · {result.counts?.snapshots??0} snapshots · {result.counts?.players??0} players · {result.counts?.observations??0} observations</Notice>}
  {result&&!result.ok&&<Notice kind="error" style={{marginTop:10}}>{result.errors.map((e,i)=><div key={i}>{e}</div>)}</Notice>}
  <div className="row section"><button type="button" onClick={onClose}>Cancel</button><button type="button" className="primary grow" disabled={!file} onClick={apply}>Merge into intelligence</button></div>
 </Modal>;
}
import {useIntel as useIntelCtx} from './ctx.js';
