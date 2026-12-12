// Event-level troop power, shared by both legions of one alliance's event.
//
// One authoritative record per event and player lives in workspace.foundry.eventPower:
//   eventPower[eventKey][playerId] = {value, at}
// The event key is kind | alliance | <event identity>, where the identity is the planner's cycle (or, for planners
// without one, its target date). A planner that was never scheduled and was never restarted (the original
// per-legion slot, occurrenceId === its slot key) is the "legacy" event of that alliance, so existing Legion 1 and
// Legion 2 data meet each other. Any other unscheduled planner is its own isolated event. A different kind, alliance,
// date or cycle is a different key, so power never carries into another event or into a duplicated or recurring one.
//
// Older data kept power per planner in slot.powerByPlayer. That field is still read as a fallback source so no value
// is lost and nobody re-enters anything, but new writes go only to eventPower.
import {planCycleKey} from './eventCycles.js';
import {plannerKey,plannerSlot} from './eventPlanner.js';

const plain=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const validValue=value=>Number.isSafeInteger(value)&&value>=0;
const time=value=>{const t=Date.parse(value);return Number.isFinite(t)?t:null};

function identity(foundry,kind,alliance,legion,plan){
  const cycle=planCycleKey(foundry,kind,plan);
  if(plan.draftGroup)return 'draft:'+plan.draftGroup;
  if(cycle)return cycle;
  if(plan.occurrenceId===plannerKey(kind,alliance,legion))return 'legacy';
  return String(plan.occurrenceId);
}
export const eventPowerKey=(foundry,kind,alliance,legion,plan=plannerSlot(foundry,kind,alliance,legion))=>
  kind+'|'+alliance+'|'+identity(foundry,kind,alliance,legion,plan);

// Both legions' planners that belong to the same event as this one.
function siblings(foundry,kind,alliance,legion){
  const key=eventPowerKey(foundry,kind,alliance,legion);
  return [1,2].map(number=>({legion:number,plan:plannerSlot(foundry,kind,alliance,number)}))
    .filter(item=>eventPowerKey(foundry,kind,alliance,item.legion,item.plan)===key);
}

// Reads the effective power for one planner. `players` is optional and only supplies timestamps for old values.
export function sharedPower(foundry,kind,alliance,legion,players=[]){
  const key=eventPowerKey(foundry,kind,alliance,legion);
  const stored=plain(foundry?.eventPower?.[key])?foundry.eventPower[key]:{};
  const values={},conflicts={};
  const byId=new Map(players.map(player=>[String(player.id),player]));
  const legacy=new Map();
  for(const item of siblings(foundry,kind,alliance,legion)){
    for(const [id,value] of Object.entries(item.plan.powerByPlayer||{})){
      if(!validValue(value))continue;
      const at=byId.get(id)?.plannerPowerReadings?.[item.plan.occurrenceId]?.at??null;
      legacy.set(id,[...(legacy.get(id)||[]),{legion:item.legion,value,at}]);
    }
  }
  for(const [id,entry] of Object.entries(stored))if(plain(entry)&&validValue(entry.value))values[id]=entry.value;
  for(const [id,candidates] of legacy){
    if(id in values)continue;
    const distinct=[...new Set(candidates.map(c=>c.value))];
    if(distinct.length===1){values[id]=distinct[0];continue}
    const stamped=candidates.filter(c=>time(c.at)!==null).sort((a,b)=>time(b.at)-time(a.at));
    if(stamped.length===candidates.length&&time(stamped[0].at)>time(stamped[1].at))values[id]=stamped[0].value;
    else conflicts[id]=candidates.sort((a,b)=>a.legion-b.legion);
  }
  return {key,values,conflicts};
}

// The planner as the interface should see it: shared values in powerByPlayer, conflicts listed separately.
export function withSharedPower(foundry,kind,alliance,legion,plan,players=[]){
  const {values,conflicts}=sharedPower(foundry,kind,alliance,legion,players);
  const {powerByPlayer:_stored,...rest}=plan;
  return {...rest,powerByPlayer:values,...(Object.keys(conflicts).length?{powerConflicts:conflicts}:{})};
}

// Writes rows to the single event record. Returns the new foundry (same object when nothing changed).
export function recordSharedPower(foundry,{kind,alliance,legion,rows,at}){
  const key=eventPowerKey(foundry,kind,alliance,legion);
  const current=plain(foundry?.eventPower?.[key])?foundry.eventPower[key]:{};
  const next={...current};
  for(const row of rows){
    if(!validValue(row.value))continue;
    const id=String(row.id);
    if(next[id]?.value===row.value)continue;
    next[id]={value:row.value,at};
  }
  if(Object.keys(next).length===Object.keys(current).length&&Object.entries(next).every(([id,e])=>current[id]===e))return foundry;
  return {...foundry,eventPower:{...foundry?.eventPower,[key]:next}};
}

// When a planner's event identity changes (for example it gets its date), its values follow it.
// Values already recorded under the new key win; nothing is deleted from the old key.
export function carryEventPower(before,after,{kind,alliance,legion,previousPlan}){
  const from=eventPowerKey(before,kind,alliance,legion,previousPlan);
  const to=eventPowerKey(after,kind,alliance,legion);
  if(from===to)return after;
  const source={...before?.eventPower?.[from]};
  // Anything still only in the old planner's own legacy values moves too.
  for(const [id,value] of Object.entries(previousPlan.powerByPlayer||{}))if(validValue(value)&&!source[id])source[id]={value,at:new Date(0).toISOString()};
  if(!Object.keys(source).length)return after;
  const target={...after?.eventPower?.[to]};
  let changed=false;
  for(const [id,entry] of Object.entries(source))if(!target[id]&&entry?.value!=null){target[id]=entry;changed=true}
  return changed?{...after,eventPower:{...after?.eventPower,[to]:target}}:after;
}

// How unevenly the teams' recorded power is spread: (strongest - weakest) / strongest, or null with fewer than 2 teams.
export function teamSpread(plan,power){
  const totals={};
  for(const [id,team] of Object.entries(plan.teams||{}))totals[team]=(totals[team]||0)+(power[id]||0);
  const list=Object.values(totals);
  if(list.length<2||Math.max(...list)===0)return null;
  return (Math.max(...list)-Math.min(...list))/Math.max(...list);
}
export const MATERIAL_SPREAD_CHANGE=0.05;

// A planner slot with the shared event power in `powerByPlayer`. Use this wherever the interface or a verification
// reads troop power; never write the result back.
export const plannerSlotWithPower=(foundry,kind,alliance,legion,players=[])=>
  withSharedPower(foundry,kind,alliance,legion,plannerSlot(foundry,kind,alliance,legion),players);
