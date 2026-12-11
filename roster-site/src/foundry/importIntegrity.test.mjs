// End-to-end data simulation of the importer, from screenshot transcription to a persisted roster,
// run against the real planner services. The UI wiring is covered by the browser suite
// (tests/3573-import-reliability-browser.mjs); this file proves the data rules.
import test from 'node:test';
import assert from 'node:assert/strict';
import {analyseRosterImport} from './rosterImportAnalysis.js';
import {rosterPasteHeader} from './parseRosterPaste.js';
import {createScreenshotMatcher, prepareScreenshotImport, proposeScreenshotRegistration} from './screenshotImportPlan.js';
import {EVENT_LIMITS, eventAssignments, plannerKey, plannerSlot, updateEventPlanner} from '../../../src/services/eventPlanner.js';
import {plannerSlotWithPower} from '../../../src/services/eventPower.js';

const H = rosterPasteHeader + '\n';
const names = ['Cute Nacho', 'Alpha', 'Bravo', 'Charlie', 'Delta', 'Echo'];
const people = names.map((name, i) => ({id: 'p' + i, username: name, allianceTag: 'ARC', lastFoundryTroopPower: 7777, lastCanyonClashTroopPower: 7777}));
const history = {old: {kind: 'foundry', alliance: 'ARC', legion: 1, startAt: '2026-11-01T12:00:00Z', role: 'join', result: 'attended'}};

function workspace(kind = 'foundry', {previousPower = {}} = {}) {
  const plan = (legion, patch) => ({...plannerSlot(null, kind, 'ARC', legion), occurrenceId: 'occ-' + legion, ...patch});
  return {
    players: people.map(p => p.id === 'p1' ? {...p, plannerAttendance: history} : p),
    foundry: {eventPlans: {
      [plannerKey(kind, 'ARC', 1)]: plan(1, {registrations: {p1: 'join', p4: 'join'}, registeredUnder: {p1: 'ARC', p4: 'ARC'}, teams: {p1: 'Blue', p4: 'Yellow'}, assignments: {p1: 'Boiler', p4: 'Furnace'}, powerByPlayer: {p1: 5000, ...previousPower}}),
      [plannerKey(kind, 'ARC', 2)]: plan(2, {registrations: {p2: 'join'}, registeredUnder: {p2: 'ARC'}, teams: {p2: 'Green'}, assignments: {p2: 'Mine'}}),
      [plannerKey(kind, 'WAR', 1)]: {...plannerSlot(null, kind, 'WAR', 1), occurrenceId: 'war-1', registrations: {x: 'join'}, registeredUnder: {x: 'WAR'}},
    }},
  };
}

// Mirrors what the Match and Review stages do with the rows the Prepare stage forwards.
// `choices` models the organiser explicitly picking a role in the Match stage (by player name).
function run(text, {kind = 'foundry', legion = 1, state = {}, ws = workspace(kind), choices = {}} = {}) {
  const analysis = analyseRosterImport(H + text, legion, state, {limits: EVENT_LIMITS[kind]});
  const entries = people.map(p => {
    const reading = plannerSlotWithPower(ws.foundry, kind, 'ARC', legion).powerByPlayer?.[p.id];
    return {id: p.id, name: p.username, alliance: 'ARC', hasPower: reading != null, power: reading ?? null};
  });
  const target = plannerSlot(ws.foundry, kind, 'ARC', legion);
  const registered = Object.keys(target.registrations);
  const matcher = createScreenshotMatcher(entries, 'ARC', entries.map(p => p.id), registered);
  const assignments = eventAssignments(ws.foundry, kind);
  const rows = [], unmatched = [];
  for (const row of analysis.forward) {
    const player = matcher(row.name, {fid: row.fid, source: 'paste'}).player;
    if (!player) { unmatched.push(row); continue; }
    const here = target.registrations[player.id];
    const elsewhere = (assignments.get(player.id) ?? []).some(a => a.alliance !== 'ARC' || a.legion !== legion);
    const {proposedRole} = proposeScreenshotRegistration({row, player, here, elsewhere, alliance: 'ARC', edit: choices[player.name] ? {role: choices[player.name], registrationReviewed: true} : {}, mode: 'both'});
    rows.push({id: player.id, name: player.name, alliance: 'ARC', power: row.power, previousPower: player.hasPower ? player.power : null, role: proposedRole});
  }
  const context = {kind, alliance: 'ARC', legion, expectedOccurrenceId: target.occurrenceId};
  const plan = prepareScreenshotImport(ws.foundry, context, rows, 'both');
  const committed = plan.action ? updateEventPlanner(ws, plan.action) : ws;
  return {analysis, rows, unmatched, plan, committed, slot: (w, l = legion, a = 'ARC') => plannerSlot(w.foundry, kind, a, l)};
}

