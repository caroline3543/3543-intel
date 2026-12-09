import {useEffect,useState,useSyncExternalStore} from 'react';
import {createIntelligenceStore,indexedDbAdapter,memoryAdapter} from '../store.js';
// One store per tab, created lazily. If IndexedDB is unavailable the workspace still works
// for this visit, and says plainly that nothing is being kept on this device.
let singleton=null;
export function getIntelligenceStore(){
 if(singleton)return singleton;
 let adapter,volatile=false;
 try{adapter=indexedDbAdapter();}catch{adapter=memoryAdapter();volatile=true;}
 const channel=typeof BroadcastChannel!=='undefined'?new BroadcastChannel('caroline3573_intelligence'):null;
 const api=createIntelligenceStore({adapter,channel});
 singleton={api,volatile,loading:null,loadError:null};
 return singleton;
}
export function useIntelligence(){
 const holder=getIntelligenceStore();
 const [state,setState]=useState({ready:holder.api.isLoaded(),error:holder.loadError});
 useEffect(()=>{
  let live=true;
  if(!holder.api.isLoaded()){
   holder.loading??=holder.api.load().catch(async error=>{
    // Could not open saved data: do not overwrite it. Work in memory and say so.
    holder.loadError=error.message;throw error;
   });
   holder.loading.then(()=>live&&setState({ready:true,error:null}),e=>live&&setState({ready:false,error:e.message}));
  }
  return()=>{live=false;};
 },[holder]);
 const store=useSyncExternalStore(holder.api.subscribe,holder.api.get,holder.api.get);
 const [status,setStatus]=useState(holder.api.status());
 useEffect(()=>holder.api.subscribe(()=>setStatus(holder.api.status())),[holder]);
 return {api:holder.api,store,status,ready:state.ready,loadError:state.error,volatile:holder.volatile};
}
