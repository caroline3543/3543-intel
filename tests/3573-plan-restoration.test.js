import test from 'node:test';
import assert from 'node:assert/strict';
import {preparePlanRestoration} from '../roster-site/shared/planRestoration.js';
const plan=()=>({occurrenceId:'event-1',registrations:{a:'combatant'},teams:[{id:'new'}],attendance:{a:'attended'},attribution:{activity:[{at:'today'}],versions:[{plan:{registrations:{b:'substitute'},teams:[{id:'old'}]}}]}});
test('restores planning fields without changing attendance, occurrence or attribution',()=>{
 const current=plan(),next=preparePlanRestoration(current,structuredClone(current),0);
 assert.deepEqual(next.registrations,{b:'substitute'});
 assert.deepEqual(next.teams,[{id:'old'}]);
 assert.deepEqual(next.attendance,current.attendance);
 assert.deepEqual(next.attribution,current.attribution);
 assert.equal(next.occurrenceId,current.occurrenceId);
 assert.deepEqual(current.registrations,{a:'combatant'});
});
test('rejects a stale review and missing versions',()=>{
 const current=plan(),reviewed=structuredClone(current);reviewed.teams=[];
 assert.throws(()=>preparePlanRestoration(current,reviewed,0),/changed/);
 assert.throws(()=>preparePlanRestoration(current,current,1),/no longer available/);
});
test('rejects unsupported snapshot fields',()=>{
 const current=plan();current.attribution.versions[0].plan.attendance={};
 assert.throws(()=>preparePlanRestoration(current,current,0),/unsupported/);
});

import {stampEventPlans} from '../roster-site/shared/organiserAttribution.js';
import {createSharedWorkspace, sameSavedContent} from '../roster-site/src/sharedWorkspace.js';
import {sameWorkspaceValue, sharedData} from '../roster-site/shared/workspace.js';
test('server restoration consumes request and confirms saved content',()=>{
 const key=JSON.stringify(['foundry','HOT',1]);
 const current=plan();current.attribution.lastEditedAt='2026-12-01T00:00:00Z';current.attribution.versions[0].at='2026-11-30T00:00:00Z';
 const previous={players:[{id:'a'},{id:'b'}],foundry:{eventPlans:{[key]:current}}};
 const submitted=structuredClone(previous);
 submitted.foundry.eventPlans[key].restoreVersion={index:0,at:current.attribution.versions[0].at,reviewedAt:current.attribution.lastEditedAt};
 const saved=stampEventPlans(previous,submitted,{name:'Editor',actor:'editor'},Date.parse('2026-12-02'));
 assert.equal(saved.foundry.eventPlans[key].restoreVersion,undefined);
 assert.deepEqual(saved.foundry.eventPlans[key].registrations,{b:'substitute'});
 assert.equal(sameSavedContent(saved,submitted),true);
 assert.equal(saved.foundry.eventPlans[key].attribution.versions.length,2);
 assert.ok(saved.foundry.eventPlans[key].attribution.activity.at(-1).fields.includes('restoration'));
 assert.deepEqual(saved.foundry.eventPlans[key].attendance,current.attendance);
 previous.players[1].membershipStatus='transferred_out';
 assert.throws(()=>stampEventPlans(previous,submitted,{name:'Editor',actor:'editor'}),/no longer available/);
});

test('equivalent reordered fields do not cause a false restoration conflict',()=>{
 const current=plan();
 const reviewed=Object.fromEntries(Object.entries(structuredClone(current)).reverse());
 assert.deepEqual(preparePlanRestoration(current,reviewed,0).registrations,{b:'substitute'});
});
test('server rejects restoration after another organiser saves a newer revision',()=>{
 const key=JSON.stringify(['foundry','HOT',1]);
 const current=plan();
 current.attribution.lastEditedAt='2026-12-01T00:00:00Z';
 current.attribution.versions[0].at='2026-11-30T00:00:00Z';
 const previous={players:[{id:'a'},{id:'b'}],foundry:{eventPlans:{[key]:current}}};
 const submitted=structuredClone(previous);
 submitted.foundry.eventPlans[key].restoreVersion={index:0,at:current.attribution.versions[0].at,reviewedAt:current.attribution.lastEditedAt};
 const edited=structuredClone(previous);
 edited.foundry.eventPlans[key].registrations.b='combatant';
 const latest=stampEventPlans(previous,edited,{name:'Other organiser',actor:'other'},Date.parse('2026-12-02'));
 assert.throws(()=>stampEventPlans(latest,submitted,{name:'Editor',actor:'editor'},Date.parse('2026-12-03')));
 assert.equal(latest.foundry.eventPlans[key].registrations.b,'combatant');
});