const transcription = [
  'Cute Nacho\t\t1\t',
  'Cute Nacho\t4483\t1\tUnassigned',
  'Alpha\t\t1\t',
  'Bravo\t3100\t1\tCombatant',
  'Charlie\t2800\t1\tSubstitute',
  'Delta\t9000\t1\tCombatant',
  'Echo\tabc\t1\tCombatant',
].join('\n');

test('screenshot transcription to persisted roster: the full Cute Nacho day', () => {
  // 1. Unresolved: the duplicate and the malformed row are held; everything else proceeds.
  const first = run(transcription);
  assert.deepEqual(first.analysis.held.map(h => h.reason).sort(), ['duplicate', 'duplicate', 'malformed']);
  assert.deepEqual(first.rows.map(r => r.name).sort(), ['Alpha', 'Bravo', 'Charlie', 'Delta']);
  assert.equal(first.unmatched.length, 0);

  // 2. The organiser keeps the complete Cute Nacho entry; the malformed Echo row is excluded.
  const dup = first.analysis.exceptions.find(e => e.kind === 'duplicate');
  const bad = first.analysis.exceptions.find(e => e.kind === 'malformed');
  const state = {decisions: {[dup.id]: {action: 'keep-recommended'}}, excluded: {[bad.rowId]: bad.raw}};
  const second = run(transcription, {state, choices: {Bravo: 'join'}});
  assert.equal(second.analysis.summary.needsReview, 0);
  assert.deepEqual(second.analysis.discarded.map(d => d.line).sort(), [2, 8]);
  assert.equal(second.rows.filter(r => r.name === 'Cute Nacho').length, 1);

  // 3. Review: exactly the intended changes, nothing blank.
  assert.equal(second.plan.error, undefined);
  const byName = Object.fromEntries(second.plan.changes.map(c => [c.name, c]));
  assert.equal(byName['Cute Nacho'].power, 4483);
  assert.equal(byName['Alpha'], undefined, 'Alpha has no power and no stated registration: nothing to change');
  assert.equal(byName['Bravo'].destructive, true, 'moving a player between legions is a confirmed, destructive change');

  // 4. Commit, then persist and reload.
  const reloaded = JSON.parse(JSON.stringify(second.committed));
  const l1 = plannerSlotWithPower(reloaded.foundry, 'foundry', 'ARC', 1);
  assert.equal(l1.powerByPlayer.p0, 4483);
  assert.equal(l1.registrations.p0, undefined, 'Unassigned does not register the player');
  assert.equal(l1.registrations.p2, 'join');
  assert.equal(l1.registrations.p3, 'sub');
  assert.equal(l1.powerByPlayer.p4, 9000);
  assert.equal(l1.powerByPlayer.p1, 5000, 'Alpha kept the power already recorded for this event');
  assert.equal(plannerSlotWithPower(reloaded.foundry, 'foundry', 'ARC', 2).registrations.p2, undefined, 'Bravo moved out of legion 2');
});

test('blank imported fields never overwrite event data, and team allocations survive', () => {
  const {committed, plan} = run('Alpha\t\t1\t\nDelta\t\t1\tCombatant');
  const slot = plannerSlotWithPower(committed.foundry, 'foundry', 'ARC', 1);
  assert.equal(slot.powerByPlayer.p1, 5000);
  assert.equal(slot.registrations.p1, 'join');
  assert.equal(slot.teams.p1, 'Blue');
  assert.equal(slot.assignments.p1, 'Boiler');
  assert.equal(slot.teams.p4, 'Yellow', 'staying a combatant keeps the team');
  assert.equal(slot.assignments.p4, 'Furnace');
  assert.equal(plan.changes?.length ?? 0, 0);
});

