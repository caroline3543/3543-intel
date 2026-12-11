import test from 'node:test';
import assert from 'node:assert/strict';
import {applyImportOperation,importReceipt,inspectImportOperation,newOperationId,validOperationId,IMPORT_RECEIPT_LIMIT} from '../../../src/services/importOperations.js';
import {updateEventPlanner} from '../../../src/services/eventPlanner.js';
import {countRole,fixtureWorkspace,importAction,slotOf} from './importSaverHarness.mjs';

test('operation ids are stable-format and validated', () => {
  assert.ok(validOperationId(newOperationId()));
  for (const bad of [undefined, '', 'short', 'has space in it', 'a'.repeat(65), 7]) assert.equal(validOperationId(bad), false);
});

test('applying an operation twice changes the roster once and records one receipt', () => {
  const workspace = fixtureWorkspace();
  const action = importAction({workspace});
  const first = applyImportOperation(workspace, action);
  assert.equal(first.status, 'applied');
  assert.equal(countRole(first.workspace, 'join'), 30);
  assert.deepEqual(importReceipt(first.workspace, action.operationId), {...importReceipt(first.workspace, action.operationId), powers: 98, roles: 39, legion: 1, alliance: 'HOT', kind: 'foundry'});
  const second = applyImportOperation(first.workspace, action);
  assert.equal(second.status, 'duplicate');
  assert.equal(second.workspace, first.workspace, 'the very same workspace object: nothing was touched');
});

test('updateEventPlanner itself is idempotent for an operation id (every host gets it)', () => {
  const workspace = fixtureWorkspace();
  const action = importAction({workspace});
  const once = updateEventPlanner(workspace, action);
  assert.notEqual(once, workspace);
  assert.equal(updateEventPlanner(once, action), once);
});

test('a rejected import changes nothing and is not recorded as applied', () => {
  const workspace = fixtureWorkspace();
  const action = importAction({workspace});
  const stale = applyImportOperation(workspace, {...action, expectedOccurrenceId: 'other'});
  assert.deepEqual([stale.status, stale.reason], ['rejected', 'event-changed']);
  const wrongRole = applyImportOperation(workspace, {...action, roleChanges: [{...action.roleChanges[0], expectedRole: 'join'}]});
  assert.deepEqual([wrongRole.status, wrongRole.reason], ['rejected', 'roster-changed']);
  assert.equal(importReceipt(wrongRole.workspace, action.operationId), null);
});

test('receipts are pruned to the newest 60', () => {
  let workspace = fixtureWorkspace();
  let current = '';
  for (let i = 0; i < IMPORT_RECEIPT_LIMIT + 5; i++) {
    const role = i % 2 === 0 ? 'join' : 'sub';
    const action = {...importAction({workspace, recognised: 1, combatants: 1, subs: 0}), roleChanges: [{id: 'p0', role, expectedRole: current}], powers: [{id: 'p0', value: 100 + i}]};
    const result = applyImportOperation(workspace, action, Date.UTC(2026, 11, 10, 0, i));
    assert.equal(result.status, 'applied', result.reason + ' at ' + i);
    workspace = result.workspace;
    current = role;
  }
  assert.equal(Object.keys(workspace.foundry.importOperations).length, IMPORT_RECEIPT_LIMIT);
});

test('inspect: receipt, legacy value evidence, and absence', () => {
  const workspace = fixtureWorkspace();
  const action = importAction({workspace});
  assert.equal(inspectImportOperation(workspace, action).state, 'absent');
  const applied = applyImportOperation(workspace, action).workspace;
  assert.deepEqual(inspectImportOperation(applied, action), {state: 'applied', evidence: 'receipt'});
  // A pre-receipt import (no id known to the workspace): the values themselves are the evidence.
  const legacy = {...action, operationId: newOperationId()};
  assert.deepEqual(inspectImportOperation(applied, legacy), {state: 'applied', evidence: 'values'});
});

test('inspect ignores the profile’s last-known power: later events overwrite it', () => {
  const workspace = fixtureWorkspace();
  const action = importAction({workspace});
  let applied = applyImportOperation(workspace, action).workspace;
  // Another event (or another import) moved the profile value; the event's own record is untouched.
  applied = {...applied, players: applied.players.map(p => p.id === 'p0' ? {...p, lastFoundryTroopPower: 42} : p)};
  assert.equal(inspectImportOperation(applied, action).state, 'applied');
  assert.equal(slotOf(applied).powerByPlayer.p0, 1_000_000);
});

test('values changed by someone else after the import still count as saved when the receipt is present', () => {
  const workspace = fixtureWorkspace();
  const action = importAction({workspace});
  let applied = applyImportOperation(workspace, action).workspace;
  const slot = slotOf(applied);
  applied = {...applied, foundry: {...applied.foundry, eventPlans: {...applied.foundry.eventPlans, ['["foundry","HOT",1]']: {...slot, registrations: {...slot.registrations, p1: 'sub'}}}}};
  assert.equal(inspectImportOperation(applied, action).state, 'applied');
});
