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
  const client=createSharedWorkspace({initial,cache:workspaceCache(),request:workspaceRequest,onChange:setData,onStatus:s=>{setSync(s);if(s.ready&&!ready){ready=true;startLive();}}});controller.current=client;
  const bell=createRealtimeBell({fetchSession:realtimeSession,openChannel:openLazily,onRevision:revision=>client.noteRevision(revision),onState:state=>{setRealtime(state);client.setLive(state==='live');}});
  let disposed=false,ready=false;
  const startLive=()=>{if(!disposed&&ready&&navigator.onLine!==false&&document.visibilityState!=='hidden')bell.start();};
  void client.initialize();
  let hiddenTimer=null,hiddenAt=null;
  const foreground=()=>{
   clearTimeout(hiddenTimer);hiddenTimer=null;
   if(document.visibilityState==='hidden'){hiddenAt=Date.now();hiddenTimer=setTimeout(()=>bell.suspend(),hiddenGraceMs);return;}
   if(bell.state!=='live'||(hiddenAt!==null&&Date.now()-hiddenAt>=hiddenGraceMs))bell.suspend();
   hiddenAt=null;
   startLive();if(ready)client.wake();
  };
  const onlineAgain=()=>{setOnline(true);bell.suspend();startLive();if(ready)client.wake();};
  const offline=()=>{setOnline(false);bell.suspend();};
  const restore=e=>{if(e.persisted){bell.suspend();foreground();}};
  window.addEventListener('pageshow',restore);
  // Periodic checks are only a fallback: the interval itself backs off or stretches while Realtime is live.
  const timer=setInterval(()=>{if(document.visibilityState!=='hidden')client.sync({manual:false,periodic:true});},5000);
  window.addEventListener('focus',foreground);window.addEventListener('online',onlineAgain);window.addEventListener('offline',offline);document.addEventListener('visibilitychange',foreground);
  return()=>{disposed=true;window.removeEventListener('pageshow',restore);client.dispose();bell.stop();clearInterval(timer);clearTimeout(hiddenTimer);window.removeEventListener('focus',foreground);window.removeEventListener('online',onlineAgain);window.removeEventListener('offline',offline);document.removeEventListener('visibilitychange',foreground);};
 },[]);
 return {data,stageHistory:prepare=>controller.current.stageHistory(prepare),saveTransfer:prepare=>controller.current?.saveTransfer(prepare),setData:(value,feedback)=>controller.current?.update(value,feedback),sync:{...sync,realtime,online},receiveAttendance:result=>controller.current?.receiveAttendance(result),publish:()=>controller.current?.publish(),join:()=>controller.current?.join(),retry:async()=>{await controller.current?.sync();return controller.current?.getState();},syncAndWait:options=>controller.current?.syncAndWait(options),inspect:read=>controller.current?.inspect(read),flush:()=>controller.current?.flush(),recoverDraft:prepare=>controller.current?.recoverDraft(prepare),resolve:side=>controller.current?.resolve(side)};
}
