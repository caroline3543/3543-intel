import {preparePlanRestoration} from './planRestoration.js';
import {sameWorkspaceValue} from './workspace.js';
export const ORGANISER_COMMIT_ACTION='commit-organiser';

export function hasOrganiserCommand(workspace){
 const hasCommand=plan=>Boolean(plan&&(Object.hasOwn(plan,'organiserAssignment')||Object.hasOwn(plan,'restoreVersion')));
 return hasCommand(workspace.talPlan)||Object.values(workspace.foundry?.eventPlans||{}).some(hasCommand);
}

// Attribution is self-declared; it never grants permissions.
export function attributionIdentity(access,players=[]){
 if(!access?.organiser)return null;
 const player=players.find(p=>p.id===access.playerId);
 return {name:access.organiser,playerId:player?.id||null,username:player?.username||null,alliance:player?.allianceTag||null,actor:access.actor};
}
export function recordPlanEdit(previous,identity,now=Date.now(),existing=false){
 if(!identity)return previous||null;
 const at=new Date(now).toISOString();
 return {...previous,createdBy:previous?previous.createdBy??null:existing?null:identity,createdAt:previous?previous.createdAt??null:existing?null:at,primaryOrganiser:previous?previous.primaryOrganiser??null:existing?null:identity,supportingOrganisers:previous?.supportingOrganisers||[],lastEditedBy:identity,lastEditedAt:at};
}
export function changePlanOrganisers(previous,primary,supporting){
 if(!previous||!primary?.name||!Array.isArray(supporting)||supporting.length>20)return previous;
 const key=p=>p.playerId?'player:'+p.playerId:'actor:'+p.actor;
 const seen=new Set([key(primary)]);
 const unique=supporting.filter(p=>{if(!p?.name||(!p.playerId&&!p.actor)||seen.has(key(p)))return false;seen.add(key(p));return true;});
 return {...previous,primaryOrganiser:primary,supportingOrganisers:unique};
}

