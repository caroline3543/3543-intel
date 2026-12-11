import {useEffect,useRef,useState} from 'react';
import {createSharedWorkspace,workspaceCache,workspaceRequest} from './sharedWorkspace.js';
import {createRealtimeBell} from './realtimeBell.js';
const HIDDEN_GRACE_MS=2*60*1000;
export async function realtimeSession(){
 const response=await fetch('/api/realtime-token',{method:'POST',credentials:'same-origin',signal:AbortSignal.timeout(15000)});
 const body=await response.json().catch(()=>({}));
 if(!response.ok)throw Object.assign(Error(body.error||'Live updates unavailable.'),{status:response.status,code:body.code});
 return body;
}
// The transport library is loaded only once a leader is signed in and the workspace is open.
function openLazily(args){
 let handle=null,closed=false;
 import('./realtimeTransport.js').then(m=>{if(!closed)handle=m.openRealtimeChannel(args);},()=>args.onStatus('CHANNEL_ERROR'));
 return {close(){closed=true;handle?.close();}};
}
export function useSharedWorkspace(initial,{hiddenGraceMs=HIDDEN_GRACE_MS}={}){
 const [data,setData]=useState(initial),[sync,setSync]=useState({mode:'connecting',status:'Opening shared workspace…',ready:false,conflicts:[]}),[realtime,setRealtime]=useState('idle'),[online,setOnline]=useState(()=>typeof navigator==='undefined'||navigator.onLine!==false);
 const controller=useRef(null);
 useEffect(()=>{
  const client=createSharedWorkspace({initial,cache:workspaceCache(),request:workspaceRequest,onChange:setData,onStatus:setSync});controller.current=client;
  const bell=createRealtimeBell({fetchSession:realtimeSession,openChannel:openLazily,onRevision:revision=>client.noteRevision(revision),onState:state=>{setRealtime(state);client.setLive(state==='live');}});
  client.initialize().then(()=>{if(document.visibilityState!=='hidden')bell.start();});
  let hiddenTimer=null;
  const foreground=()=>{
   clearTimeout(hiddenTimer);hiddenTimer=null;
   if(document.visibilityState==='hidden'){hiddenTimer=setTimeout(()=>bell.suspend(),hiddenGraceMs);return;}
   bell.start();client.wake();
  };
  const onlineAgain=()=>{setOnline(true);bell.start();client.wake();};
  const offline=()=>setOnline(false);
  // Periodic checks are only a fallback: the interval itself backs off or stretches while Realtime is live.
  const timer=setInterval(()=>{if(document.visibilityState!=='hidden')client.sync({manual:false,periodic:true});},5000);
  window.addEventListener('focus',foreground);window.addEventListener('online',onlineAgain);window.addEventListener('offline',offline);document.addEventListener('visibilitychange',foreground);
  return()=>{client.dispose();bell.stop();clearInterval(timer);clearTimeout(hiddenTimer);window.removeEventListener('focus',foreground);window.removeEventListener('online',onlineAgain);window.removeEventListener('offline',offline);document.removeEventListener('visibilitychange',foreground);};
 },[]);
 return {data,saveTransfer:prepare=>controller.current?.saveTransfer(prepare),setData:value=>controller.current?.update(value),sync:{...sync,realtime,online},receiveAttendance:result=>controller.current?.receiveAttendance(result),publish:()=>controller.current?.publish(),join:()=>controller.current?.join(),retry:async()=>{await controller.current?.sync();return controller.current?.getState();},syncAndWait:options=>controller.current?.syncAndWait(options),inspect:read=>controller.current?.inspect(read),flush:()=>controller.current?.flush(),recoverDraft:prepare=>controller.current?.recoverDraft(prepare),resolve:side=>controller.current?.resolve(side)};
}
