import {newPlayer} from '../data/playerSchema.js';
import {applyBattlePatches} from './foundry/battleOps.js';
import {conflicts} from './relationships.js'
import {runTeamOp} from './teamPlanning.js';
import {sharedPower,recordSharedPower,carryEventPower,teamSpread,MATERIAL_SPREAD_CHANGE} from './eventPower.js';
import {undoPlannerChange} from '../../roster-site/src/planner/plannerUndo.js';
import {attendanceHistory, attendanceStatus} from './attendanceHistory.js';
import {applyLifecycleAction, resetPlanner as resetEventPlanner} from './eventLifecycle.js';

export const EVENT_NAMES = {foundry:'Foundry', canyon:'Canyon Clash'};
const FOUNDRY_LIMITS = Object.freeze({join:30,sub:10});
export const EVENT_LIMITS = Object.freeze({foundry:FOUNDRY_LIMITS,canyon:FOUNDRY_LIMITS,tal:Object.freeze({join:30,sub:20})});
export const isParticipant = role => role==='join'||role==='sub';
export const REGISTRATION_ROLES = [['join','Combatant'], ['sub','Substitute'], ['out','Not participating']];
export const ATTENDANCE_RESULTS = [['attended','Attended'], ['excused','Excused absence'], ['no-show','No-show'], ['not-called','Not called up']];
export const TEAM_NAMES = ['Blue','Yellow','Green','Pink','Purple','Teal'];
const HOUR = 3_600_000;
const priority = ['ARC','HOT','BAD','WAR'];

export function plannerAlliances(tags,includeDefaults=true) {
  const unique = [...new Set(tags)].filter(tag=>tag && tag!=='Unassigned');
  if(!includeDefaults)return unique.sort();
  return [...priority,...unique.filter(tag=>!priority.includes(tag)).sort((a,b)=>a.localeCompare(b))];
}
export const plannerKey = (kind, alliance, legion) => JSON.stringify([kind,alliance,legion]);

export function plannerSlot(storage,kind,alliance,legion) {
  const key = plannerKey(kind,alliance,legion);
  const saved = storage?.eventPlans?.[key];
  if(saved) return saved;
  const base = {occurrenceId:key, teamCount:4, registrations:{},registeredUnder:{},teams:{},assignments:{}};
  if(kind!=='foundry'||legion!==1||!storage)return base;
  const ids = Object.keys(storage.registrations||{}).filter(id=>storage.registeredUnder?.[id]===alliance && storage.registrations[id]);
  const pick = fields => Object.fromEntries(ids.filter(id=>fields?.[id]!=null).map(id=>[id,fields[id]]));
  const teams = Object.fromEntries(Object.entries(pick(storage.teams)).filter(([id,team])=>
    storage.registrations[id]==='join'&&TEAM_NAMES.slice(0,4).includes(team)));
  const assignments = Object.fromEntries(Object.entries(pick(storage.assignments)).filter(([id])=>teams[id]));
  return {...base,registrations:pick(storage.registrations),registeredUnder:pick(storage.registeredUnder),
    teams,assignments,teamNames:storage.teamNames,
    shareInstructions:storage.shareInstructions,imports:(storage.imports||[]).filter(row=>ids.includes(row.id))};
}

export function eventStart(date,time) {
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date||'')||!/^\d{2}:\d{2}$/.test(time||''))return null;
  const stamp = new Date(date+'T'+time+':00Z');
  return Number.isFinite(+stamp)&&stamp.toISOString().slice(0,16)===date+'T'+time ? stamp.toISOString() : null;
}
export const attendanceOpen = (startAt,now=Date.now()) => Number.isFinite(Date.parse(startAt)) && now>=Date.parse(startAt)+HOUR;
export const attendanceLabel = value => ATTENDANCE_RESULTS.find(([id])=>id===value)?.[1]||'Pending';

