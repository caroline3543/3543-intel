// Test harness for live collaboration: the real shared-workspace hook, realtime channel and status
// indicator with a minimal player list. Built only with BUILD_REALTIME_PREVIEW=1; synthetic data.
import {createRoot} from 'react-dom/client';
import {useState} from 'react';
import {useSharedWorkspace} from './useSharedWorkspace.js';
import {syncIndicator,connectionLabel,relativeTime} from './components/workspaceState.js';
const empty={players:[],events:[],customRoles:[],settings:{stateId:'3573'}};
function App(){
 const {data,setData,sync,retry,resolve}=useSharedWorkspace(empty,{hiddenGraceMs:Number(new URLSearchParams(location.search).get('grace'))||undefined});
 const [filter,setFilter]=useState('');
 const indicator=syncIndicator(sync,false);
 const players=(data.players||[]).filter(p=>p.username.toLowerCase().includes(filter.toLowerCase()));
 const patch=(id,change)=>setData(d=>({...d,players:d.players.map(p=>p.id===id?{...p,...change}:p)}));
 window.__sync=sync;window.__resolve=resolve;window.__renders=(window.__renders||0)+1;
 return <main style={{maxWidth:640,margin:'auto',padding:12}}>
  <p style={{fontSize:12,color:'#afc1d3'}}>Interactive design concept · Synthetic data · No live data modified</p>
  <header style={{display:'flex',gap:10,alignItems:'center'}}>
   <h1 style={{fontSize:18,flex:1}}>Live collaboration</h1>
   <button type="button" data-testid="sync-indicator" data-sync-state={indicator?.kind} title={indicator?.title} style={{color:indicator?.color,background:'transparent',border:0}}>
    <span aria-hidden="true">●</span> {indicator?.label||'Connecting'}</button>
  </header>
  <p data-testid="sync-detail" data-realtime={sync.realtime} style={{fontSize:12}}>{sync.checkedAt?'Last synced '+relativeTime(sync.checkedAt)+' · ':''}{connectionLabel(sync)} · revision {sync.revision??0}</p>
  <input aria-label="Filter players" value={filter} onChange={e=>setFilter(e.target.value)} placeholder="Filter"/>
  <button type="button" onClick={()=>retry()}>Check shared changes</button>
  <div data-testid="list" style={{height:360,overflow:'auto',border:'1px solid #40546a',marginTop:8}}>
   {players.map(p=><div key={p.id} data-player={p.id} style={{display:'flex',gap:8,padding:6,alignItems:'center'}}>
    <strong style={{width:90}}>{p.username}</strong>
    <input aria-label={'Notes for '+p.username} value={p.notes||''} onChange={e=>patch(p.id,{notes:e.target.value})}/>
    <label><input type="checkbox" aria-label={'Voice chat for '+p.username} checked={Boolean(p.voice)} onChange={e=>patch(p.id,{voice:e.target.checked})}/> voice</label>
    <button type="button" aria-label={'Remove '+p.username} onClick={()=>setData(d=>({...d,players:d.players.filter(x=>x.id!==p.id)}))}>✕</button>
   </div>)}
  </div>
 </main>;
}
createRoot(document.getElementById('root')).render(<App/>);
