import {EVENT_NAMES,eventStart,isParticipant,plannerKey,prepareEventRoles} from '../../../src/services/eventPlanner.js';
import {eligibleFor3573Allocation} from '../../../src/services/rosterViewService.js';

const eligible=player=>player&&eligibleFor3573Allocation(player)&&!player.blacklisted;

export function registrationDestinations(storage,player,now=Date.now()) {
  if(!eligible(player))return [];
  return Object.entries(storage?.eventPlans??{}).flatMap(([key,plan])=>{
    let scope;
    try{scope=JSON.parse(key);}catch{return [];}
    if(!Array.isArray(scope))return [];
    const [kind,alliance,legion]=scope;
    const time=eventStart(plan?.date,plan?.time);
    if(!Object.hasOwn(EVENT_NAMES,kind)||!alliance||![1,2].includes(legion)||key!==plannerKey(kind,alliance,legion)||
      !plan?.occurrenceId||!time||!(Date.parse(time)>now)||plan.registrations?.[player.id])return [];
    const label=[EVENT_NAMES[kind],alliance,'Legion '+legion,plan.date+' '+plan.time+' UTC'].join(' · ');
    return [{key,kind,alliance,legion,occurrenceId:plan.occurrenceId,date:plan.date,time:plan.time,label}];
  }).sort((a,b)=>a.date.localeCompare(b.date)||a.time.localeCompare(b.time)||a.label.localeCompare(b.label));
}

export function prepareQuickRegistration(workspace,playerId,selection,role,now=Date.now()) {
  const player=workspace.players?.find(player=>player.id===playerId);
  const storage=workspace.foundry;
  const current=registrationDestinations(storage,player,now).find(item=>item.key===selection.key);
  if(!current||!isParticipant(role)||['occurrenceId','date','time'].some(field=>current[field]!==selection[field])){
    return {error:'This player or event changed. Choose the destination again.'};
  }
  const {kind,alliance,legion,occurrenceId}=current;
  const action={kind,alliance,legion,expectedOccurrenceId:occurrenceId,protectStartedRoster:true,
    roleChanges:[{id:playerId,role,expectedRole:''}]};
  const result=prepareEventRoles(storage,action,action.roleChanges,now);
  return result.error?{error:result.error}:{action};
}
