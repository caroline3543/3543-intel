import {sharedPower} from '../src/services/eventPower.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {initialise,indexRoster,editBlock,registrationResult,readRows,difficult} from '../roster-site/src/foundry/registrationLines.js';
import {plannerSlot,plannerKey,updateEventPlanner,EVENT_LIMITS} from '../src/services/eventPlanner.js';
const entries=['Little My','Ferjügn','Echo','Echo','별빛','★ Star','A, B','Agent 47',...Array.from({length:45},(_,i)=>'Person'+i)].map((name,i)=>({name,id:'id'+i,matched:true,searchFields:i===0?['Little One']:[]}));
const index=indexRoster(entries);
const draft=()=>initialise(null,{},entries);
function check(text,sub='',original=draft()){
 const d=structuredClone(original);
 d.blocks.join=editBlock(d.blocks.join,text);
 d.blocks.sub=editBlock(d.blocks.sub,sub);
 return registrationResult(d,index,1,EVENT_LIMITS.foundry,()=>[]);
}
test('canonical, accent, alias and Unicode names without power',()=>{
 const result=check('little ONE, 3456\nFERJUGN\n별빛, \n★ Star\nAgent 47');
 assert.equal(result.valid.length,5);
 assert.deepEqual(result.action.powers,[{id:'id0',value:3456}]);
 assert.ok(difficult('ᴹᴿ Tom')&&difficult('Ferjügn')&&difficult('별빛')&&!difficult('Little My'));
});
test('ambiguity, likely spelling, duplicate alias, unknown, role and legion conflicts stay visible',()=>{
 const outcome=check('Echo\nLittle My\nLittle One\nunknown player\nFerjugnn\n별빛\t3456\t2\tCombatant','Little My');
 assert.equal(outcome.issues.length,6);
 assert.equal(outcome.issues[0].choices.length,2);
 assert.equal(outcome.issues[3].issue,'Possible match');
 assert.equal(outcome.valid.length,1);
});
test('explicit IDs survive inserted lines and changing power, never a changed identity',()=>{
 const b={text:'Echo, ',pins:{0:{id:'id3',name:'Echo'}}};
 const shifted=editBlock(editBlock(b,'별빛\nEcho, '),'별빛\nEcho, 4012');
 assert.equal(readRows(shifted,'join',1,index)[1].player.id,'id3');
 assert.deepEqual(editBlock(shifted,'별빛\nLittle My, 4012').pins,{});
});
test('TSV and quoted CSV, commas, em dash and invalid powers',()=>{
 assert.equal(check('Username\tTroop power\tLegion\tRegistration\nLittle My\t3456\t1\tCombatant').valid[0].power,3456);
 assert.equal(check('"A, B","3,456"').valid[0].power,3456);
 assert.equal(check('Little My — 3456').valid[0].power,3456);
 assert.equal(check('Little My, -2').issues.length,1);
});
test('capacity is enforced separately without dropping excess rows',()=>{
 const list=entries.slice(8).map(p=>p.name);
 const result=check(list.slice(0,31).join('\n'),list.slice(31,42).join('\n'));
 assert.deepEqual(result.counts,{join:30,sub:10});
 assert.equal(result.issues.length,2);
});
test('existing registration and integer power round-trip without rewriting unchanged players',()=>{
 const d=initialise(null,{id0:'join',id1:'sub'},entries);
 assert.deepEqual(check('Little My, 3456','Ferjügn, ',d).action.changes,[]);
});
test('new players committed atomically with registration, stale saves do not add them',()=>{
 const key=plannerKey('foundry','ARC',1);
 const slot={...plannerSlot(null,'foundry','ARC',1),registrations:{id0:'join'},registeredUnder:{id0:'ARC'},teams:{id0:'Blue'}};
 const input={players:[{id:'id0',username:'Little My'}],foundry:{eventPlans:{[key]:slot}}};
 const action={kind:'foundry',alliance:'ARC',legion:1,expectedOccurrenceId:slot.occurrenceId,protectStartedRoster:true,expectedRegistrations:slot.registrations,newPlayers:[{id:'reg-new',username:'Luna'}],roleChanges:[{id:'reg-new',role:'join',expectedRole:''}],powers:[{id:'reg-new',value:3456}]};
 const result=updateEventPlanner(input,action);
 assert.equal(result.players.length,2);
 assert.equal(sharedPower(result.foundry,'foundry','ARC',1,result.players).values['reg-new'],3456);
 assert.deepEqual(result.foundry.eventPlans[key].teams,{id0:'Blue'});
 assert.equal(updateEventPlanner(input,{...action,expectedRegistrations:{}}),input);
});
test('same role in another legion needs explicit confirmation',()=>{
 const d=draft();
 d.blocks.join.text='Little My';
 const elsewhere=()=>[{alliance:'ARC',role:'join',legion:2,occurrenceId:'previous'}];
 const evaluate=()=>registrationResult(d,index,1,EVENT_LIMITS.foundry,elsewhere);
 assert.equal(evaluate().issues[0].issue,'Registered elsewhere');
 d.moves.id0=elsewhere()[0];
 assert.deepEqual(evaluate().action.changes[0].moveFrom,d.moves.id0);
});
test('a pasted player ID that contradicts the username requires correction',()=>{
 const result=readRows({text:'Username\tTroop power\tPlayer ID\nLittle My\t3456\t67890',pins:{}},'join',1,indexRoster([{...entries[1],fid:'67890'}]));
 assert.equal(result[0].issue,'Player ID and name do not match');
});
