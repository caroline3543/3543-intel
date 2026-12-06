import {useEffect,useRef,useState} from 'react';
import {PRIORITY_ALLIANCES} from '../../src/services/state3573Alliances.js';
import {failureKind,systemMessage} from '../shared/systemMessages.js';
import {membershipAction} from './components/workspaceState.js';
import {refreshHistory,saveRefreshHistory,readRefreshReceipt,samePlayerUpdates} from './playerRefreshReceipt.js';

export function usePriorityPlayerRefresh({sync,retry,blocked,retainSnapshots}){
  const [rosterRefreshing,setRosterRefreshing]=useState(false);
  const inFlight=useRef(null);
  useEffect(()=>()=>inFlight.current?.abort(),[]);
  const [refreshResult,setRefreshResult]=useState(null);
  const failedAlliances=useRef([]);
  const [refreshNotice,setRefreshNotice]=useState('');
  const [refreshProgress,setRefreshProgress]=useState({});
  const [refreshLog,setRefreshLog]=useState(refreshHistory);
  function recordRefresh(entry){
    setRefreshLog(previous=>{
      const next=[entry,...previous].slice(0,12);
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
    try{
      const response=await fetch('/api/priority-roster-refresh',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({tags,progress:true}),signal:AbortSignal.any([controller.signal,AbortSignal.timeout(125000)])});
      const result=await readRefreshReceipt(response,(tag,verified)=>{
        if(tags.includes(tag))setRefreshProgress(current=>({...current,[tag]:verified?'Received':'Unavailable'}));
      });
      const succeeded=tags.filter(tag=>result.succeeded?.includes(tag)||Object.hasOwn(result.snapshots||{},tag));
      if(!succeeded.length)throw Error('Missing refresh receipt');
      const unavailable=tags.filter(tag=>!succeeded.includes(tag));
      setRefreshProgress(Object.fromEntries(tags.map(tag=>[tag,succeeded.includes(tag)?'Received':'Unavailable'])));
      failedAlliances.current=unavailable;
      setRefreshResult(unavailable.length?'partial':null);
      if(result.persistence==='pending'){
        const retained=retainSnapshots(new Map(Object.entries(result.snapshots||{})));
        const summary=retained?'Fresh game data is available in a temporary read-only view. Shared verification is pending.':'Fresh game data is visible, but could not be retained on this device.';
        const detail=succeeded.length+' of '+tags.length+' alliance lists received. '+summary;
        setRefreshNotice(detail);
        recordRefresh({at:at(),summary:detail,succeeded,unavailable});
        return;
      }
      const after=await retry();
      const unchanged=after?.revision>sync.revision&&sync.base&&after.base&&
        samePlayerUpdates(sync.base.players,after.base.players,succeeded);
      const detail=succeeded.length+' of '+tags.length+' alliance lists refreshed · '+result.found+' players found.'+
        (unchanged?' No changes to player names, alliances, ranks, furnace levels or city power.':'')+
        (result.missing===0?'':Number.isInteger(result.queued)?' '+result.queued+' missing players newly queued for verification.':'')+
        (unavailable.length?' Retry '+unavailable.join(', ')+' to check the remaining alliances.':'');
      setRefreshNotice(detail);
      recordRefresh({at:at(),summary:detail,succeeded,unavailable});
    }catch(error){
      if(controller.signal.aborted)return;
      const kind=failureKind(error,'provider');
      setRefreshResult(kind);
      if(kind==='expired')window.dispatchEvent(new Event('roster:locked'));
      setRefreshProgress(current=>Object.fromEntries(Object.entries(current).map(([tag,state])=>[tag,state==='Checking'?'Unconfirmed':state])));
      const summary=systemMessage(kind).description+' Your existing roster is still available if it was previously saved.';
      setRefreshNotice(summary);
      recordRefresh({at:at(),summary,succeeded:[],unavailable:[]});
    }
    finally{inFlight.current=null;if(!controller.signal.aborted)setRosterRefreshing(false);}
  }
  const refreshAction=membershipAction({membership:{},refreshing:rosterRefreshing,blocked,result:refreshResult});
  return {rosterRefreshing,refreshAction,refreshNotice,refreshProgress,refreshResult,refreshLog,refreshPriorityRosters};
}
