import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {LocalStateScope} from './localStateScope.js';
import {EventPlanner} from './foundry/EventPlanner.jsx';
import {plannerKey,plannerSlot,updateEventPlanner} from '../../src/services/eventPlanner.js';

// A self-contained preview. No session credentials or production data adapters.
const key='foundry-registration-demo-v1';
const names=['Little My','Damon','Ferjügn','Aster','Briar','Cedar','Dawn','Ember','Finch','Gale','Hazel','Iris','Jade','Kai','Luna','Maple','Nova','Onyx','Piper','Quinn','River','Sage','Tara','Uma','Violet','Willow','Xena','Yuki','Zion','Aria','Mika','Emil','Owen','Sylvie','Rina','June','Leo','Freya','Ash','Rory','晴空','별빛','Étoile','ᴹᴿ Shadow','雪❄','Луна','نور','★ Lotus','Echo','Echo','Atlas'];
// Synthetic avatar images use the same URL field as a real roster.
const pictures=Object.values(import.meta.glob('./registrationAvatars/*.svg',{eager:true,import:'default'}));
const players=names.map((username,i)=>({username,id:'sample-'+i,allianceTag:i===50?'HOT':'ARC',fid:String(3573000+i),allianceRank:'R3',lastFoundryTroopPower:9988,...(i===0?{alias:'My Little'}:{})}));
const portraits=players.map((_,i)=>new URL(pictures[i%pictures.length],location.href).href);
function Demo(){
  const [data,set]=useState(()=>JSON.parse(sessionStorage.getItem(key)||'null')||{players,foundry:{eventPlans:{
    [plannerKey('foundry','ARC',2)]:{...plannerSlot(null,'foundry','ARC',2),registrations:{'sample-43':'join'},registeredUnder:{'sample-43':'ARC'},teams:{'sample-43':'Blue'}}
  }}});
  const roster=data.players.map((p,i)=>({...p,avatarUrl:portraits[i]}));
  function save(action){
    const next=updateEventPlanner(data,action);
    if(next===data)return {error:'Could not apply these changes. Check registration again.'};
    try{sessionStorage.setItem(key,JSON.stringify(next));set(next);return {changed:true}}
    catch{return {error:'This tab could not save changes.'}}
  }
  return <LocalStateScope.Provider value="demo-registration:"><main style={{maxWidth:830,margin:'auto'}}>
    <aside style={{padding:14,color:'#a8b5c3'}}>Registration preview · Fictional roster · Saved in this tab</aside>
    <EventPlanner kind="foundry" players={roster} storage={data.foundry} onUpdate={save} openRegistration
      onAttendanceUpdate={()=>({error:'Registration preview only.'})}/>
  </main></LocalStateScope.Provider>
}
createRoot(document.getElementById('root')).render(<Demo/>);