function recoveryFixture(t, {sameRevision = false} = {}) {
 const key = JSON.stringify(['foundry', 'HOT', 1]);
 const current = plan();
 current.attribution.lastEditedAt = '2026-12-01T00:00:00Z';
 current.attribution.versions[0].at = '2026-11-30T00:00:00Z';
 let data = sharedData({players: [{id: 'a'}, {id: 'b'}], foundry: {eventPlans: {[key]: current}}});
 let revision = 4;
 let beforeRestoreCommit;
 const writes = [];

 function connect(name) {
  let cached;
  const client = createSharedWorkspace({
   initial: {},
   cache: {
    read: async () => cached,
    write: async value => { cached = structuredClone(value); },
   },
   request: async (method, input) => {
    if (method === 'GET') return {data: structuredClone(data), revision};
    if (name === 'Reviewer') await beforeRestoreCommit?.();
    writes.push({name, revision: input.revision});
    if (input.revision !== revision) return {conflict: true, data: structuredClone(data), revision};
    const next = stampEventPlans(data, input.data, {name, actor: name}, Date.parse('2026-12-02'));
    if (sameRevision) return {data: next, revision};
    data = next;
    return {data: structuredClone(data), revision: ++revision};
   },
  });
  t.after(() => client.dispose());
  return {client, cached: () => cached};
 }

 function restore(shared) {
  const inspected = shared.foundry.eventPlans[key];
  if (!sameWorkspaceValue(inspected, current)) return {status: 'conflict'};
  inspected.restoreVersion = {index: 0, at: current.attribution.versions[0].at, reviewedAt: current.attribution.lastEditedAt};
  return {status: 'ready', data: shared};
 }

 async function revise(other) {
  await other.update(workspace => {
   const plan = {...workspace.foundry.eventPlans[key], teams: [{id: 'other-organiser-team'}]};
   return {...workspace, foundry: {...workspace.foundry, eventPlans: {...workspace.foundry.eventPlans, [key]: plan}}};
  });
  await other.sync();
 }

 return {connect, restore, revise, key, writes, shared: () => data,
  race: callback => { beforeRestoreCommit = callback; }};
}

test('restoration only reports success when storage advances the shared revision', async t => {
 for (const sameRevision of [true, false]) {
  const fixture = recoveryFixture(t, {sameRevision});
  const {client, cached} = fixture.connect('Reviewer');
  await client.initialize();

  const result = await client.recoverDraft(fixture.restore);
  const cachedPlan = cached().local.foundry.eventPlans[fixture.key];
  assert.equal(result.status, sameRevision ? 'unconfirmed' : 'saved');
  assert.equal(client.getState().revision, sameRevision ? 4 : 5);
  assert.deepEqual(cachedPlan.registrations, sameRevision ? {a: 'combatant'} : {b: 'substitute'});
  assert.deepEqual(cachedPlan.attendance, {a: 'attended'});
  assert.equal(cachedPlan.restoreVersion, undefined);
 }
});

test('two organisers cannot overwrite a newer edit with a reviewed restoration', async t => {
 for (const saveDuringRestore of [false, true]) {
  const fixture = recoveryFixture(t);
  const {client: reviewer, cached} = fixture.connect('Reviewer');
  const {client: other} = fixture.connect('Other organiser');
  await Promise.all([reviewer.initialize(), other.initialize()]);
  if (saveDuringRestore) fixture.race(() => fixture.revise(other));
  else await fixture.revise(other);

  assert.deepEqual(await reviewer.recoverDraft(fixture.restore), {status: 'conflict'});
  assert.deepEqual(fixture.writes, saveDuringRestore ?
   [{name: 'Other organiser', revision: 4}, {name: 'Reviewer', revision: 4}] :
   [{name: 'Other organiser', revision: 4}]);
  const latest = fixture.shared().foundry.eventPlans[fixture.key];
  assert.deepEqual(latest.teams, [{id: 'other-organiser-team'}]);
  assert.deepEqual(latest.registrations, {a: 'combatant'});
  assert.deepEqual(latest.attendance, {a: 'attended'});
  assert.equal(latest.attribution.lastEditedBy.name, 'Other organiser');
  assert.deepEqual(cached().local.foundry.eventPlans[fixture.key], latest);
 }
});
