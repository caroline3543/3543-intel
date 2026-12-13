import {useLocalScope} from '../localStateScope.js';
import {useMemo,useRef,useState} from 'react';
import {createSandboxSaver} from '../importSave/sandboxHost.js';
import {currentAllianceTag} from '../../../src/services/formerAllianceNames.js';
import {createPlannerUndo} from '../planner/plannerUndo.js';
import {FoundryTab} from './FoundryTab.jsx';
import {eventAssignments,plannerKey,plannerSlot,prepareEventRoles,sameRegistrationRoles} from '../../../src/services/eventPlanner.js';
import {plannerSlotWithPower,sharedPower} from '../../../src/services/eventPower.js';
import {resetEventAction,startEventAction} from '../../../src/services/eventLifecycle.js';
import {cycleOptions,cycleLabel,defaultCycleKey,resolveSlotInCycle} from '../../../src/services/plannerContext.js';
import {PlannerContextBar} from './PlannerContextBar.jsx';
import {PlannerAttendance} from './PlannerAttendance.jsx';
import {EVENT_NAMES,plannerAlliances} from '../../../src/services/eventPlanner.js';
import './plannerContext.css';

export function EventPlanner({kind,players,storage,onUpdate,onScreenshotUpdate,onAttendanceUpdate,attendanceTarget,renderOrganisers,importSaver,sharedStore='none',syncState,...props}) {
  const localScope=useLocalScope();
  const storageKey=localScope+'caroline3573_'+kind+'_alliance';
  const [alliance,setAlliance]=useState(()=>localScope?attendanceTarget?.alliance||localStorage.getItem(storageKey)||players.find(p=>p.allianceTag)?.allianceTag:currentAllianceTag(attendanceTarget?.alliance||localStorage.getItem(storageKey)||'ARC'));
  const [attendanceView,setAttendanceView]=useState(Boolean(attendanceTarget)&&(!attendanceTarget.view||attendanceTarget.view==='attendance'));
  const [legion,setLegion]=useState(attendanceTarget?.legion||1);
  const plan=useMemo(()=>plannerSlotWithPower(storage,kind,alliance,legion,players),[storage,kind,alliance,legion,players]);
  const otherLegion=legion===1?2:1;
  const otherPlan=useMemo(()=>plannerSlotWithPower(storage,kind,alliance,otherLegion,players),[storage,kind,alliance,otherLegion,players]);
  const assignments=useMemo(()=>eventAssignments(storage,kind),[storage,kind]);
  const workspace=useMemo(()=>({foundry:storage,players}),[storage,players]);
  // Hosts with the shared-workspace controller pass their own saver; others get a device-only (or sandbox) one.
  const workspaceRef=useRef(workspace);workspaceRef.current=workspace;
  const updateRef=useRef(onUpdate);updateRef.current=onUpdate;
  const screenshotRef=useRef(onScreenshotUpdate);screenshotRef.current=onScreenshotUpdate;
  const fallbackSaver=useMemo(()=>{
    if(importSaver)return null;
    // A host that supplies its own screenshot handler but no saver (the temporary-plan view) is deciding imports aren't allowed.
    if(screenshotRef.current&&sharedStore!=='sandbox'){
      const refuse=async action=>({state:'local-failed',reason:'blocked',operationId:action?.operationId,detail:(await screenshotRef.current(action))?.error});
      return {save:refuse,retrySync:refuse,verify:refuse,last:()=>null,busy:()=>false};
    }
    return createSandboxSaver({getWorkspace:()=>workspaceRef.current,apply:action=>updateRef.current(action),sharedStore});
  },[importSaver,sharedStore,!!onScreenshotUpdate]);
  const saver=importSaver||fallbackSaver;
  const options=useMemo(()=>cycleOptions(workspace,kind).map(o=>({...o,label:cycleLabel(o)})),[workspace,kind]);
  const [pickedCycle,setPickedCycle]=useState(null);
  const ownCycle=useMemo(()=>defaultCycleKey(workspace,kind,alliance,legion),[workspace,kind,alliance,legion]);
  const cycle=pickedCycle&&options.some(o=>o.key===pickedCycle)?pickedCycle:ownCycle;
  const resolved=useMemo(()=>resolveSlotInCycle(workspace,{kind,alliance,legion,cycle}),[workspace,kind,alliance,legion,cycle]);
  const selectSlot=(tag,number)=>{setAlliance(tag);setLegion(number);localStorage.setItem(storageKey,tag);};
  const context={kind,alliance,legion,expectedOccurrenceId:plan.occurrenceId};
  const update=fields=>onUpdate({kind,alliance,legion,expectedOccurrenceId:plan.occurrenceId,...fields});
  const validateRegistration=(changes,original)=>{
    if(!sameRegistrationRoles(plan.registrations,original))return 'The roster changed while this draft was open. Cancel and start a fresh draft.';
    return changes.length?prepareEventRoles(storage,{...context,protectStartedRoster:true},changes).error:undefined;
  };
  async function saveRegistration({changes,powers,original,newPlayers},verifyOnly){
    if(!verifyOnly){
      const error=validateRegistration(changes,original);
      if(error)return {error};
    }
    const action={...context,protectStartedRoster:true,expectedRegistrations:original,powers,...(newPlayers?.length?{newPlayers}:{}),
      ...(changes.length?{roleChanges:changes}:{})};
    const after=!verifyOnly&&changes.length?prepareEventRoles(storage,context,changes).slots?.at(-1)?.plan:undefined;
    if(onScreenshotUpdate){const result=await onScreenshotUpdate(action,{verifyOnly,purpose:'registration'});return result?.error?result:{...result,after};}
    if(!verifyOnly){const result=await onUpdate(action);if(result?.error)return result;}
    return {after};
  }
  const storedAlliances=Object.keys(storage?.eventPlans||{}).flatMap(key=>{
    try{const [event,tag]=JSON.parse(key);return event===kind&&typeof tag==='string'?[tag]:[];}catch{return [];}
  });
  if(resolved&&!resolved.current)return <section className="pc-historical-view" style={{padding:'10px 16px 110px',background:'#0c1625',color:'#eef5fc'}}>
    <PlannerContextBar title={EVENT_NAMES[kind]} kind={kind} status={resolved.label} historical cycles={options} cycleValue={cycle} onCycle={setPickedCycle} onNewEvent={()=>setPickedCycle(null)}
      alliances={plannerAlliances([...storedAlliances,alliance],!localScope)} alliance={alliance} onAlliance={tag=>selectSlot(tag,1)} legion={legion} onLegion={n=>selectSlot(alliance,n)}
      presence={null} views={[['attendance','Attendance']]} view="attendance" onView={()=>{}}
      menu={[{id:'back',label:'Back to current planner',onSelect:()=>setPickedCycle(null)},{id:'reset',label:'Reset current draft',danger:true,disabled:true,note:'Not available for historical events',onSelect:()=>{}},{id:'archive',label:'Archive completed event',disabled:true,note:'Not available for historical events',onSelect:()=>{}}]}/>
    {resolved.retained?<PlannerAttendance key={resolved.occurrenceId} historicalView kind={kind} alliance={alliance} legion={legion} plan={resolved.plan} players={players} operations={storage?.attendanceOperations} onAttendance={action=>onAttendanceUpdate({...action,kind,alliance,legion})} onOpenPlayerProfile={props.onOpenPlayerProfile}/>
      :<p role="note" className="pc-empty">Planning data for this event was not retained. Its attendance record stays in Reliability.</p>}
  </section>;
  return <FoundryTab importSaver={saver} key={plan.occurrenceId} cycles={options} cycleValue={cycle} onCycle={setPickedCycle} {...props} storedAlliances={storedAlliances} organisers={renderOrganisers?.(alliance,legion)} attendanceView={attendanceView} initialView={attendanceTarget?.view} onAttendanceView={setAttendanceView} kind={kind} chosen={alliance} legion={legion} players={players}
    changeSelection={(tag,number)=>{setAlliance(tag);setLegion(number);localStorage.setItem(storageKey,tag);}}
    otherLegion={otherLegion} otherPlan={otherPlan}
    screenshotStorage={storage}
    onSaveScreenshotPowers={onScreenshotUpdate || ((action, {verifyOnly=false}={}) => {
      if(verifyOnly){
        const slot=plannerSlotWithPower(storage,action.kind,action.alliance,action.legion);
        const matches=slot.occurrenceId===action.expectedOccurrenceId&&(action.powers??[]).every(row=>slot.powerByPlayer?.[row.id]===row.value)&&(action.roleChanges??[]).every(row=>(slot.registrations[row.id]||'')===row.role&&(!row.moveFrom||!plannerSlot(storage,action.kind,row.moveFrom.alliance,row.moveFrom.legion).registrations[row.id]));
        return matches?{message:'Preview save verified.'}:{error:'Preview save not confirmed.',pending:true};
      }
      if(localScope)return onUpdate(action);
      onUpdate(action);
      return { message: 'Changes applied to this preview session.' };
    })}
    eventRegistrations={assignments} onValidateRegistration={validateRegistration} onSaveRegistration={saveRegistration}
    onChangeRoles={(roleChanges,powers=[])=>{
      const {error,slots}=roleChanges.length?prepareEventRoles(storage,context,roleChanges):{};
      if(error)return {error};
      update({...(roleChanges.length?{roleChanges}:{}),powers});
      const undo=!powers.length&&slots?.length===1?createPlannerUndo(plan,slots[0].plan):null;
      return {undo,after:slots?.at(-1)?.plan};
    }}
    onUndo={undo=>update({undo,expectedOccurrenceId:undo.expected.occurrenceId})}
    syncState={syncState} onTeamOp={(teamOp,buildings)=>update({teamOp,buildings})}
    onBattleOp={battleOp=>update({battleOp})}
    archives={Object.entries(storage?.eventArchives||{}).filter(([,a])=>a.kind===kind&&a.alliance===alliance&&a.plan?.battle).map(([id,a])=>({id,name:'Legion '+a.legion+' · '+(a.plan.date||a.archivedAt.slice(0,10)),battle:a.plan.battle}))}
    sharedFoundry={plan} onSaveFoundry={(next,powers)=>update({plan:next,powers})}
    onSaveTroopPower={(id,value)=>update({powers:[{id,value}]})}
    onAttendance={action=>onAttendanceUpdate({...action,kind,alliance,legion})}
    onResetPlanner={scope=>onUpdate(resetEventAction(storage,{kind,alliance,legions:scope==='both'?[1,2]:[Number(scope)]}))}
    onLifecycle={action=>onUpdate(action)}
    onNewEvent={()=>onUpdate(startEventAction(storage,{kind,alliance,legion}))}/>;
}
