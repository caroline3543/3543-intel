import assert from 'node:assert/strict';
import {test} from 'node:test';
import {copyPlannerText} from '../roster-site/src/planner/copyPlannerText.js';
import {createPlannerUndo} from '../roster-site/src/planner/plannerUndo.js';
import {plannerKey,updateEventPlanner} from '../src/services/eventPlanner.js';

test('planner copy preserves exact text and confirms only a successful clipboard write',async()=>{
  const text='ARC · Legion 1\n새봄\n\nSubstitutes';
  const captured=[];
  assert.equal(await copyPlannerText(text,{writeText:async value=>captured.push(value)}),true);
  assert.deepEqual(captured,[text]);
  assert.equal(await copyPlannerText(text,{writeText:async()=>{throw Error('Denied');}}),false);
  assert.equal(await copyPlannerText('',{writeText:async()=>assert.fail('Empty template should not be copied')}),false);
});

test('planner undo restores the previous assignment and preserves server attribution',()=>{
  const kind='foundry',alliance='ARC',legion=1;
  const key=plannerKey(kind,alliance,legion);
  const before={occurrenceId:key,registrations:{p:'join'},registeredUnder:{p:alliance},teams:{p:'Blue'},assignments:{p:'Repair Facility I'}};
  const after={...before,teams:{p:'Pink'},assignments:{p:'Repair Facility II'}};
  const undo=createPlannerUndo(before,after);
  const attribution={updatedBy:'example'};
  const state={players:[{id:'p'}],foundry:{eventPlans:{[key]:{...after,attribution}}}};
  const action={kind,alliance,legion,expectedOccurrenceId:key,undo};
  assert.deepEqual(updateEventPlanner(state,action).foundry.eventPlans[key],{...before,attribution});
  for(const newState of [{...after,teamLocks:{p:true}},{...after,teams:{p:'Green'}},{...after,occurrenceId:key+':new'}]){
    const changed={...state,foundry:{eventPlans:{[key]:newState}}};
    assert.equal(updateEventPlanner(changed,action),changed);
  }
});
