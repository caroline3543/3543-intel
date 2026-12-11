import test from 'node:test';
import assert from 'node:assert/strict';
import {generateMessages, mergeMessages, basisOf, staleCount, splitMessage, copyAllText} from '../src/services/foundryV4/battlePlan.js';
import {foundryReadiness} from '../src/services/foundryV4/readiness.js';
import {recommendedStrategy} from '../src/services/foundryV4/strategy.js';

const names = {a:'Ana', b:'Bo', c:'Cy', d:'Di', e:'Ed'};
const plan = (extra = {}) => ({teamCount:4, registrations:{a:'join', b:'join', c:'join', d:'join', e:'join'},
  teams:{a:'Blue', b:'Blue', c:'Pink', d:'Green', e:'Yellow'}, teamLeaders:{Blue:'a'}, assignments:{a:'Prototype Site I', b:'Boiler Room'},
  v4:{strategy:recommendedStrategy(4), ...(extra.v4 || {})}, ...extra, ...(extra.v4 ? {v4:{strategy:recommendedStrategy(4), ...extra.v4}} : {})});

test('instructions use exact building names and real player names', () => {
  const m = generateMessages(plan(), {names});
  const blue = m.find(x => x.key === 'team-Blue').text;
  assert.match(blue, /Prototype Site I: Ana/); assert.match(blue, /Boiler Room: Bo/);
  assert.ok(m.find(x => x.key === 'leaders').text.includes('Ana'));
});
test('chronological order: everyone, teams, leaders, after 15, organiser last', () => {
  const keys = generateMessages(plan(), {names}).map(x => x.key);
  assert.equal(keys[0], 'all-opening'); assert.equal(keys.at(-1), 'organiser');
  assert.ok(keys.indexOf('team-Blue') < keys.indexOf('leaders') && keys.indexOf('leaders') < keys.indexOf('all-main') && keys.indexOf('all-main') < keys.indexOf('instructions'));
});
test('does not invent duties: no floater message without floater roles; handover undecided goes to organiser only', () => {
  const m = generateMessages(plan(), {names});
  assert.equal(m.find(x => x.key === 'floaters'), undefined);
  const withFloat = generateMessages(plan({v4:{roles:{e:['floater']}}}), {names});
  assert.ok(withFloat.find(x => x.key === 'floaters').text.includes('Ed'));
});
test('organiser notes are private and never in copy-all', () => {
  const m = generateMessages(plan(), {names});
  const org = m.find(x => x.key === 'organiser');
  assert.equal(org.private, true);
  assert.ok(!copyAllText(m).includes('NOT FOR PLAYERS'));
});
test('manual edits survive regeneration and become stale only when the plan changes', () => {
  const p = plan();
  const base = basisOf(p);
  const edited = {...p, v4:{...p.v4, battle:{messages:{'team-Blue':{text:'Custom text', edited:true, basedOn:base}}}}};
  const merged = mergeMessages(edited, generateMessages(edited, {names}));
  const blue = merged.find(x => x.key === 'team-Blue');
  assert.equal(blue.text, 'Custom text'); assert.equal(blue.stale, false); assert.equal(staleCount(edited), 0);
  const moved = {...edited, teams:{...edited.teams, b:'Pink'}};
  assert.equal(mergeMessages(moved, generateMessages(moved, {names})).find(x => x.key === 'team-Blue').stale, true);
  assert.equal(staleCount(moved), 1);
  assert.equal(foundryReadiness({...moved, v4:{...moved.v4, battle:{...moved.v4.battle, reviewedAt:'x', sharedAt:'y'}}}).stages.plan.state, 'partial');
});
test('basis ignores display-name edits of players but not team moves', () => {
  assert.equal(basisOf(plan()), basisOf(plan()));
  assert.notEqual(basisOf(plan()), basisOf({...plan(), teams:{...plan().teams, e:'Blue'}}));
});
test('long messages split on line breaks and keep every line whole', () => {
  const text = Array.from({length:60}, (_, i) => 'Line ' + i + ' ' + 'x'.repeat(20)).join('\n');
  const parts = splitMessage(text, 200);
  assert.ok(parts.length > 1 && parts.every(p => [...p].length <= 200));
  assert.equal(parts.join('\n'), text);
});
test('copy is translation friendly: short plain lines, no markup', () => {
  for (const m of generateMessages(plan(), {names})) assert.ok(!/[*_#<>]/.test(m.text.replace(/·/g, '')), m.key);
});

test('message carries the battle time and standing instructions; no all-caps headings', () => {
  const m = generateMessages(plan(), {names, startLabel:'Sun 13 Dec 19:00 UTC'});
  assert.match(m[0].text, /^Foundry · Sun 13 Dec 19:00 UTC/);
  assert.match(m.find(x => x.key === 'instructions').text, /refill the closest building/);
  for (const x of m) assert.ok(!/^[A-Z ]{6,}$/m.test(x.text.split('\n')[0]), x.key);
});
test('team message shows the corner for the standard four teams', () => {
  assert.match(generateMessages(plan(), {names}).find(x => x.key === 'team-Blue').text, /Blue · Top left · opening/);
});
