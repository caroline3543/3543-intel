import {startSave} from '../saveFeedback.js';
import {useEffect,useMemo,useState} from 'react';

const empty = [];
function readQueue(key) {
  try {return key ? JSON.parse(sessionStorage.getItem(key)) ?? empty : empty;} catch {return empty;}
}

export function useCastleReadiness({board,revision,canEdit,draftScope}) {
  const key = draftScope ? 'caroline3573-castle-pending:'+draftScope : null;
  const [outbox,setOutbox] = useState(()=>({key,queue:readQueue(key)}));
  const queue = outbox.key===key ? outbox.queue : empty;
  function setQueue(update) {
    setOutbox(previous=>previous.key===key ? {...previous,queue:update(previous.queue)} : previous);
  }
  const [receipt,setReceipt] = useState(null);
  const [failure,setFailure] = useState(null);
  const [storageFailed,setStorageFailed] = useState(false);
  const [notice,setNotice] = useState(null);
  const [online,setOnline] = useState(()=>navigator.onLine);
  const current = receipt?.revision > revision ? receipt.board : board;
  const job = queue[0];
  const pendingRally = queue.findLast(({operation})=>operation.type==='rally'&&operation.battle===current.active)?.operation;
  const optimistic = useMemo(()=>Object.fromEntries(queue.flatMap(({operation})=>operation.battle===current.active
    ? (operation.changes ?? []).map(change=>[change.player,{...change,operation:operation.operation}]) : [])),[queue,current.active]);

  useEffect(()=>{
    if (outbox.key===key) return;
    setOutbox({key,queue:readQueue(key)});
    setReceipt(null);
    setFailure(null);
    setNotice(null);
  },[key,outbox.key]);

  useEffect(()=>{
    if (!key || outbox.key!==key) return;
    try {
      if (queue.length) sessionStorage.setItem(key,JSON.stringify(queue));
      else sessionStorage.removeItem(key);
      setStorageFailed(false);
    } catch {setStorageFailed(true);}
  },[key,outbox]);

  useEffect(()=>{
    const reconnect = ()=>{setOnline(true);setFailure(null);};
    const disconnect = ()=>setOnline(false);
    window.addEventListener('online',reconnect);
    window.addEventListener('offline',disconnect);
    return ()=>{
      window.removeEventListener('online',reconnect);
      window.removeEventListener('offline',disconnect);
    };
  },[]);

  useEffect(()=>{
    if (!job || !draftScope || !canEdit || !online || failure) return;
    const controller = new AbortController();
    const ui=startSave(job.operation.type==='rally'?'rally teams':'readiness');
    let local=false,settled=false;
    try{local=JSON.parse(sessionStorage.getItem(key)||'[]').some(item=>item.operation.operation===job.operation.operation);}catch{}
    if(local){ui.change('local');ui.change('syncing');}
    function failed(){
      settled=true;
      ui.change(local?'offline':'failed',()=>setFailure(null));
      setFailure('retry');
    }
    async function save() {
      try {
        const res = await fetch('/api/castle-availability',{
          method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json',...(draftScope ? {'X-Caroline-Draft-Scope':draftScope} : {})},
          body:JSON.stringify(job.operation),signal:controller.signal,
        });
        if (controller.signal.aborted) return;
        if (res.status === 401) {
          window.dispatchEvent(new Event('roster:locked'));
          return;
        }
        const result = await res.json();
        if (controller.signal.aborted) return;
        if (result.code === 'draft_session_changed') {
          window.dispatchEvent(new Event('roster:locked'));
          return;
        }
        if (res.status >= 500 || res.status === 429 || res.status === 402) {
          failed();
          return;
        }
        if (res.ok && (!Number.isSafeInteger(result.revision) || !result.board)) throw Error('Missing save confirmation');
        if (Number.isSafeInteger(result.revision) && result.board)
          setReceipt(old=>!old || result.revision>old.revision ? result : old);
        settled=true;
        if(res.ok)ui.change('synced');else ui.close();
        if (!res.ok) setNotice(result.error || 'Readiness change was rejected. Check the latest list.');
        setQueue(values=>values.filter(item=>item!==job));
      } catch {
        if (!controller.signal.aborted || timedOut) failed();
      } finally {clearTimeout(timeout);}
    }
    let timedOut = false;
    const timeout = setTimeout(()=>{
      timedOut=true;
      controller.abort();
    },22000);
    void save();
    return ()=>{if(!settled)ui.close();clearTimeout(timeout);controller.abort();};
  },[job,canEdit,online,failure,draftScope]);

  useEffect(()=>{
    if (!failure || !online) return;
    const retry = setTimeout(()=>setFailure(null),15000);
    return ()=>clearTimeout(retry);
  },[failure,online]);

  function enqueue(operation) {
    if (!key) return;
    setNotice(null);
    setQueue(values=>[...values,{operation}]);
  }

  const waiting = !online || Boolean(failure) || !canEdit;
  const local = key && !storageFailed;
  const status = queue.length
    ? waiting ? (local ? 'Saved locally · Waiting to sync' : 'Save failed · Changes are open in this tab') : 'Saving…'
    : receipt ? 'Synced' : '';
  return {current,optimistic,pendingRally,enqueue,pending:queue.length>0,starting:queue.some(item=>item.operation.type==='start'),
    status,notice,waiting,retry:()=>setFailure(null)};
}