test('troop power is never carried forward from a previous event or from the profile', () => {
  // A new occurrence starts empty even though the previous one recorded power and the profile has a last-known value.
  const ws = workspace('foundry');
  const key = plannerKey('foundry', 'ARC', 1);
  ws.foundry.eventPlans[key] = {...plannerSlot(null, 'foundry', 'ARC', 1), occurrenceId: 'occ-new', registrations: {p1: 'join'}, registeredUnder: {p1: 'ARC'}};
  const {committed} = run('Alpha\t\t1\tCombatant', {ws});
  const slot = plannerSlotWithPower(committed.foundry, 'foundry', 'ARC', 1);
  assert.equal(slot.powerByPlayer?.p1, undefined);
  assert.notEqual(slot.powerByPlayer?.p1, 0);
  assert.notEqual(slot.powerByPlayer?.p1, 7777);
});

test('a missing power stays missing: it is imported as nothing, never as zero', () => {
  const {plan, committed} = run('Charlie\t\t1\tSubstitute');
  assert.deepEqual(plan.action.powers, []);
  assert.equal(plannerSlotWithPower(committed.foundry, 'foundry', 'ARC', 1).powerByPlayer?.p3, undefined);
});

test('a player registered in the other legion needs a confirmed move, never a silent duplicate', () => {
  // Nothing is proposed automatically for a player who is registered elsewhere.
  assert.equal(run('Bravo\t3100\t1\tCombatant').plan.action?.roleChanges, undefined);
  const {plan, committed} = run('Bravo\t3100\t1\tCombatant', {choices: {Bravo: 'join'}});
  const change = plan.changes.find(c => c.after);
  assert.equal(change.destructive, true);
  assert.deepEqual(plan.action.roleChanges[0].moveFrom, {alliance: 'ARC', legion: 2, role: 'join', occurrenceId: 'occ-2'});
  const ws = workspace();
  const l1 = plannerSlotWithPower(committed.foundry, 'foundry', 'ARC', 1), l2 = plannerSlotWithPower(committed.foundry, 'foundry', 'ARC', 2);
  assert.equal(l1.registrations.p2, 'join');
  assert.equal(l2.registrations.p2, undefined);
  // The same registration pushed without the approved move is refused outright.
  const unconfirmed = {...plan.action, roleChanges: plan.action.roleChanges.map(({moveFrom, ...rest}) => rest)};
  assert.equal(updateEventPlanner(ws, unconfirmed), ws);
});

test('existing attendance records are preserved', () => {
  const {committed} = run('Alpha\t6000\t1\tCombatant\nBravo\t3100\t1\tCombatant', {choices: {Bravo: 'join'}});
  assert.deepEqual(committed.players.find(p => p.id === 'p1').plannerAttendance.old, history.old);
});

test('event and alliance isolation: other alliances, legions and event kinds are untouched', () => {
  const ws = workspace('foundry');
  ws.foundry.eventPlans[plannerKey('canyon', 'ARC', 1)] = {...plannerSlot(null, 'canyon', 'ARC', 1), occurrenceId: 'canyon-1', registrations: {p1: 'sub'}, registeredUnder: {p1: 'ARC'}, powerByPlayer: {p1: 1234}};
  const before = JSON.stringify([plannerSlotWithPower(ws.foundry, 'foundry', 'WAR', 1), plannerSlotWithPower(ws.foundry, 'canyon', 'ARC', 1)]);
  const {committed} = run('Alpha\t6000\t1\tCombatant', {ws});
  assert.equal(JSON.stringify([plannerSlotWithPower(committed.foundry, 'foundry', 'WAR', 1), plannerSlotWithPower(committed.foundry, 'canyon', 'ARC', 1)]), before);
});

test('Canyon Clash imports follow the same rules', () => {
  const ws = workspace('canyon');
  const {analysis, committed, plan} = run('Cute Nacho\t\t1\t\nCute Nacho\t4483\t1\tUnassigned\nAlpha\t\t1\t\nCharlie\t2800\t1\tSubstitute', {kind: 'canyon', ws});
  assert.equal(analysis.summary.needsReview, 1);
  assert.equal(plan.error, undefined);
  assert.equal(plannerSlotWithPower(committed.foundry, 'canyon', 'ARC', 1).registrations.p3, 'sub');
  assert.equal(plannerSlotWithPower(committed.foundry, 'canyon', 'ARC', 1).powerByPlayer.p1, 5000);
});

