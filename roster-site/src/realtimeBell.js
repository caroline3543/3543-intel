// Keeps exactly one receive-only Realtime subscription alive and turns each announcement into a
// revision number. It never carries workspace data: the sync engine fetches changes itself.
export const BELL={IDLE:'idle',CONNECTING:'connecting',LIVE:'live',DEGRADED:'degraded',UNAVAILABLE:'unavailable'};
const REFRESH_BEFORE_MS=3*60*1000;
const RETRY_MS=[2000,4000,8000,16000,32000,60000];
const UNCONFIGURED_RETRY_MS=10*60*1000;
const STALL_MS=25000;
export const bellStats={opened:0,closed:0,get active(){return this.opened-this.closed;}};
export function createRealtimeBell({fetchSession,openChannel,onRevision,onState=()=>{},now=Date.now,schedule=setTimeout,cancel=clearTimeout}){
 let state=BELL.IDLE,session=null,handle=null,starting=false,stopped=true,failures=0,retryTimer=null,stallTimer=null;
 function set(next){if(state!==next){state=next;onState(next);}}
 function clearTimers(){cancel(retryTimer);cancel(stallTimer);retryTimer=stallTimer=null;}
 function close(){if(handle){const h=handle;handle=null;try{h.close();}catch{/* already closed */}bellStats.closed++;}}
 async function token(){
  // The transport asks for a token on connect and on its own heartbeat, so refresh before expiry.
  if(!session||session.expiresAt-now()<REFRESH_BEFORE_MS)session=await fetchSession();
  return session.token;
 }
 function retry(wait){
  cancel(retryTimer);if(stopped)return;
  retryTimer=schedule(()=>{retryTimer=null;void open();},wait);
 }
 // realtime-js rejoins on its own; if it has not recovered, rebuild with a fresh token.
 function armStall(){
  if(stopped||stallTimer)return;
  stallTimer=schedule(()=>{stallTimer=null;if(!stopped&&state!==BELL.LIVE){close();failures++;void open();}},STALL_MS);
 }
 function degrade(){
  if(stopped)return;
  if(state==='live'||state==='connecting')set(BELL.DEGRADED);
  armStall();
 }
 async function open(){
  if(stopped||starting||handle)return;
  starting=true;
  try{
   session=await fetchSession();
   if(stopped)return;
   bellStats.opened++;
   handle=openChannel({url:session.url,anonKey:session.anonKey,topic:session.topic,getToken:token,
    onRevision:revision=>{if(Number.isSafeInteger(revision)&&revision>=0)onRevision(revision);},
    onStatus:status=>{
     if(stopped)return;
     if(status==='SUBSCRIBED'){cancel(stallTimer);stallTimer=null;failures=0;set(BELL.LIVE);}
     else if(['CHANNEL_ERROR','TIMED_OUT','CLOSED'].includes(status))degrade();
    }});
   set(BELL.CONNECTING);
   armStall();
  }catch(error){
   if(stopped)return;
   const unavailable=error?.status===401||error?.status===403||error?.code==='realtime_unconfigured';
   if(unavailable){set(BELL.UNAVAILABLE);retry(UNCONFIGURED_RETRY_MS);}
   else{set(BELL.DEGRADED);retry(RETRY_MS[Math.min(failures++,RETRY_MS.length-1)]);}
  }finally{starting=false;}
 }
 return {
  start(){if(!stopped)return;stopped=false;failures=0;void open();},
  // Hidden apps keep no socket: nobody is looking and every held connection counts toward quota.
  suspend(){if(stopped)return;stopped=true;clearTimers();close();set(BELL.IDLE);},
  stop(){stopped=true;clearTimers();close();set(BELL.IDLE);},
  get state(){return state;},
 };
}