export function changeAttendance(record, update, now=Date.now()) {
  if(!record||!attendanceOpen(record.startAt,now))return record;
  const calledUp = record.role==='sub' && (update.calledUp ?? record.calledUp ?? false);
  const result = update.result ?? ((update.calledUp===false && record.result==='no-show'||update.calledUp===true && record.result==='not-called') ? '' : record.result) ?? '';
  if((result && !ATTENDANCE_RESULTS.some(([id])=>id===result)) ||
    (result==='not-called'&&(record.role!=='sub'||calledUp)) ||
    (result==='no-show'&&record.role==='sub'&&!calledUp))return record;
  if(result===(record.result||'')&&calledUp===(record.calledUp||false))return record;
  return {...record,calledUp,result,markedAt:new Date(now).toISOString()};
}

export function recentNoShow(records, currentStart, kind) {
  const before = Date.parse(currentStart)||Infinity;
  const latest = attendanceHistory(records).findLast(({record, start}) =>
    start < before && (!kind || record.kind === kind) &&
    ['attended', 'no-show', 'excused'].includes(attendanceStatus(record)));
  return latest?.record.result === 'no-show';
}

function reconcileSchedule(player,plan,details,now) {
  const id = String(player.id);
  const record = player.plannerAttendance?.[plan.occurrenceId];
  const role = plan.registrations[id];
  const startAt = eventStart(plan.date,plan.time);
  const next = {...player.plannerAttendance};
  if(record && (record.result || Date.parse(record.startAt)<=now))return player;
  if(!startAt||!['join','sub'].includes(role)){
    if(!record)return player;
    delete next[plan.occurrenceId];
  }else{
    if(record?.startAt===startAt&&record.role===role)return player;
    next[plan.occurrenceId]={...details,startAt,role};
  }
  return {...player,plannerAttendance:next};
}

const powerFields = {
  foundry:['lastFoundryTroopPower','lastFoundryTroopPowerAt'],
  canyon:['lastCanyonClashTroopPower','lastCanyonClashTroopPowerAt'],
};

function savePower(player,kind,id,value,at,start) {
  if(!Number.isSafeInteger(value)||value<0)return player;
  const readings = {...player.plannerPowerReadings};
  const [field,dateField] = powerFields[kind];
  const previousValue = player[field] ?? (kind==='canyon' ? player.lastCanyonTroopPower : null);
  const previousDate = player[dateField] ?? (kind==='canyon' ? player.lastCanyonTroopPowerAt : null);
  if(readings[id]?.value===value)return player;
  if(previousValue!=null&&!Object.values(readings).some(row=>row.kind===kind&&row.at===(previousDate||null)&&row.value===previousValue)){
    readings['legacy:'+kind]={kind,value:previousValue,at:previousDate||null};
  }
  const previous = readings[id];
  const historical = previous?.historical || (previous?.kind===kind && Date.parse(previous.at)<=Date.parse(start) ? previous : null);
  readings[id]={kind,value,at,...(historical && Date.parse(at)>Date.parse(start) ? {historical} : {})};
  return {...player,[field]:value,[dateField]:at,plannerPowerReadings:readings};
}

export function eventAssignments(storage,kind) {
  const slots=new Map();
  if(kind==='foundry')for(const alliance of new Set(Object.values(storage?.registeredUnder||{}))){
    if(alliance)slots.set(plannerKey(kind,alliance,1),{alliance,legion:1});
  }
  for(const key of Object.keys(storage?.eventPlans||{})){
    let slot;
    try{slot=JSON.parse(key)}catch{continue}
    if(Array.isArray(slot)&&slot[0]===kind&&typeof slot[1]==='string'&&[1,2].includes(slot[2])){
      slots.set(key,{alliance:slot[1],legion:slot[2]});
    }
  }
  const assignments=new Map();
  for(const {alliance,legion} of slots.values()){
    const plan=plannerSlot(storage,kind,alliance,legion);
    for(const [id,role] of Object.entries(plan.registrations)){
      if(!isParticipant(role)||plan.registeredUnder[id]!==alliance)continue;
      const assignment={alliance,legion,role,occurrenceId:plan.occurrenceId};
      assignments.set(id,[...(assignments.get(id)||[]),assignment]);
    }
  }
  return assignments;
}

export const sameRegistrationRoles=(left,right)=>
  Object.keys(left).length===Object.keys(right).length&&Object.entries(left).every(([id,role])=>right[id]===role);