export function stampEventPlans(previous,next,identity,now=Date.now()){
 const before=previous?.foundry?.eventPlans||{},after=next?.foundry?.eventPlans||{};
 const strip=plan=>{if(!plan)return null;const {attribution,organiserAssignment,restoreVersion,...fields}=plan;return fields;};
 
 const eventPlans=Object.fromEntries(Object.entries(after).map(([key,submitted])=>{
  const old=before[key];
  const plan=submitted.restoreVersion===undefined?submitted:restoreSubmitted(old,submitted,identity,previous?.players||[],before,key);
  const sameOccurrence=Boolean(old&&old.occurrenceId===plan.occurrenceId);
  const prior=sameOccurrence?old.attribution:null;
  const changed=!sameOccurrence||!sameWorkspaceValue(strip(old),strip(plan));
  const attribution=plan.organiserAssignment?assignPlanOrganisers(prior,plan.organiserAssignment,previous?.players||[],identity,now):changed?recordPlanEdit(prior,identity,now,sameOccurrence):prior;
  return [key,{...strip(plan),...(attribution?{attribution:withActivity(prior,attribution,sameOccurrence?strip(old):null,strip(plan),identity,now,submitted.restoreVersion!==undefined)}:{})}];
 }));
 const result=next.foundry&&next.foundry.eventPlans?{...next,foundry:{...next.foundry,eventPlans}}:{...next};
 if(next.talPlan){
  const old=previous?.talPlan;
  const restoring=next.talPlan.restoreVersion!==undefined;
  if(next.talPlan.restoreVersion!==undefined)next={...next,talPlan:restoreSubmitted(old,next.talPlan,identity,previous?.players||[])};
  const prior=old?.attribution;
  const changed=!sameWorkspaceValue(strip(old),strip(next.talPlan));
  const attribution=next.talPlan.organiserAssignment?assignPlanOrganisers(prior,next.talPlan.organiserAssignment,previous?.players||[],identity,now):changed?recordPlanEdit(prior,identity,now,Boolean(old)):prior;
  result.talPlan={...strip(next.talPlan),...(attribution?{attribution:withActivity(prior,attribution,strip(old),strip(next.talPlan),identity,now,restoring)}:{})};
 }
 return result;
}

 // Assignment requests contain stable player IDs, never client-authored identity snapshots.
 export function assignPlanOrganisers(previous,request,players,editor,now=Date.now()){
  if(!editor?.name||!request||typeof request.primaryPlayerId!=='string'||!Array.isArray(request.supportingPlayerIds)||request.supportingPlayerIds.length>20||request.supportingPlayerIds.some(id=>typeof id!=='string'))throw Error('Choose valid organiser profiles.');
  const lookup=id=>{
   const player=players.find(p=>p.id===id&&p.membershipStatus!=='transferred_out');
   if(!player)throw Error('An organiser profile is no longer available.');
   return {name:player.username||player.id,playerId:player.id,username:player.username||null,alliance:player.allianceTag||null};
  };
  const primary=lookup(request.primaryPlayerId);
  const supporting=[...new Set(request.supportingPlayerIds)].filter(id=>id!==primary.playerId).map(lookup);
  return changePlanOrganisers(recordPlanEdit(previous,editor,now,true),primary,supporting);
 }

 // Keep a bounded, server-owned summary per confirmed revision, not per UI interaction.
 export function withActivity(previous,attribution,before,after,editor,now,restoring=false){
  if(!editor||!attribution)return attribution;
  const fields=[...new Set([...Object.keys(before||{}),...Object.keys(after||{})])].filter(key=>!sameWorkspaceValue(before?.[key],after?.[key]));
  const organisersChanged=!sameWorkspaceValue(previous?.primaryOrganiser,attribution.primaryOrganiser)||!sameWorkspaceValue(previous?.supportingOrganisers||[],attribution.supportingOrganisers||[]);
  if(organisersChanged)fields.push('organisers');
  if(restoring)fields.push('restoration');
  if(!fields.length)return attribution;
  const history=Array.isArray(previous?.activity)?previous.activity:[];
  const versions=Array.isArray(previous?.versions)?previous.versions:[];
  const snapshot=before&&Object.fromEntries(Object.entries(before).filter(([key])=>['registrations','registeredUnder','teams','assignments','records'].includes(key)));
  const savedVersions=snapshot&&Object.keys(snapshot).length&&new TextEncoder().encode(JSON.stringify(snapshot)).length<=65536?[...versions,{at:new Date(now).toISOString(),editor,plan:snapshot}].slice(-5):versions;
  return {...attribution,versions:savedVersions,activity:[...history,{at:new Date(now).toISOString(),editor,fields:fields.slice(0,30)}].slice(-30)};
 }

function restoreSubmitted(current,submitted,identity,players,plans={},slotKey=null){
 if(!identity?.name||!current||current.occurrenceId!==submitted.occurrenceId||submitted.organiserAssignment)throw Error('Review the current event before restoring.');
 const request=submitted.restoreVersion;
 if(!request||!Number.isSafeInteger(request.index)||typeof request.at!=='string'||current.attribution?.versions?.[request.index]?.at!==request.at||current.attribution?.lastEditedAt!==request.reviewedAt)throw Error('This plan changed. Review it again.');
 const restored=preparePlanRestoration(current,current,request.index);
 const active=new Set(players.filter(p=>p.membershipStatus!=='transferred_out').map(p=>p.id));
 for(const id of Object.keys(restored.registrations||{})){
  const role=restored.registrations[id];
  if(!role||role==='unassigned'||role==='not-participating')continue;
  if(!active.has(id))throw Error('A registered player is no longer available.');
  if(slotKey){
   const [kind,alliance]=JSON.parse(slotKey);
   for(const [key,other] of Object.entries(plans)){
    if(key===slotKey)continue;
    const [otherKind,otherAlliance]=JSON.parse(key);
    if(kind===otherKind&&alliance===otherAlliance&&['combatant','substitute'].includes(other.registrations?.[id])&&['combatant','substitute'].includes(role))throw Error('A player is already registered in another legion.');
   }
  }
 }
 return restored;
}
