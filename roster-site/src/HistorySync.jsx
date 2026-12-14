import {createContext,useContext,useEffect,useRef,useState} from 'react';
import {statusText,successHaptic,unshared} from './saveFeedback.js';

export const HistorySync=createContext(null);

// Use the same status source for the shell and its full-screen attendance dialog.
// Dirty alone isn't proof of either local durability or a server acknowledgement.
export function useHistorySync(sync,retry){
 const local=sync.local?.foundry?.pastEvents;
 const base=sync.base?.foundry?.pastEvents;
 const pending=Object.values(local||{}).filter(e=>e.version!==base?.[e.id]?.version);
 const [receipt,setReceipt]=useState(null);
 const watch=useRef(new Map());
 const [late,setLate]=useState(false);
 const [retrying,setRetrying]=useState(false);
 const conflict=!!sync.conflicts?.length;
 const waiting=sync.joined&&pending.length>0;
 const syncing=waiting&&(sync.syncing||retrying)&&sync.online!==false&&!conflict;
 useEffect(()=>{
  setLate(false);
  if(!syncing)return;
  const timer=setTimeout(()=>setLate(true),5000);
  return ()=>clearTimeout(timer);
 },[!!syncing]);
 useEffect(()=>{
  if(!sync.joined||conflict){watch.current.clear();setReceipt(null);return;}
  const confirmed=[];
  for(const [id,version] of watch.current){
   if(local?.[id]?.version!==version)watch.current.delete(id);
   else if(base?.[id]?.version===version){
    confirmed.push(id);watch.current.delete(id);
   }
  }
  if(sync.savedOnDevice)for(const e of pending)watch.current.set(e.id,e.version);
  if(confirmed.length){setReceipt(confirmed);successHaptic();}
 },[local,base,sync.joined,conflict,sync.savedOnDevice]);
 useEffect(()=>{
  if(!receipt)return;
  const timer=setTimeout(()=>setReceipt(null),1800);
  return ()=>clearTimeout(timer);
 },[receipt]);
 if(conflict)return null;
 if(!waiting)return receipt&&!sync.dirty?{phase:'synced',label:'Saved and synced',ids:receipt}:null;
 if(!sync.savedOnDevice&&!pending.every(e=>watch.current.get(e.id)===e.version))return null;
 const phase=syncing?'syncing':sync.issue||sync.online===false?'offline':'local';
 return {phase,label:statusText(phase,'attendance',late),ids:pending.map(e=>e.id),
  retry:async()=>{if(retrying)return;setRetrying(true);try{await retry();}finally{setRetrying(false);}}};
}

export function AttendanceStatus({id}){
 const status=useContext(HistorySync);
 if(!status?.ids.includes(id))return null;
 return <div className="sf-state" data-phase={status.phase} role="status" aria-atomic="true">
   {status.label}
   {status.phase==='offline'&&<><small>{unshared}</small><button type="button" onClick={status.retry}>Retry sync</button></>}
 </div>;
}
