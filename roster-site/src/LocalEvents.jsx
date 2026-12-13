import {applyPast} from './events/history.js';
import React,{useState} from 'react';
import {EventCommandCentre} from './events/EventCommandCentre.jsx';
import {EventPlanner} from './foundry/EventPlanner.jsx';
import {CastleJoinerFinder} from './castle/CastleJoinerFinder.jsx';
import {castleBoard} from '../../src/services/castleJoiners.js';
import {applyCastleOperation} from '../server/castleOperation.js';
import {updateEventPlanner} from '../../src/services/eventPlanner.js';
import {applyAttendanceOperation} from '../../src/services/eventAttendance.js';
import {addRecordedLanguage} from '../../src/services/gameLanguageService.js';
import {useLocalScope} from './localStateScope.js';

const cards=[{id:'castle',available:true,label:'Castle Battle',icon:'M4 21V9H2V4h3v3h3V4h3v5H9v3h6V9h-2V4h3v3h3V4h3v5h-2v12H4Z'}];

export function LocalEvents({initialHistory=null,record,save,notify,onProfile}){
  const scope=useLocalScope();
  const [history,setHistory]=useState(initialHistory);
  const [route,go]=useState(null);
  const {players,revision}=record;
  const workspace={...record,localState:true,settings:{...record.settings,stateId:record.id},talTeamPreferences:record.teamwork||{}};
  async function change(action){
    const next=updateEventPlanner(workspace,action);
    if(next===workspace)return {changed:false,error:'This plan changed. Check the current roster and try again.'};
    const ok=await save({foundry:next.foundry,players:next.players},'');
    return ok?{changed:true}:{error:'Could not save the event.'};
  }
  async function attendance(action){
    try{
      const {workspace:next,changed}=applyAttendanceOperation(workspace,action,'Local organiser');
      return await save({foundry:next.foundry,players:next.players},'')?{changed,revision:revision+1}:{error:'Attendance was not saved.'};
    }catch(e){return {error:e.message}}
  }
  const castle={
    current:castleBoard(workspace),optimistic:{},
    enqueue(action){
      const result=applyCastleOperation(workspace,action,'Local organiser',new Date().toISOString());
      if(result.error)return notify(result.error);
      return save({settings:{...workspace.settings,castleAvailability:result.board}},'');
    }
  };
  const navigate=(kind,target)=>{setHistory(null);go(kind?{kind,target}:null);notify('');window.scrollTo(0,0)};
  if(!route)return <>
    {!players.some(p=>p.allianceTag)&&!record.eventAlliance&&<form className="state-ui" onSubmit={e=>{
      e.preventDefault();
      const tag=e.currentTarget.elements.alliance.value.trim();
      if(tag)save({eventAlliance:tag},'');
    }}>
      <label htmlFor="event-alliance">Choose an alliance for Foundry and Canyon Clash</label>
      <div className="state-line"><input id="event-alliance" name="alliance" maxLength={16} required placeholder="Alliance tag"/><button className="gold">Add alliance</button></div>
    </form>}
    <EventCommandCentre historyTarget={history} workspace={workspace} prefsScope={scope.replaceAll(':','_')} players={players} eventCards={cards}
      onPastSave={async event=>{
        const next=applyPast(workspace,event);
        if(!await save({foundry:next.foundry},''))throw Error('Could not save. Check the latest event before retrying.');
        return 'Attendance saved on this device.';
      }} pastActor="Local organiser" onLifecycle={change} onPlanner={navigate} onProfile={onProfile}/>
  </>;
  return <>
    <button className="local-back" onClick={()=>navigate(null)}>‹ Back to Events</button>
    {route.kind==='castle'?<CastleJoinerFinder players={players} workspace={workspace} sync={castle}
      initialAlliance={route.target?.alliance} canEdit haptic={()=>{}}/>:
      <EventPlanner onHistory={target=>{setHistory(target);go(null);window.scrollTo(0,0)}} kind={route.kind} players={players} storage={record.foundry} attendanceRevision={revision}
        attendanceTarget={route.target} onAttendanceUpdate={attendance} onUpdate={change}
        onOpenPlayerProfile={onProfile} teamworkPreferences={workspace.talTeamPreferences}
        onSaveTeamworkPreferences={teamwork=>save({teamwork},'')}
        extractionInstructions={record.settings?.rosterExtractionInstructions}
        onSaveExtractionInstructions={value=>save({settings:{...workspace.settings,rosterExtractionInstructions:value}},'')}
        onUpdatePlayerLanguage={(ids,language)=>save({players:players.map(p=>ids.map(String).includes(String(p.id))?addRecordedLanguage(p,language):p)},'')}/>
    }
  </>
}
