import {useEffect,useRef,useState} from 'react';
import {publicFailure,systemMessage} from '../shared/systemMessages.js';

export function usePlayerSpreadsheet(open,workspace,retryWorkspace) {
  const [result,setResult]=useState({});
  const [checking,setChecking]=useState(false);
  const [running,setRunning]=useState(false);
  const lock=useRef(false);
  const canReadFallback=Boolean(workspace.issue&&!workspace.local?.players?.length&&['offline','storage'].includes(workspace.issueKind));

  useEffect(()=>{
    if(!open&&!canReadFallback)return;
    const controller=new AbortController();
    setChecking(true);
    fetch('/api/player-spreadsheet'+(canReadFallback?'?fallback=1':''),{cache:'no-store',signal:controller.signal})
      .then(async response=>{
        const data=await response.json();
        if(!response.ok)throw Object.assign(Error('Sheet unavailable'),{status:response.status,code:data.code});
        setResult(data);
      })
      .catch(error=>{if(!controller.signal.aborted)setResult(previous=>({url:previous.url,message:publicFailure(error,'sheet')}));})
      .finally(()=>{if(!controller.signal.aborted)setChecking(false);});
    return()=>controller.abort();
  },[open,canReadFallback]);

  async function syncNow(){
    if(lock.current||!result.canSync||workspace.issue)return;
    lock.current=true;
    setRunning(true);
    try{
      const response=await fetch('/api/player-spreadsheet',{method:'POST',signal:AbortSignal.timeout(55000)});
      const data=await response.json();
      if(!response.ok)throw Object.assign(Error('Sheet sync failed'),{status:response.status,code:data.code});
      const message=data.conflicts?systemMessage('conflict').description:
        data.invalid?'Correct the marked spreadsheet edits and sync again.':
        data.preview?'Connection checked. This preview leaves the shared roster and workbook untouched.':'Spreadsheet sync checked.';
      setResult(previous=>({...previous,...data,message}));
      if(data.applied)await retryWorkspace();
    }catch(error){setResult(previous=>({...previous,message:publicFailure(error,'sheet')}));}
    finally{lock.current=false;setRunning(false);}
  }
  return {...result,canSync:result.canSync&&!workspace.issue,checking,running,syncNow,fallback:canReadFallback&&Array.isArray(result.players)};
}