test('an organiser’s unfinished draft recovers exactly after a reload', () => {
  const first = analyseRosterImport(H + transcription, 1, {}, {limits: EVENT_LIMITS.foundry});
  const dup = first.exceptions.find(e => e.kind === 'duplicate');
  const state = {decisions: {[dup.id]: {action: 'keep-recommended'}}, edits: {'paste:8': {raw: 'Echo\tabc\t1\tCombatant', fields: {name: 'Echo', power: '4,100', legion: '1', registration: 'Combatant'}}}, acknowledged: {}};
  const live = analyseRosterImport(H + transcription, 1, state, {limits: EVENT_LIMITS.foundry});
  const recovered = analyseRosterImport(H + transcription, 1, JSON.parse(JSON.stringify(state)), {limits: EVENT_LIMITS.foundry});
  assert.deepEqual(recovered, live);
  assert.equal(live.summary.needsReview, 0);
  assert.equal(live.forward.find(r => r.name === 'Echo').power, 4100);
});

function roster(combatants, substitutes, existing = {}) {
  const lines = [];
  const ws = {players: [], foundry: {eventPlans: {[plannerKey('foundry', 'ARC', 1)]: {...plannerSlot(null, 'foundry', 'ARC', 1), occurrenceId: 'occ-1', ...existing}}}};
  const add = (prefix, i, role, label) => { const id = prefix + i; ws.players.push({id, username: id, allianceTag: 'ARC'}); lines.push(`${id}\t${1000 + i}\t1\t${label}`); return id; };
  for (let i = 0; i < combatants; i++) add('C', i, 'join', 'Combatant');
  for (let i = 0; i < substitutes; i++) add('S', i, 'sub', 'Substitute');
  return {ws, text: lines.join('\n')};
}
function commit(ws, text) {
  const analysis = analyseRosterImport(H + text, 1, {}, {limits: EVENT_LIMITS.foundry});
  const entries = ws.players.map(p => ({id: p.id, name: p.username, alliance: 'ARC', hasPower: false, power: null}));
  const matcher = createScreenshotMatcher(entries, 'ARC', entries.map(p => p.id), []);
  const rows = analysis.forward.map(row => { const player = matcher(row.name).player; return {id: player.id, name: player.name, alliance: 'ARC', power: row.power, previousPower: null, role: row.registration === 'combatant' ? 'join' : 'sub'}; });
  return {analysis, plan: prepareScreenshotImport(ws.foundry, {kind: 'foundry', alliance: 'ARC', legion: 1, expectedOccurrenceId: 'occ-1'}, rows, 'both')};
}

test('30 combatants and 9 substitutes import cleanly', () => {
  const {ws, text} = roster(30, 9);
  const {analysis, plan} = commit(ws, text);
  assert.equal(analysis.summary.combatants, 30);
  assert.equal(analysis.summary.substitutes, 9);
  assert.deepEqual(analysis.warnings, []);
  assert.equal(plan.error, undefined);
  const slot = plannerSlotWithPower(updateEventPlanner(ws, plan.action).foundry, 'foundry', 'ARC', 1);
  assert.equal(Object.values(slot.registrations).filter(r => r === 'join').length, 30);
  assert.equal(Object.values(slot.registrations).filter(r => r === 'sub').length, 9);
});

test('30 combatants and 10 substitutes fill the legion exactly', () => {
  const {ws, text} = roster(30, 10);
  const {analysis, plan} = commit(ws, text);
  assert.deepEqual(analysis.warnings, []);
  assert.equal(plan.error, undefined);
});

test('an 11th substitute is warned about up front and still refused at the final check', () => {
  const {ws, text} = roster(30, 11);
  const {analysis, plan} = commit(ws, text);
  assert.equal(analysis.warnings.length, 1);
  assert.match(analysis.warnings[0].message, /11 substitutes/);
  assert.match(plan.error, /10 substitute slots/);
});

test('an incomplete roster (a few names, no powers) still imports registrations', () => {
  const {ws, text} = roster(5, 2);
  const noPowers = text.replace(/\t\d+\t/g, '\t\t');
  const {analysis, plan} = commit(ws, noPowers);
  assert.equal(analysis.summary.missingPower, 7);
  assert.equal(plan.action.powers.length, 0);
  assert.equal(plan.action.roleChanges.length, 7);
});
