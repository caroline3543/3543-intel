import {useEffect,useState} from 'react';

// Advisory live presence for one planner kind. Returns who else is connected, and whether the live service
// is reachable at all. When it is not, callers must say so rather than imply anyone is (or is not) there.
export function usePresence(kind,enabled=true){
 const [people,setPeople]=useState([]),[unavailable,setUnavailable]=useState(false);
 useEffect(()=>{
  if(!enabled||!kind)return undefined;
  let active=true,busy=false,lastEdit=0,section='overview',retryAt=0,failures=0;
  function edited(event){if(event.detail?.kind===kind){lastEdit=Date.now();section=event.detail.section||'overview';}}
  window.addEventListener('3573:planner-edit',edited);
  async function refresh(){
   if(!active||busy||document.visibilityState!=='visible'||Date.now()<retryAt)return;
   busy=true;
   try{
    const response=await fetch('/api/presence',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind,mode:Date.now()-lastEdit<90000?'editing':'viewing',section:Date.now()-lastEdit<90000?section:'overview'}),signal:AbortSignal.timeout(6000)});
    if(!response.ok)throw Error('Unavailable');
    failures=0;retryAt=0;
    const result=await response.json();
    if(active){setPeople(Array.isArray(result.people)?result.people:[]);setUnavailable(false);}
   }catch{failures++;retryAt=Date.now()+Math.min(3600000,60000*2**Math.min(failures,6));if(active){setPeople([]);setUnavailable(true);}}finally{busy=false;}
  }
  refresh();const timer=setInterval(refresh,45000);
  document.addEventListener('visibilitychange',refresh);
  return()=>{active=false;clearInterval(timer);document.removeEventListener('visibilitychange',refresh);window.removeEventListener('3573:planner-edit',edited);};
 },[kind,enabled]);
 return {people,unavailable};
}
