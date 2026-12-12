import test from 'node:test';
import assert from 'node:assert/strict';
import {overviewAlliances} from '../src/services/eventOverview.js';
import {plannerAlliances,plannerKey} from '../src/services/eventPlanner.js';
import {readEventPrefs,saveEventPrefs,resolveAlliance} from '../src/services/eventPreferences.js';

test('state planners show only their own alliances and retain historical plans',()=>{
  const state={localState:true,players:[{allianceTag:'GLR'}],foundry:{eventPlans:{[plannerKey('foundry','OLD',1)]:{}}}};
  assert.deepEqual(overviewAlliances(state),['GLR','OLD']);
  assert.deepEqual(overviewAlliances({localState:true,players:[],eventAlliance:'XYZ'}),['XYZ']);
  assert.deepEqual(plannerAlliances(['GLR','GLR'],false),['GLR']);
  assert.ok(overviewAlliances({players:[]}).includes('ARC'));
});

test('device alliance selection is independent of 3573 and its historical tag names',()=>{
  const db=new Map();
  const storage={getItem:k=>db.get(k),setItem:(k,v)=>db.set(k,v)};
  saveEventPrefs(storage,'device_3739_',{alliance:'RKG'});
  saveEventPrefs(storage,'device_3543_',{alliance:'GLR'});
  assert.equal(readEventPrefs(storage,'device_3739_').alliance,'RKG');
  assert.equal(readEventPrefs(storage,'device_3543_').alliance,'GLR');
  assert.equal(resolveAlliance('RKG',['RKG']).alliance,'RKG');
  assert.equal(readEventPrefs(storage).alliance,'');
});