export function prepareEventRoles(storage,{kind,alliance,legion,expectedOccurrenceId,protectStartedRoster=false},changes,now=Date.now()) {
  const destination=plannerSlot(storage,kind,alliance,legion);
  const fail=error=>({error});
  if(destination.occurrenceId!==expectedOccurrenceId)return fail('The selected event changed. Try again.');
  if(protectStartedRoster&&Date.parse(eventStart(destination.date,destination.time))<=now)return fail('This event has started. Its registration roster is locked.');
  const assignments=eventAssignments(storage,kind),from=new Map(),to={...destination};
  to.registrations={...destination.registrations};
  to.registeredUnder={...destination.registeredUnder};
  to.teams={...destination.teams};
  to.assignments={...destination.assignments};
  if(destination.review)to.review={...destination.review};
  const seen=new Set();
  for(const {id,role,expectedRole,moveFrom} of changes){
    if(seen.has(id)||!['','out','join','sub'].includes(role)||(destination.registrations[id]||'')!==expectedRole){
      return fail('A registration changed. Check the current role and try again.');
    }
    seen.add(id);
    const elsewhere=(assignments.get(id)||[]).filter(item=>item.alliance!==alliance||item.legion!==legion);
    if(elsewhere.length&&isParticipant(role)){
      const source=elsewhere[0];
      if(elsewhere.length!==1)return fail('A player has multiple existing assignments. Review those rosters before moving them.');
      if(!moveFrom||['alliance','legion','role','occurrenceId'].some(key=>source[key]!==moveFrom[key])){
        return fail('The player is assigned elsewhere. Confirm the current assignment before moving them.');
      }
      const start=eventStart(destination.date,destination.time);
      if(start&&Date.parse(start)<=now)return fail('The destination legion has already started.');
      const key=plannerKey(kind,source.alliance,source.legion);
      const prior=from.get(key)?.plan||plannerSlot(storage,kind,source.alliance,source.legion);
      if(protectStartedRoster&&Date.parse(eventStart(prior.date,prior.time))<=now)return fail('The source legion has started. Its registration roster is locked.');
      from.set(key,{...source,plan:{...prior,registrations:withoutPlayer(prior.registrations,id),
        registeredUnder:withoutPlayer(prior.registeredUnder,id),teams:withoutPlayer(prior.teams,id),
        assignments:withoutPlayer(prior.assignments,id), ...(prior.teamLocks?{teamLocks:withoutPlayer(prior.teamLocks,id)}:{}), ...(prior.manualTeams?{manualTeams:withoutPlayer(prior.manualTeams,id)}:{}),
        ...(prior.teamLeaders?{teamLeaders:Object.fromEntries(Object.entries(prior.teamLeaders).filter(([,leader])=>leader!==id))}:{})}});
      // Power is shared inside one alliance's event, so only a move from another alliance carries a value across.
      if(source.alliance!==alliance&&prior.powerByPlayer?.[id]!=null&&to.powerByPlayer?.[id]==null)to.powerByPlayer={...to.powerByPlayer,[id]:prior.powerByPlayer[id]};
    }else if(moveFrom)return fail('The original assignment changed. Review the rosters before moving the player.');
    // Deliberately re-deciding a player's role is the leader's confirmation of that player.
    if(to.review&&to.review[id]){
      delete to.review[id];
      if(!Object.keys(to.review).length)delete to.review;
    }
    if(role){
      to.registrations[id]=role;
      to.registeredUnder[id]=alliance;
    }else{
      delete to.registrations[id];
      delete to.registeredUnder[id];
    }
    if(role==='join'&&to.teamVacancies?.[id]){to.teamVacancies=withoutPlayer(to.teamVacancies,id);if(!Object.keys(to.teamVacancies).length)delete to.teamVacancies}
    if(role!=='join'){
      // V3.3: a registration change must not silently erase an allocation. Remember what the player held so the
      // organiser sees the vacancy, the lost leader seat and the building responsibility until they review it.
      if(to.teams[id])to.teamVacancies={...to.teamVacancies,[id]:{team:to.teams[id],leader:Object.values(to.teamLeaders??{}).includes(id),building:to.assignments[id]??null,role}};
      delete to.teams[id];
      delete to.assignments[id];
      if(to.teamLocks?.[id])to.teamLocks=withoutPlayer(to.teamLocks,id);
      if(to.manualTeams?.[id])to.manualTeams=withoutPlayer(to.manualTeams,id);
      if(Object.values(to.teamLeaders??{}).includes(id))to.teamLeaders=Object.fromEntries(Object.entries(to.teamLeaders).filter(([,leader])=>leader!==id));
    }
  }
  for(const [role,label] of REGISTRATION_ROLES.filter(([role])=>isParticipant(role))){
    const limit=EVENT_LIMITS[kind][role];
    if(Object.values(to.registrations).filter(value=>value===role).length>limit)return fail('The destination has only '+limit+' '+label.toLowerCase()+' slots.');
  }
  return {slots:[...from.values(),{alliance,legion,plan:to}]};
}

