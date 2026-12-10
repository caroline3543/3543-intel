import test from 'node:test';
import assert from 'node:assert/strict';
import {sharedEditors, conflictEditorName, singleEditor, describeConflict} from '../roster-site/shared/conflictEditor.js';

const plan = ['foundry', 'eventPlans', '["canyon","HOT",1]'];
const field = {path:[...plan, 'powerByPlayer', 'p1'], mine:125, shared:130};

test('names the shared editor from conflicting attribution', () => {
  const conflicts = [field, {path:[...plan, 'attribution', 'lastEditedBy'], shared:{name:'Sarah'}, mine:{name:'Maria'}}];
  const editors = sharedEditors(conflicts);
  assert.equal(conflictEditorName(field, editors), 'Sarah');
  assert.equal(singleEditor(conflicts), 'Sarah');
});

test('accepts attribution conflicts at the object and name level', () => {
  assert.equal(conflictEditorName(field, sharedEditors([field, {path:[...plan, 'attribution'], shared:{lastEditedBy:{name:'Sam'}}}])), 'Sam');
  assert.equal(conflictEditorName(field, sharedEditors([field, {path:[...plan, 'attribution', 'lastEditedBy', 'name'], shared:'Lee'}])), 'Lee');
});

test('without recorded attribution the wording stays neutral', () => {
  const editors = sharedEditors([field]);
  assert.equal(conflictEditorName(field, editors), null);
  assert.equal(singleEditor([field]), null);
});

test('never borrows a name from a different plan', () => {
  const other = ['foundry', 'eventPlans', '["canyon","HOT",2]'];
  const editors = sharedEditors([field, {path:[...other, 'attribution', 'lastEditedBy'], shared:{name:'Sarah'}}]);
  assert.equal(conflictEditorName(field, editors), null);
});

test('blank or malformed names are ignored', () => {
  assert.equal(sharedEditors([{path:[...plan, 'attribution', 'lastEditedBy'], shared:{name:'  '}}]).size, 0);
  assert.equal(sharedEditors([{path:[], shared:{}}, {}]).size, 0);
});

test('two different editors leave the shared button neutral', () => {
  const other = ['foundry', 'eventPlans', '["canyon","HOT",2]'];
  const f2 = {path:[...other, 'x'], mine:1, shared:2};
  const conflicts = [field, f2, {path:[...plan, 'attribution'], shared:{lastEditedBy:{name:'Sarah'}}}, {path:[...other, 'attribution'], shared:{lastEditedBy:{name:'Maria'}}}];
  assert.equal(singleEditor(conflicts), null);
});

test('event plan conflicts read as plain language, not storage paths', () => {
  const data = {players:[{id:'p1', username:'Ann'}]};
  assert.equal(describeConflict({path:[...plan, 'powerByPlayer', 'p1']}, data), 'Canyon Clash · HOT · Legion 1 · Troop power · Ann');
  assert.equal(describeConflict({path:['foundry', 'eventPlans', '["foundry","BAD",2]', 'teams']}, data), 'Foundry · BAD · Legion 2 · Teams');
  assert.equal(describeConflict({path:['foundry', 'eventPlans', 'not json', 'x']}, data), 'Event plan · Plan');
  assert.equal(describeConflict({path:['players']}, data), 'Members');
});
