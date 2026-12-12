import {validateBattle} from '../../src/services/foundry/battleOps.js';
import {validateEventCycles} from '../../src/services/eventCycles.js';
import {ATTENDANCE_RESULTS,EVENT_LIMITS,EVENT_NAMES,attendanceOpen,eventStart,plannerKey,TEAM_NAMES} from '../../src/services/eventPlanner.js';
const plain=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);

export function validateEventPlannerData(data,now=Date.now()) {
 for(const p of data.players) {
  if(p.plannerAttendance!=null){
   if(!plain(p.plannerAttendance))throw Error('Invalid event attendance.');
   for(const entry of Object.values(p.plannerAttendance)){
    if(!plain(entry)||!Object.hasOwn(EVENT_NAMES,entry.kind)||typeof entry.alliance!=='string'||![1,2].includes(entry.legion)||
       !['join','sub'].includes(entry.role)||!Number.isFinite(Date.parse(entry.startAt)))throw Error('Invalid scheduled event.');
    if(entry.corrections!=null&&(!Array.isArray(entry.corrections)||entry.corrections.length>50||entry.corrections.some(item=>!plain(item)||
       typeof item.by!=='string'||typeof item.reason!=='string'||item.reason.length<8||!Number.isFinite(Date.parse(item.at))||!plain(item.from)||!plain(item.to))||
       !plain(entry.original)))throw Error('Invalid attendance correction.');
    if(entry.result&&(!ATTENDANCE_RESULTS.some(([value])=>value===entry.result)||!attendanceOpen(entry.startAt,now)||
       !attendanceOpen(entry.startAt,Date.parse(entry.markedAt))||
       (entry.result==='no-show'&&entry.role==='sub'&&entry.calledUp!==true)||
       (entry.result==='not-called'&&(entry.role!=='sub'||entry.calledUp))))throw Error('Invalid attendance result.');
   }
  }
 }
 const f=data.foundry;
  validateEventCycles(f);
  if(f?.eventPower!=null){
   if(!plain(f.eventPower)||Object.keys(f.eventPower).length>2000)throw Error('Invalid event troop power.');
   for(const [key,entries] of Object.entries(f.eventPower)){
    if(typeof key!=='string'||key.length>200||!plain(entries)||Object.keys(entries).length>1000)throw Error('Invalid event troop power.');
    for(const [id,entry] of Object.entries(entries))
     if(id.length>120||!plain(entry)||!Number.isSafeInteger(entry.value)||entry.value<0||typeof entry.at!=='string'||!Number.isFinite(Date.parse(entry.at)))throw Error('Invalid event troop power.');
   }
  }
  if(f?.eventPlans!=null){
   if(!plain(f.eventPlans))throw Error('Invalid event plans.');
   for(const [key,plan] of Object.entries(f.eventPlans)){
    let slot;
    try{slot=JSON.parse(key);}catch{throw Error('Invalid event plan slot.');}
    if(!Array.isArray(slot)||slot.length!==3)throw Error('Invalid event plan slot.');
    const [kind,alliance,legion]=slot;
    if(!Object.hasOwn(EVENT_NAMES,kind)||typeof alliance!=='string'||!alliance||![1,2].includes(legion)||
       key!==plannerKey(kind,alliance,legion)||!plain(plan)||
       typeof plan.occurrenceId!=='string'||(plan.occurrenceId!==key&&!plan.occurrenceId.startsWith(key+':'))||
       ![2,3,4,5,6].includes(plan.teamCount)||!plain(plan.registrations)||!plain(plan.registeredUnder)||
       !plain(plan.teams)||!plain(plan.assignments)||
       ((plan.date||plan.time)&&!eventStart(plan.date,plan.time)))throw Error('Invalid event plan.');
    if(plan.powerByPlayer!=null&&(!plain(plan.powerByPlayer)||Object.values(plan.powerByPlayer).some(value=>!Number.isSafeInteger(value)||value<0)))throw Error('Invalid event troop power.');
    for(const pins of [plan.teamLocks,plan.manualTeams]){
     if(pins!=null&&(!plain(pins)||Object.entries(pins).some(([id,value])=>value!==true||!Object.hasOwn(plan.teams,id))))throw Error('Invalid team assignment protection.');
    }
    if(plan.teamMeta!=null&&(!plain(plan.teamMeta)||Object.entries(plan.teamMeta).some(([team,meta])=>!TEAM_NAMES.slice(0,plan.teamCount).includes(team)&&!TEAM_NAMES.includes(team)||!plain(meta)||
       (meta.name!==undefined&&(typeof meta.name!=='string'||!meta.name.trim()||meta.name.length>40))||(meta.colour!==undefined&&!/^#[0-9A-F]{6}$/.test(meta.colour)))))throw Error('Invalid team identity.');
    if(plan.teamVacancies!=null&&(!plain(plan.teamVacancies)||Object.keys(plan.teamVacancies).length>60||Object.values(plan.teamVacancies).some(v=>!plain(v)||!TEAM_NAMES.includes(v.team))))throw Error('Invalid team vacancy.');
    if(plan.teamRevision!=null&&(!Number.isSafeInteger(plan.teamRevision)||plan.teamRevision<0))throw Error('Invalid team revision.');
    if(plan.teamHistory!=null&&(!Array.isArray(plan.teamHistory)||plan.teamHistory.length>40||plan.teamHistory.some(entry=>!plain(entry)||typeof entry.id!=='string'||!plain(entry.changes))))throw Error('Invalid team history.');
    if(plan.teamLeaders!=null&&(!plain(plan.teamLeaders)||Object.entries(plan.teamLeaders).some(([team,id])=>!Object.hasOwn(plan.teams,id)||plan.teams[id]!==team)))throw Error('Invalid team leader.');
    // An archived event instance is history: an older snapshot must not be able to reopen it.
    if(f.eventArchives!=null&&plain(f.eventArchives)&&Object.hasOwn(f.eventArchives,plan.occurrenceId))throw Error('An archived event cannot be reopened.');
    {const battleError=validateBattle(plan.battle);if(battleError)throw Error(battleError);}
    if(plan.lifecycle!=null&&plan.lifecycle!=='draft')throw Error('Invalid event lifecycle.');
    if(plan.cycleId!=null&&typeof plan.cycleId!=='string')throw Error('Invalid event cycle.');
    if(plan.review!=null&&(!plain(plan.review)||Object.entries(plan.review).some(([id,reasons])=>!Object.hasOwn(plan.registrations,id)||
       !Array.isArray(reasons)||reasons.length>6||reasons.some(reason=>!['unconfirmed','alliance-changed','no-troop-info','other-legion'].includes(reason)))))throw Error('Invalid event review flags.');
    if(plan.timeHint!=null&&(typeof plan.timeHint!=='string'||!eventStart('2026-01-01',plan.timeHint)))throw Error('Invalid event time.');
    const roles=Object.values(plan.registrations);
    if(roles.some(role=>!['','join','sub','out'].includes(role))||roles.filter(role=>role==='join').length>EVENT_LIMITS[kind].join||
       roles.filter(role=>role==='sub').length>EVENT_LIMITS[kind].sub||Object.entries(plan.teams).some(([id,team])=>
       plan.registrations[id]!=='join'||!TEAM_NAMES.slice(0,plan.teamCount).includes(team)))throw Error('Invalid event registration or team.');
   }
  }
 return data;
}
