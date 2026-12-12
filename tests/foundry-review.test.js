import test from 'node:test';
import assert from 'node:assert/strict';
import {plannerSlot,plannerKey,updateEventPlanner} from '../src/services/eventPlanner.js';
import {sharedData,mergeWorkspace} from '../roster-site/shared/workspace.js';
import {applyBattlePatches,validateBattle,diffPatches} from '../src/services/foundry/battleOps.js';
import {emptyBattle,applyPreset,strategyForLibrary} from '../src/services/foundry/strategy.js';
import {setRelationship} from '../src/services/foundry/relationships.js';
import {constraintContext} from '../src/services/foundry/constraints.js';
import {allocate} from '../src/services/foundry/solver.js';
import {teamInstructions,changeOnly,planSnapshot} from '../src/services/foundry/instructions.js';
import {readiness} from '../src/services/foundry/plan.js';
const args=['foundry','ARC',1], key=plannerKey(...args);
const plan={...plannerSlot(null,...args),teams:{a:'Blue',b:'Blue'},registrations:{a:'join',b:'join',c:'sub'},registeredUnder:{a:'ARC',b:'ARC',c:'ARC'}};
const ws=(slot)=>sharedData({players:['a','b','c'].map(id=>({id,allianceTag:'ARC'})),foundry:{eventPlans:{[key]:slot}}});
const replace={kind:'foundry',alliance:'ARC',legion:1,expectedOccurrenceId:plan.occurrenceId,teamOp:{type:'replace',id:'replacement-1',expectedRevision:0,leaving:'a',playerId:'c',to:'Blue'}};
test('replacement changes both records or neither, preserves other teams and respects live rules',()=>{
 const before=ws(plan),after=updateEventPlanner(before,replace);
 assert.deepEqual(after.foundry.eventPlans[key].teams,{c:'Blue',b:'Blue'});
 assert.deepEqual(after.foundry.eventPlans[key].registrations,{a:'out',b:'join',c:'join'});
 for(const blocked of [ws({...plan,teamRevision:1}),ws({...plan,teamLocks:{a:true}}),{...before,talTeamPreferences:setRelationship({},'b','c','apart')},after])
   assert.equal(updateEventPlanner(blocked,replace),blocked);
});
test('shared merge accepts independent first edits, rejects two owners for one building',()=>{
 const base=ws(plan);
 const edit=(id,building,team)=>{
   const patches=diffPatches(emptyBattle(),{...emptyBattle(),responsibilities:{opening:{[building]:{state:'assigned',team}}}});
   const {battle}=applyBattlePatches(null,patches,{id,at:id});
   assert.equal(validateBattle(battle),null);
   return ws({...plan,battle});
 };
 const a=edit('one','boiler','Blue'),b=edit('two','repair1','Pink');
 const result=mergeWorkspace(base,a,b);
 assert.deepEqual(result.conflicts,[]);
 assert.equal(Object.keys(result.data.foundry.eventPlans[key].battle.responsibilities.opening).length,2);
 assert.equal(mergeWorkspace(base,a,edit('three','boiler','Pink')).conflicts.length,1);
});
test('selected gathering survives unchanged defence, flags invalid roster, excludes IDs from reusable strategy',()=>{
 const battle=applyPreset(emptyBattle(),'balanced',['Blue','Yellow','Green','Pink']);
 battle.gather={team:'Blue',scope:'players',players:['a']};
 const slot={...plan,battle};
 assert.match(teamInstructions(slot,'Blue',{names:{a:'Ana'}}),/Ana move to Weapon Workshops/);
 const snapshot=planSnapshot(slot);
 battle.gather.players=['c'];
 assert.ok(readiness(slot).items.some(i=>i.id==='gather'));
 assert.match(changeOnly(slot,snapshot),/gather at Weapon Workshops/);
 assert.deepEqual(strategyForLibrary(battle,'Test').battle.gather.players,[]);
});
test('node budget and capacity cannot be overridden by exact sizes',()=>{
 const players=['a','b'].map(id=>({id,power:1})),ctx=constraintContext({},['a','b']);
 const input={players,ctx,teamIds:['Blue','Pink']};
 assert.equal(allocate({...input,nodeLimit:0}).status,'timeout');
 assert.equal(allocate({...input,sizes:{Blue:2},capacity:{Blue:1}}).status,'infeasible');
});
test('independent exhaustive oracle for 64 small rosters with transitive groups, exact sizes, separation and locks',()=>{
 const ids=['a','b','c','d','e','f'],teams=['Blue','Yellow','Pink'];
 const players=ids.map((id,i)=>({id,power:100+i}));
 for(let i=0;i<64;i++){
  const edges=[['a','b','together'],['b','c','together'],['d','e','apart'],['a','f','apart']].filter((_,k)=>i&(1<<k));
  const prefs=edges.reduce((p,e)=>setRelationship(p,...e),{});
  const sizes={Blue:i&16?1:3},locks=i&32?{b:'Blue',d:'Pink'}:{};
  const valid=allocation=>ids.every(id=>teams.includes(allocation[id])&&(!locks[id]||locks[id]===allocation[id])) &&
    ids.filter(id=>allocation[id]==='Blue').length===sizes.Blue &&
    edges.every(([a,b,k])=>(allocation[a]===allocation[b])===(k==='together'));
  let possible=false;
  for(let n=0;n<729&&!possible;n++)possible=valid(Object.fromEntries(ids.map((id,j)=>[id,teams[Math.floor(n/3**j)%3]])));
  const r=allocate({players,teamIds:teams,ctx:constraintContext(prefs,ids),sizes,locks});
  assert.equal(r.status,possible?'ok':'infeasible','case '+i);
  if(possible)assert.ok(valid(r.teams));
 }
});