export function suspiciousPowerChange(previous,next){
  return Number.isFinite(previous)&&previous>0&&Number.isFinite(next)&&next>=0&&(next>=previous*10||next<=previous/10);
}

export const IMPORT_RECEIPT_LIMIT=60;
const importOperationId=/^[A-Za-z0-9-]{8,64}$/;
export function importReceipt(workspace,operationId){
  const receipts=workspace?.foundry?.importOperations;
  return receipts&&Object.hasOwn(receipts,operationId)?receipts[operationId]:null;
}
// An import carries a stable operation id. Applying it twice is a no-op, and the receipt is written in the same
// atomic update as the import, so "was this applied?" never depends on comparing values that may have changed since.
function applyImportOperation(workspace,action,now){
  const {operationId,...change}=action;
  if(!importOperationId.test(String(operationId))||importReceipt(workspace,operationId))return workspace;
  const next=updateEventPlanner(workspace,change,now);
  if(next===workspace)return workspace;
  const receipts={...next.foundry?.importOperations,[operationId]:{at:new Date(now).toISOString(),kind:action.kind,alliance:action.alliance,legion:action.legion,
    occurrenceId:action.expectedOccurrenceId??plannerSlot(workspace.foundry,action.kind,action.alliance,action.legion).occurrenceId,
    powers:action.powers?.length??0,roles:action.roleChanges?.length??0}};
  const ids=Object.keys(receipts);
  if(ids.length>IMPORT_RECEIPT_LIMIT){
    ids.sort((left,right)=>Date.parse(receipts[left].at)-Date.parse(receipts[right].at));
    for(const id of ids.slice(0,ids.length-IMPORT_RECEIPT_LIMIT))delete receipts[id];
  }
  return {...next,foundry:{...next.foundry,importOperations:receipts}};
}

