import {useMemo,useState} from 'react';
import {Dialog} from './parts.jsx';
import {buildReport,defaultTitle,DEFAULT_METRICS} from '../report.js';

export function ReportDialog({sources,helios,onClose}){
 const [detail,setDetail]=useState('quick'),[title,setTitle]=useState(defaultTitle(sources)),[metrics,setMetrics]=useState(DEFAULT_METRICS),[status,setStatus]=useState('');
 const [now]=useState(()=>Date.now());
 const text=useMemo(()=>buildReport({sources,helios,detail,title,metrics,now}),[sources,helios,detail,title,metrics,now]);
 const copy=async()=>{
  try{await navigator.clipboard.writeText(text);setStatus('Copied. Paste it into your chat.');}
  catch{
   const el=document.getElementById('cmp-report-text');el?.focus();el?.select();
   setStatus('Copying is blocked here. The report is selected, so use your device’s Copy command.');
  }
 };
 const set=k=>setMetrics(m=>({...m,[k]:!m[k]}));
 return <Dialog title="Share report" id="cmp-report-h" onClose={onClose}>
  <p className="muted">Check the preview, then copy it into your alliance chat or Discord.</p>
  <div className="seg" role="group" aria-label="Report detail" style={{margin:'10px 0'}}>
   <button type="button" aria-pressed={detail==='quick'} onClick={()=>setDetail('quick')}>Quick summary</button>
   <button type="button" aria-pressed={detail==='full'} onClick={()=>setDetail('full')}>Full comparison</button></div>
  <label style={{display:'block'}}><small>Report title</small><input type="text" value={title} onChange={e=>setTitle(e.target.value)} maxLength={120}/></label>
  <details><summary>Choose what to include</summary>
   <div className="row">{[['furnace','Furnace'],['helios','Helios'],['power','City power'],['lab','Labyrinth']].map(([k,l])=><label key={k} className="cmp-opt" style={{minHeight:44}} data-on={metrics[k]}><input type="checkbox" checked={metrics[k]} onChange={()=>set(k)}/>{l}</label>)}</div></details>
  <label style={{display:'block',marginTop:8}}><small>Preview (you can also select and copy this yourself)</small>
   <textarea id="cmp-report-text" readOnly value={text}/></label>
  <p role="status" aria-live="polite" style={{minHeight:24,marginTop:6,color:'var(--ok)'}}>{status}</p>
  <div className="cmp-foot"><button type="button" onClick={onClose}>Close</button><button type="button" className="gold" onClick={copy}>Copy report</button></div>
 </Dialog>;
}
