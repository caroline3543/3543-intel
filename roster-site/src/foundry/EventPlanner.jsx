import {useMemo,useState} from 'react';
import {currentAllianceTag} from '../../../src/services/formerAllianceNames.js';
import {createPlannerUndo} from '../planner/plannerUndo.js';
import {FoundryTab} from './FoundryTab.jsx';
import {eventAssignments,plannerKey,plannerSlot,prepareEventRoles,sameRegistrationRoles} from '../../../src/services/eventPlanner.js';

export function EventPlanner({kind,players,storage,onUpdate,onScreenshotUpdate,onAttendanceUpdate,attendanceTarget,renderOrganisers,...props}) {
  const storageKey='caroline3573_'+kind+'_alliance';
  const [alliance,setAlliance]=useState(()=>currentAllianceTag(attendanceTarget?.alliance||localStorage.getItem(storageKey)||'ARC'));
  const [attendanceView,setAttendanceView]=useState(Boolean(attendanceTarget)&&(!attendanceTarget.view||attendanceTarget.view==='attendance'));
  const [legion,setLegion]=useState(attendanceTarget?.legion||1);
  const plan=plannerSlot(storage,kind,alliance,legion);
  const otherLegion=legion===1?2:1;
  const otherPlan=plannerSlot(storage,kind,alliance,otherLegion);
  const assignments=useMemo(()=>eventAssignments(storage,kind),[storage,kind]);
  const context={kind,alliance,legion,expectedOccurrenceId:plan.occurrenceId};
  const update=fields=>onUpdate({kind,alliance,legion,expectedOccurrenceId:plan.occurrenceId,...fields});
  const validateRegistration=(changes,original)=>{
    if(!sameRegistrationRoles(plan.registrations,original))return 'The roster changed while this draft was open. Cancel and start a fresh draft.';
    return changes.length?prepareEventRoles(storage,{...context,protectStartedRoster:true},changes).error:undefined;
  };
  async function saveRegistration({changes,powers,original},verifyOnly){
    if(!verifyOnly){
      const error=validateRegistration(changes,original);
      if(error)return {error};
    }
    const action={...context,protectStartedRoster:true,expectedRegistrations:original,powers,
      ...(changes.length?{roleChanges:changes}:{})};
    if(onScreenshotUpdate)return onScreenshotUpdate(action,{verifyOnly,purpose:'registration'});
    if(!verifyOnly)onUpdate(action);
    return {};
  }
  const storedAlliances=Object.keys(storage?.eventPlans||{}).flatMap(key=>{
    try{const [event,tag]=JSON.parse(key);return event===kind&&typeof tag==='string'?[tag]:[];}catch{return [];}
  });
  return <FoundryTab key={plan.occurrenceId} {...props} storedAlliances={storedAlliances} organisers={renderOrganisers?.(alliance,legion)} attendanceView={attendanceView} initialView={attendanceTarget?.view} onAttendanceView={setAttendanceView} kind={kind} chosen={alliance} legion={legion} players={players}
    changeSelection={(tag,number)=>{setAlliance(tag);setLegion(number);localStorage.setItem(storageKey,tag);}}
    otherLegion={otherLegion} otherPlan={otherPlan}
    screenshotStorage={storage}
    onSaveScreenshotPowers={onScreenshotUpdate || ((action, {verifyOnly=false}={}) => {
      if(verifyOnly){
        const slot=plannerSlot(storage,action.kind,action.alliance,action.legion);
        const matches=slot.occurrenceId===action.expectedOccurrenceId&&(action.powers??[]).every(row=>slot.powerByPlayer?.[row.id]===row.value)&&(action.roleChanges??[]).every(row=>(slot.registrations[row.id]||'')===row.role&&(!row.moveFrom||!plannerSlot(storage,action.kind,row.moveFrom.alliance,row.moveFrom.legion).registrations[row.id]));
        return matches?{message:'Preview save verified.'}:{error:'Preview save not confirmed.',pending:true};
      }
      onUpdate(action);
      return { message: 'Changes applied to this preview session.' };
    })}
    eventRegistrations={assignments} onValidateRegistration={validateRegistration} onSaveRegistration={saveRegistration}
    onChangeRoles={(roleChanges,powers=[])=>{
      const {error,slots}=roleChanges.length?prepareEventRoles(storage,context,roleChanges):{};
      if(error)return {error};
      update({...(roleChanges.length?{roleChanges}:{}),powers});
      const undo=!powers.length&&slots?.length===1?createPlannerUndo(plan,slots[0].plan):null;
      return {undo};
    }}
    onUndo={undo=>update({undo,expectedOccurrenceId:undo.expected.occurrenceId})}
    sharedFoundry={plan} onSaveFoundry={(next,powers)=>update({plan:next,powers})}
    onSaveTroopPower={(id,value)=>update({powers:[{id,value}]})}
    onAttendance={action=>onAttendanceUpdate({...action,kind,alliance,legion})}
    onResetPlanner={scope=>update({resetPlanner:{slots:(scope==='both'?[1,2]:[Number(scope)]).map(number=>({legion:number,expectedOccurrenceId:plannerSlot(storage,kind,alliance,number).occurrenceId,occurrenceId:plannerKey(kind,alliance,number)+':'+crypto.randomUUID()}))}})}
    onNewEvent={()=>update({plan:{occurrenceId:plannerKey(kind,alliance,legion)+':'+crypto.randomUUID(),
      teamCount:plan.teamCount,teamNames:plan.teamNames,shareInstructions:plan.shareInstructions,
      registrations:{},registeredUnder:{},teams:{},assignments:{}}})}/>;
}