export function updateEventPlanner(workspace,{kind,alliance,legion,plan,undo,powers=[],attendance,expectedOccurrenceId,move,roleChanges,screenshotImport,resetPlanner,lifecycle,protectStartedRoster,expectedRegistrations,confirmReview,operationId,teamOp,buildings,battleOp,newPlayers},now=Date.now()) {
  // Create explicitly confirmed roster entries in the same guarded registration write.
  // A stale or rejected registration must not leave orphan players behind.
  if(newPlayers?.length){
    if(kind!=='foundry'||!expectedRegistrations||!protectStartedRoster||!Array.isArray(newPlayers)||!Array.isArray(roleChanges))return workspace;
    const players=[...workspace.players];
    const normal=name=>String(name||'').normalize('NFKC').trim().toLowerCase();
    for(const {id,username} of newPlayers){
      if(typeof username!=='string'||!username.trim()||username.length>80||!/^reg-[a-z0-9-]+$/.test(id)||
        players.some(p=>String(p.id)===id||normal(p.username)===normal(username))||
        !roleChanges.some(c=>c.id===id&&isParticipant(c.role)))return workspace;
      players.push(newPlayer({id,username:username.trim(),allianceTag:alliance}));
    }
    const staged={...workspace,players};
    const next=updateEventPlanner(staged,{kind,alliance,legion,expectedRegistrations,expectedOccurrenceId,protectStartedRoster,roleChanges,powers},now);
    return next===staged?workspace:next;
  }
  if(operationId!==undefined)return applyImportOperation(workspace,{kind,alliance,legion,plan,undo,powers,attendance,expectedOccurrenceId,move,roleChanges,screenshotImport,resetPlanner,lifecycle,protectStartedRoster,expectedRegistrations,confirmReview,operationId},now);
  if(!Object.hasOwn(EVENT_NAMES,kind)||![1,2].includes(legion))return workspace;
  if(resetPlanner)return resetEventPlanner(workspace,{kind,alliance,slots:resetPlanner.slots},now);
  if(lifecycle)return applyLifecycleAction(workspace,{kind,alliance,legion,lifecycle},now);
  if(battleOp){
    // Foundry programme: guarded field patches to the shared battle plan (merge different fields, reject stale ones).
    const current=plannerSlot(workspace.foundry,kind,alliance,legion);
    if(expectedOccurrenceId&&current.occurrenceId!==expectedOccurrenceId)return workspace;
    const result=applyBattlePatches(current.battle,battleOp.patches,{id:battleOp.id,at:new Date(now).toISOString(),by:battleOp.by});
    if(result.status!=='applied')return workspace;
    return {...workspace,foundry:{...workspace.foundry,eventPlans:{...workspace.foundry?.eventPlans,[plannerKey(kind,alliance,legion)]:{...current,battle:result.battle}}}};
  }
  if(kind==='foundry' && teamOp?.type==='replace'){
    const current=plannerSlot(workspace.foundry,kind,alliance,legion);
    const {leaving,playerId,to,id,expectedRevision}=teamOp;
    if(current.occurrenceId!==expectedOccurrenceId || (current.teamRevision||0)!==expectedRevision ||
       current.registrations[leaving]!=='join' || current.teams[leaving]!==to || !to ||
       current.teamLocks?.[leaving] || current.registrations[playerId]!=='sub')return workspace;
    const context={kind,alliance,legion,expectedOccurrenceId};
    const staged=updateEventPlanner(workspace,{...context,protectStartedRoster:true,roleChanges:[
      {id:leaving,expectedRole:'join',role:'out'},{id:playerId,expectedRole:'sub',role:'join'}
    ]},now);
    if(staged===workspace)return workspace;
    const moved=runTeamOp(staged,{...context,buildings,teamOp:{id,type:'move',playerId,to}},now);
    if(moved.status!=='applied')return workspace;
    const next=plannerSlot(moved.workspace.foundry,kind,alliance,legion);
    if(Object.entries(current.teams).some(([key,t])=>key!==leaving&&next.teams[key]!==t))return workspace;
    // V3: the targeted replacement resolves the vacancy it was made for, so it is not left as a separate decision.
    if(!next.teamVacancies?.[leaving])return moved.workspace;
    const teamVacancies={...next.teamVacancies};delete teamVacancies[leaving];
    return {...moved.workspace,foundry:{...moved.workspace.foundry,eventPlans:{...moved.workspace.foundry.eventPlans,[plannerKey(kind,alliance,legion)]:{...next,teamVacancies}}}};
  }
  if(teamOp)return runTeamOp(workspace,{kind,alliance,legion,expectedOccurrenceId,teamOp,buildings},now).workspace;
  if(confirmReview){
    const current=plannerSlot(workspace.foundry,kind,alliance,legion);
    if(current.occurrenceId!==expectedOccurrenceId||!current.review)return workspace;
    const ids=confirmReview==='all'?Object.keys(current.review):Array.isArray(confirmReview)?confirmReview.filter(id=>current.review[id]):[];
    if(!ids.length)return workspace;
    const review={...current.review};
    for(const id of ids)delete review[id];
    const {review:_removed,...rest}=current;
    const next=Object.keys(review).length?{...rest,review}:rest;
    return {...workspace,foundry:{...workspace.foundry,eventPlans:{...workspace.foundry?.eventPlans,[plannerKey(kind,alliance,legion)]:next}}};
  }
  if(screenshotImport){
    const current=plannerSlot(workspace.foundry,kind,alliance,legion);
    const validIds=new Set(workspace.players.filter(player=>player.membershipStatus!=='transferred_out').map(player=>String(player.id)));
    if(current.occurrenceId!==expectedOccurrenceId||new Set(powers.map(row=>row.id)).size!==powers.length||
      powers.some(row=>!validIds.has(row.id)||!Number.isSafeInteger(row.value)||row.value<0))return workspace;
    for(const row of powers){
      // Troop power belongs to this event occurrence only: a profile's last-known value is history, not a baseline.
      const previous=sharedPower(workspace.foundry,kind,alliance,legion,workspace.players).values[row.id]??null;
      if(suspiciousPowerChange(previous,row.value)&&(row.powerApproval?.previous!==previous||row.powerApproval?.next!==row.value))return workspace;
    }
  }

  if(expectedRegistrations){
    const current=plannerSlot(workspace.foundry,kind,alliance,legion);
    if(current.occurrenceId!==expectedOccurrenceId||!sameRegistrationRoles(current.registrations,expectedRegistrations))return workspace;
  }
  if(powers.length){
    const validIds=new Set(workspace.players.filter(p=>p.membershipStatus!=='transferred_out').map(p=>String(p.id)));
    if(new Set(powers.map(row=>String(row.id))).size!==powers.length||powers.some(row=>!validIds.has(String(row.id))||!Number.isSafeInteger(row.value)||row.value<0))return workspace;
  }
  if(roleChanges){
    const ids=new Set(workspace.players.filter(p=>p.membershipStatus!=='transferred_out').map(p=>String(p.id)));
    if(!roleChanges.length||roleChanges.some(change=>!ids.has(change.id)))return workspace;
    const {slots}=prepareEventRoles(workspace.foundry,{kind,alliance,legion,expectedOccurrenceId,protectStartedRoster},roleChanges,now);
    if(!slots)return workspace;
    const eventPlans={...workspace.foundry?.eventPlans};
    for(const slot of slots)eventPlans[plannerKey(kind,slot.alliance,slot.legion)]=slot.plan;
    const affected=new Set(roleChanges.map(change=>change.id));
    const players=workspace.players.map(p=>affected.has(String(p.id))?slots.reduce((player,slot)=>
      reconcileSchedule(player,slot.plan,{kind,alliance:slot.alliance,legion:slot.legion},now),p):p);
    const updated={...workspace,players,foundry:{...workspace.foundry,eventPlans}};
    return powers.length ? updateEventPlanner(updated,{kind,alliance,legion,expectedOccurrenceId,powers},now) : updated;
  }
  if(move)return moveLegion(workspace,{kind,alliance,legion,expectedOccurrenceId,move},now);
  const storage = workspace.foundry||{};
  const key = plannerKey(kind,alliance,legion);
  const current = plannerSlot(storage,kind,alliance,legion);
  if(expectedOccurrenceId && current.occurrenceId!==expectedOccurrenceId)return workspace;
  if(undo){
    plan=undoPlannerChange(current,undo);
    if(!plan)return workspace;
  }
  // Troop power is not part of a planner patch: it is written only through `powers`, into the shared event record.
  if(plan&&JSON.stringify(current.teams)!==JSON.stringify(plan.teams)&&conflicts(plan,workspace.talTeamPreferences).length)return workspace;
  if(plan){const {powerByPlayer:_derived,powerConflicts:_conflicts,...rest}=plan;plan={...rest,...(current.powerByPlayer?{powerByPlayer:current.powerByPlayer}:{})};}
  const fresh = plan||current;
  if(plan){
    const assignments=eventAssignments(storage,kind);
    if(Object.entries(plan.registrations).some(([id,role])=>isParticipant(role)&&
      current.registrations[id]!==role&&(assignments.get(id)||[]).some(item=>item.alliance!==alliance||item.legion!==legion)))return workspace;
  }
  const start = eventStart(current.date,current.time);
  if(fresh.occurrenceId===current.occurrenceId&&start&&Date.parse(start)<=now &&
    eventStart(fresh.date,fresh.time)!==start)return workspace;
  if(fresh.occurrenceId!==current.occurrenceId&&!attendanceOpen(start,now))return workspace;
  const at = new Date(now).toISOString();
  const matched = new Map(powers.filter(row=>Number.isSafeInteger(row.value)&&row.value>=0).map(row=>[String(row.id),row.value]));
  const players = workspace.players.map(p=>{
    let player = plan ? reconcileSchedule(p,fresh,{kind,alliance,legion},now) : p;
    const id = String(p.id);
    if(matched.has(id)){
      player = savePower(player,kind,fresh.occurrenceId,matched.get(id),at,eventStart(fresh.date,fresh.time));
    }
    if(attendance?.id!==id)return player;
    const occurrenceId = attendance.occurrenceId || fresh.occurrenceId;
    const record = player.plannerAttendance?.[occurrenceId];
    if(record?.kind!==kind||record.alliance!==alliance||record.legion!==legion)return player;
    const next = changeAttendance(record,attendance,now);
    return next!==record ? {...player,plannerAttendance:{...player.plannerAttendance,[occurrenceId]:next}} : player;
  });
  const shouldSave = plan||matched.size;
  const eventArchives = fresh.occurrenceId !== current.occurrenceId
    ? {...storage.eventArchives, [current.occurrenceId]: {kind,alliance,legion,archivedAt:at,plan:{...current,powerByPlayer:sharedPower(storage,kind,alliance,legion,workspace.players).values}}}
    : storage.eventArchives;
  if(!shouldSave)return {...workspace,players};
  const before=sharedPower(storage,kind,alliance,legion,workspace.players).values;
  let foundry={...storage,eventArchives,eventPlans:{...storage.eventPlans,[key]:{...fresh}}};
  if(matched.size)foundry=recordSharedPower(foundry,{kind,alliance,legion,rows:[...matched].map(([id,value])=>({id,value})),at});
  if(plan&&fresh.occurrenceId===current.occurrenceId)foundry=carryEventPower(storage,foundry,{kind,alliance,legion,previousPlan:current});
  if(matched.size)foundry=flagPowerReview(foundry,{kind,alliance,before,players:workspace.players,ids:[...matched.keys()],at});
  return {...workspace,players,foundry};
}

