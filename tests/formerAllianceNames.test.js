import test from 'node:test';
import assert from 'node:assert/strict';
import {currentAllianceTag,renameFormerAlliances} from '../src/services/formerAllianceNames.js';
import {plannerKey} from '../src/services/eventPlanner.js';

test('only the renamed alliance changes, whatever its case or spacing',()=>{
  assert.equal(currentAllianceTag('RKG'),'BAD');
  assert.equal(currentAllianceTag(' rkg '),'BAD');
  for(const tag of ['ARC','HOT','BAD','WAR','LUN','',null,undefined])assert.equal(currentAllianceTag(tag),tag);
});

test('nothing to rename returns the very same object',()=>{
  const workspace={players:[{fid:'1001',allianceTag:'ARC'}],talPlan:{teams:[{id:'a',host:'HOT'}]},foundry:{eventPlans:{[plannerKey('canyon','BAD',2)]:{x:1}}}};
  assert.equal(renameFormerAlliances(workspace),workspace);
  assert.equal(renameFormerAlliances(renameFormerAlliances({players:[{allianceTag:'RKG'}]})).players[0].allianceTag,'BAD');
});

test('players, TAL hosts and event plans are relabelled while everything else is untouched',()=>{
  const plan={occurrenceId:'o1',registrations:{p1:'join'},registeredUnder:{p1:'RKG',p2:'ARC'}};
  const workspace={
    players:[{fid:'1001',allianceTag:'RKG',notes:'keep',allianceHistory:[{from:'HOT',to:'RKG'}]},{fid:'1002',allianceTag:'ARC'}],
    events:[{id:'e1',name:'Custom'}],
    talPlan:{teams:[{id:'t1',host:'RKG',members:[{id:'1001'}]},{id:'t2',host:'HOT'}]},
    foundry:{registeredUnder:{p1:'RKG'},eventPlans:{[plannerKey('canyon','RKG',2)]:plan,[plannerKey('canyon','ARC',1)]:{y:2}}},
  };
  const result=renameFormerAlliances(workspace);
  assert.equal(result.players[0].allianceTag,'BAD');
  assert.equal(result.players[0].notes,'keep');
  assert.deepEqual(result.players[0].allianceHistory,[{from:'HOT',to:'RKG'}],'history is a record, not relabelled');
  assert.equal(result.players[1],workspace.players[1]);
  assert.equal(result.events,workspace.events);
  assert.equal(result.talPlan.teams[0].host,'BAD');
  assert.deepEqual(result.talPlan.teams[0].members,[{id:'1001'}]);
  assert.equal(result.talPlan.teams[1],workspace.talPlan.teams[1]);
  assert.deepEqual(result.foundry.registeredUnder,{p1:'BAD'});
  assert.deepEqual(Object.keys(result.foundry.eventPlans).sort(),[plannerKey('canyon','ARC',1),plannerKey('canyon','BAD',2)].sort());
  assert.deepEqual(result.foundry.eventPlans[plannerKey('canyon','BAD',2)],{...plan,registeredUnder:{p1:'BAD',p2:'ARC'}});
  assert.equal(JSON.stringify(workspace).includes('"host":"BAD"'),false,'input is not mutated');
});

test('a plan already stored under the new name is never overwritten',()=>{
  const old={occurrenceId:'old'},current={occurrenceId:'current'};
  const workspace={foundry:{eventPlans:{[plannerKey('canyon','RKG',1)]:old,[plannerKey('canyon','BAD',1)]:current}}};
  const result=renameFormerAlliances(workspace);
  assert.deepEqual(result.foundry.eventPlans[plannerKey('canyon','BAD',1)],current);
  assert.deepEqual(result.foundry.eventPlans[plannerKey('canyon','RKG',1)],old,'kept under the old key, not lost');
});

test('malformed or empty data is passed through safely',()=>{
  for(const value of [null,undefined,{},{players:null,talPlan:null,foundry:null},{foundry:{eventPlans:{'not json':{a:1}}}}])assert.doesNotThrow(()=>renameFormerAlliances(value));
  assert.equal(renameFormerAlliances(null),null);
});
