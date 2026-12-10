import {useCallback,useEffect,useRef,useState} from 'react';
import {HeroGearView} from '../../../../src/components/players/gear/HeroGearView.jsx';
import {ingestPlayerGear,gearOf} from '../gear.js';
import {playerRow} from '../directory.js';
import {useIntel} from './ctx.js';
// Intelligence Hero gear subview. Shows saved data at once; a refresh is a single manual
// player_details request (the existing endpoint) and never runs on open or on view change.
const MESSAGES={
 updated:{kind:'ok',text:'Successfully updated.'},
 cached:{kind:'info',text:'Cached observation returned. No newer observation was available.'},
 empty:{kind:'info',text:'No equipment information available.'},
};
export function GearScreen({fid,onBack}){
 const {api,store,request}=useIntel();
 const row=playerRow(store,fid),gear=gearOf(store,fid);
 const [busy,setBusy]=useState(false),[status,setStatus]=useState(null);
 const live=useRef(true);useEffect(()=>{live.current=true;return()=>{live.current=false;};},[]);
 const state=row.state||gear?.state||null;
 const refresh=useCallback(async()=>{
  if(busy||!request)return;
  const st=state;
  if(!st){setStatus({kind:'bad',text:'Unable to refresh: this player has no known state.'});return;}
  setBusy(true);setStatus(null);
  try{
   const response=await request('player_details',{state:Number(st),fid});
   let outcome='empty';
   await api.update(s=>{const r=ingestPlayerGear(s,{response,state:st,fid});outcome=r.outcome;return r.store;});
   if(live.current)setStatus(MESSAGES[outcome]);
  }catch(e){if(live.current)setStatus({kind:'bad',text:'Unable to refresh: '+(e?.message||'request failed')+'. Showing saved data.'});}
  finally{if(live.current)setBusy(false);}
 },[api,request,fid,state,busy]);
 const name=row.name!=='Unknown'?row.name:('Player '+fid),ak=row.allianceKey?String(row.allianceKey).split(':').pop():'';
 return <HeroGearView heroes={gear?.heroes||[]} observedAt={gear?.observedAt} retrievedAt={gear?.retrievedAt}
  identity={{name,alliance:ak,state:state}}
  status={status} busy={busy} onRefresh={request?refresh:null} onBack={onBack} backLabel="Back to player profile"/>;
}