// A power change that visibly shifts an existing team plan is flagged for review. Allocations are never regenerated.
function flagPowerReview(foundry,{kind,alliance,before,players,ids,at}){
  let plans=foundry.eventPlans;
  for(const number of [1,2]){
    const slotKey=plannerKey(kind,alliance,number);
    const plan=plans[slotKey];
    if(!plan||!Object.keys(plan.teams||{}).length)continue;
    const after=sharedPower(foundry,kind,alliance,number,players).values;
    const affected=ids.filter(id=>plan.teams[id]&&before[id]!==after[id]);
    if(!affected.length)continue;
    const [spreadBefore,spreadAfter]=[teamSpread(plan,before),teamSpread(plan,after)];
    if(spreadBefore===null||spreadAfter===null||Math.abs(spreadAfter-spreadBefore)<MATERIAL_SPREAD_CHANGE)continue;
    const known=new Set(plan.powerReview?.ids||[]);
    plans={...plans,[slotKey]:{...plan,powerReview:{at,ids:[...new Set([...known,...affected])].slice(0,60),spreadBefore:plan.powerReview?.spreadBefore??spreadBefore,spreadAfter}}};
  }
  return plans===foundry.eventPlans?foundry:{...foundry,eventPlans:plans};
}

function withoutPlayer(fields,id) {
  const next={...fields};
  delete next[id];
  return next;
}

