// Synthetic Foundry fixture for the V3.3 refinement suites. Blue and Yellow reproduce the numbers in the brief:
// Blue 13,467 + 6,364 + 4,534 + 4,402 + 4,014 + 2,640 = 35,421 and Yellow = 35,306 (difference 115).
// Troop power is recorded through Legion 1 only; the teams are on Legion 2, so the shared record is what is tested.
import {plannerKey,plannerSlot} from '../../src/services/eventPlanner.js';

export const BLUE=[['Kaiba',13467,['English']],['Frankie’s Pet',6364,['English','Spanish']],['Sooner',4534,['English']],['Bahias66²',4402,['Spanish']],['Ignacio Oeste',4014,['Spanish']],['Mike,',2640,['Traditional Chinese']]];
export const YELLOW=[['Northvale',13000,['English']],['Juniper',7000,['English']],['Solace',5500,['Korean']],['Ember',4806,['English']],['Tides',3000,['Polish']],['Kite',2000,['English']]];
export const sum=rows=>rows.reduce((total,row)=>total+row[1],0);
const CODES={English:'en',Spanish:'es','Traditional Chinese':'zh-TW',Korean:'ko',Polish:'pl'};

export function fixture({extra=2,withoutPower=0,teamed=true,start='2099-01-01',legion=2}={}){
  const rows=[...BLUE,...YELLOW];
  const spare=Array.from({length:extra},(_,i)=>['Spare '+(i+1),1000+i,['English']]);
  const all=[...rows,...spare];
  const players=all.map(([username,,languages],i)=>({id:'p'+i,username,fid:String(357300100+i),allianceTag:'ARC',allianceRank:'R3',furnaceLevel:'FC6',
    gameLanguage:CODES[languages[0]],languages}));
  const joinIds=players.slice(0,12).map(p=>p.id);
  const slot=plannerSlot(null,'foundry','ARC',legion);
  slot.teamCount=2;
  slot.registrations=Object.fromEntries(players.map((p,i)=>[p.id,i<12?'join':'sub']));
  slot.registeredUnder=Object.fromEntries(players.map(p=>[p.id,'ARC']));
  if(teamed){slot.teams=Object.fromEntries(joinIds.map((id,i)=>[id,i<6?'Blue':'Yellow']));slot.assignments={}}
  if(start){slot.date=start;slot.time='20:00'}
  const other=plannerSlot(null,'foundry','ARC',legion===2?1:2);
  other.teamCount=2;
  if(start){other.date=start;other.time='20:00'}
  other.powerByPlayer=Object.fromEntries(all.map((r,i)=>[players[i].id,r[1]]).filter((_,i)=>i<12-withoutPower||i>=12));
  return {players,foundry:{eventPlans:{[plannerKey('foundry','ARC',legion)]:slot,[plannerKey('foundry','ARC',legion===2?1:2)]:other}}};
}
