import {useState} from 'react'
import {createRoot} from 'react-dom/client'
import {EventPlanner} from '../../roster-site/src/foundry/EventPlanner.jsx'
import {plannerKey,updateEventPlanner,TEAM_NAMES} from '../../src/services/eventPlanner.js'
import {applyAttendanceOperation} from '../../src/services/eventAttendance.js'
import {fixture} from '../helpers/v33rFixture.mjs'
const key='sample-battle-1'
function sample(){
 const w=fixture({legion:1,extra:20,withoutPower:1,start:null})
 const slot=w.foundry.eventPlans[plannerKey('foundry','ARC',1)]
 slot.teamCount=4
 w.players.forEach((p,i)=>{
 p.username=['Birch','Sage','Cloud','Brook','Fern','Reed','Iris','Vale'][i%8]+' '+(i+1)
 p.fid=String(1000000+i)
 if(i<23){slot.teams[p.id]=TEAM_NAMES[i%4];slot.registrations[p.id]='join'}
 })
 return w
}
function Demo(){
 const [w,set]=useState(()=>JSON.parse(sessionStorage.getItem(key)||'null')||sample())
 const [failed,fail]=useState(false)
 function put(next){
 try{sessionStorage.setItem(key,JSON.stringify(next));fail(false)}catch{fail(true)}
 set(next)
 }
 return <><header>3573 · Sample battle · This tab only <button onClick={()=>{if(confirm('Reset this sample battle?')){sessionStorage.clear();location.reload()}}}>Reset sample</button></header>
 <EventPlanner kind="foundry" players={w.players} storage={w.foundry} onUpdate={a=>put(updateEventPlanner(w,a))}
 onAttendanceUpdate={a=>put(applyAttendanceOperation(w,a).workspace||w)}
 teamworkPreferences={w.talTeamPreferences||{}} onSaveTeamworkPreferences={p=>put({...w,talTeamPreferences:p})} syncState="offline" saveState={failed?'failed':'saved'}/></>
}
createRoot(document.getElementById('root')).render(<Demo/>)
