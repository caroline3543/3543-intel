import {useEffect,useRef,useState} from 'react';
import {PRIORITY_ALLIANCES} from '../../src/services/state3573Alliances.js';
import {failureKind,systemMessage} from '../shared/systemMessages.js';
import {membershipAction} from './components/workspaceState.js';
import {refreshHistory,saveRefreshHistory,readRefreshReceipt,samePlayerUpdates,readRefreshTimes,recordRefreshTimes,
  describeOutcome,describeFailure,historyEntry,MAX_HISTORY} from './playerRefreshReceipt.js';

const LOCK_NAME='3573-player-refresh';

// Run `task` only if no other tab of this browser is refreshing. Browsers without
// Web Locks fall back to the per-tab guard plus the server's own guard.
async function exclusively(task){
  const locks=globalThis.navigator?.locks;
  if(!locks?.request)return task();
  return locks.request(LOCK_NAME,{ifAvailable:true},lock=>lock?task():{contended:true});
}

export function usePriorityPlayerRefresh({sync,retry,blocked,retainSnapshots,mergeLocal}){
  const [rosterRefreshing,setRosterRefreshing]=useState(false);
  const inFlight=useRef(null);
  useEffect(()=>()=>inFlight.current?.abort(),[]);
  const [refreshResult,setRefreshResult]=useState(null);
  const failedAlliances=useRef([]);
  const [refreshNotice,setRefreshNotice]=useState('');
  const [refreshProgress,setRefreshProgress]=useState({});
  const [refreshLog,setRefreshLog]=useState(()=>refreshHistory());
  const [refreshTimes,setRefreshTimes]=useState(()=>readRefreshTimes());
  const [localStatus,setLocalStatus]=useState(null);
  function recordRefresh(entry){
    setRefreshLog(previous=>{
      const next=[entry,...previous].slice(0,MAX_HISTORY);
      saveRefreshHistory(next);
      return next;
    });
  }
  useEffect(()=>{
    if(!['limit','storage','provider','busy'].includes(refreshResult))return;
    const timeout=setTimeout(()=>{setRefreshResult(null);setRefreshNotice('');},refreshResult==='busy'?10000:refreshResult==='provider'?60000:300000);
    return ()=>clearTimeout(timeout);
  },[refreshResult]);

  async function refreshPriorityRosters(){
    if(inFlight.current||refreshAction.disabled)return;
    // Refreshing game observations must never discard an unsaved event plan.
    const controller=new AbortController();
    inFlight.current=controller;
    setRosterRefreshing(true);
    setRefreshNotice('');
    setRefreshResult(null);
    const tags=failedAlliances.current.length?failedAlliances.current:[...PRIORITY_ALLIANCES];
    setRefreshProgress(Object.fromEntries(tags.map(tag=>[tag,'Checking'])));
    const at=()=>new Date().toISOString();
    const startedAt=at();
    try{
      const outcome=await exclusively(async()=>{
        const response=await fetch('/api/priority-roster-refresh',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({tags,progress:true}),signal:AbortSignal.any([controller.signal,AbortSignal.timeout(125000)])});
        return readRefreshReceipt(response,(tag,verified)=>{
          if(tags.includes(tag))setRefreshProgress(current=>({...current,[tag]:verified?'Received':'Unavailable'}));
        });
      });
      if(outcome?.contended){
        setRefreshResult('busy');
        setRefreshNotice(systemMessage('busy').description+' It is running in another tab.');
        setRefreshProgress({});
        return;
      }
      const result=outcome;
      const succeeded=tags.filter(tag=>result.succeeded?.includes(tag)||Object.hasOwn(result.snapshots||{},tag));
      if(!succeeded.length)throw Object.assign(Error('Missing refresh receipt'),{category:'unverified'});
      const unavailable=tags.filter(tag=>!succeeded.includes(tag));
      setRefreshProgress(Object.fromEntries(tags.map(tag=>[tag,succeeded.includes(tag)?'Received':'Unavailable'])));
      const failureCategory=result.retrieval?.results?.find(item=>item.category)?.category;
      let local='shared',extra='';
      if(result.persistence==='pending'){
        // Retrieval succeeded; the shared workspace did not take it. Keep the data
        // in this device's own workspace (merged, never replacing organiser
        // edits) so it survives a reload. Only if that is impossible fall back to
        // a temporary read-only view.
        const snapshots=new Map(Object.entries(result.snapshots||{}));
        let merged=null;
        try{merged=await mergeLocal?.(snapshots);}catch{merged=null;}
        if(merged?.merged)local=merged.deviceSaved?'device':'not_saved';
        else local=retainSnapshots(snapshots)?'temporary':'not_saved';
      }else{
        const after=await retry();
        const unchanged=after?.revision>sync.revision&&sync.base&&after.base&&
          samePlayerUpdates(sync.base.players,after.base.players,succeeded);
        extra=(unchanged?' No changes to player names, alliances, ranks, furnace levels or city power.':'')+
          (result.missing===0?'':Number.isInteger(result.queued)?' '+result.queued+' missing players newly queued for verification.':'');
      }
      const remote=result.retrieval?.remote??(local==='shared'?'saved':'unavailable');
      setLocalStatus(local);
      // Publish the retry state only once persistence has finished; the Retry
      // button must not appear while this refresh still holds the in-flight guard.
      failedAlliances.current=unavailable;
      setRefreshResult(unavailable.length?'partial':null);
      const described=describeOutcome({requested:tags,succeeded,unavailable,local,remote,found:result.found,failureCategory});
      const detail=described.summary+extra;
      setRefreshNotice(detail);
      setRefreshTimes(recordRefreshTimes({at:startedAt,succeeded}));
      recordRefresh(historyEntry({at:at(),summary:detail,succeeded,unavailable,retrieval:result.retrieval,category:failureCategory,local,remote}));
    }catch(error){
      if(controller.signal.aborted)return;
      const kind=failureKind(error,'provider');
      setRefreshResult(kind);
      if(kind==='expired')window.dispatchEvent(new Event('roster:locked'));
      setRefreshProgress(current=>Object.fromEntries(Object.entries(current).map(([tag,state])=>[tag,state==='Checking'?'Unconfirmed':state])));
      const summary=(kind==='limit'
        ?systemMessage('limit').description+' Your existing roster is unchanged.'
        :error.category?describeFailure({category:error.category,kind}):systemMessage(kind).description+' Your existing roster is unchanged.');
      setRefreshNotice(summary);
      setRefreshTimes(recordRefreshTimes({at:startedAt,succeeded:[]}));
      recordRefresh(historyEntry({at:at(),summary,retrieval:error.retrieval,category:error.category??kind,correlationId:error.correlationId}));
    }
    finally{inFlight.current=null;if(!controller.signal.aborted)setRosterRefreshing(false);}
  }
  const refreshAction=membershipAction({membership:{},refreshing:rosterRefreshing,blocked,result:refreshResult});
  return {rosterRefreshing,refreshAction,refreshNotice,refreshProgress,refreshResult,refreshLog,refreshTimes,localStatus,refreshPriorityRosters};
}