function moveLegion(workspace,{kind,alliance,legion,expectedOccurrenceId,move},now) {
  const sourceLegion=legion===1?2:1;
  const destination=plannerSlot(workspace.foundry,kind,alliance,legion);
  return updateEventPlanner(workspace,{kind,alliance,legion,expectedOccurrenceId,roleChanges:[{
    id:move.id,role:move.role,expectedRole:destination.registrations[move.id]||'',
    moveFrom:{alliance,legion:sourceLegion,role:move.role,occurrenceId:move.sourceOccurrenceId},
  }]},now);
}

export function resizePlannerTeams(plan,count) {
  if(![2,3,4,5,6].includes(count))return plan;
  const teams=Object.fromEntries(Object.entries(plan.teams||{}).filter(([,name])=>TEAM_NAMES.slice(0,count).includes(name)));
  const assignments=Object.fromEntries(Object.entries(plan.assignments||{}).filter(([id])=>teams[id]));
  return {...plan,teamCount:count,teams,assignments};
}

export function formatPlannerPower(value,kind) {
  if(kind==='canyon') {
    const units=value>=1e9?[1e9,'B']:[1e6,'M'];
    return (value/units[0]).toFixed(2)+units[1];
  }
  return new Intl.NumberFormat('en-NZ',{maximumFractionDigits:0}).format(value);
}
