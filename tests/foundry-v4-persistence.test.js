import test from 'node:test';
import assert from 'node:assert/strict';
import {updateEventPlanner} from '../src/services/eventPlanner.js';
import {plannerSlotWithPower} from '../src/services/eventPower.js';
import {stampSection} from '../src/services/foundryV4/sections.js';
import {recommendedStrategy} from '../src/services/foundryV4/strategy.js';
import {addNote, empty} from '../src/services/foundryV4/review.js';
import {validateEventPlannerData} from '../roster-site/server/eventPlannerValidation.js';

const slot = {kind:'foundry', alliance:'ARC', legion:1};
const early = Date.parse('2026-11-25T21:00:00Z');
const base = () => ({players:[{id:'a'}, {id:'b'}], foundry:{registrations:{a:'join', b:'join'}, registeredUnder:{a:'ARC', b:'ARC'}, teams:{}, assignments:{}}});
const read = data => plannerSlotWithPower(data.foundry, slot.kind, slot.alliance, slot.legion);
const save = (data, v4) => updateEventPlanner(data, {...slot, plan:{...read(data), v4}}, early);

test('two organisers saving different V4 sections both persist through the reducer', () => {
  let data = base();
  const view = read(data).v4 || {};                                   // both organisers opened the same view
  data = save(data, stampSection(view, 'strategy', recommendedStrategy(4)));
  data = save(data, stampSection(view, 'roles', {a:['floater']}));    // second organiser, stale view, different section
  assert.ok(read(data).v4.strategy, 'strategy kept'); assert.deepEqual(read(data).v4.roles, {a:['floater']});
});
test('same section from the same view: stored version wins, nothing lost silently', () => {
  let data = base();
  const view = read(data).v4 || {};
  data = save(data, stampSection(view, 'allocationMode', 'priority'));
  data = save(data, stampSection(view, 'allocationMode', 'equal'));
  assert.equal(read(data).v4.allocationMode, 'priority');
  const mine = stampSection(read(data).v4, 'allocationMode', 'equal');   // "use mine" after seeing the conflict
  data = save(data, mine);
  assert.equal(read(data).v4.allocationMode, 'equal');
});
test('a planner update from an older client that omits v4 keeps stored V4 data', () => {
  let data = save(base(), stampSection({}, 'roles', {a:['floater']}));
  data = updateEventPlanner(data, {...slot, plan:(({v4, ...rest}) => rest)(read(data))}, early);
  assert.deepEqual(read(data).v4.roles, {a:['floater']});
});
test('review notes from two organisers are both kept', () => {
  let data = base();
  const view = read(data).v4 || {};
  data = save(data, stampSection(view, 'review', addNote(empty(), {text:'one', id:'n1'})));
  data = save(data, stampSection(view, 'review', addNote(empty(), {text:'two', id:'n2'})));
  assert.equal(read(data).v4.review.notes.length, 2);
});
test('a saved plan with V4 data passes server validation and oversize does not', () => {
  const data = save(base(), stampSection({}, 'strategy', recommendedStrategy(4)));
  assert.doesNotThrow(() => validateEventPlannerData(structuredClone(data)));
  const bad = structuredClone(data); const key = Object.keys(bad.foundry.eventPlans)[0];
  bad.foundry.eventPlans[key].v4.battle = {messages:{x:{text:'y'.repeat(9000)}}};
  assert.throws(() => validateEventPlannerData(bad), /messages/);
});
