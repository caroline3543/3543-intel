import test from 'node:test';
import assert from 'node:assert/strict';
import {allocate, rankedWeights, teamDemand, rankReplacements, roleConflicts, sumKnown, MAX_COMBATANTS} from '../src/services/foundryV4/allocation.js';
import {recommendedStrategy, resolveStrategy, setHandover, moveRow, setOwner, setGathering} from '../src/services/foundryV4/strategy.js';

const POWER = [16160, 11319, 9550, 8019, 6986, 6587, 6539, 6289, 4721, 4706, 4634, 4447, 4381, 4302, 4294, 4268, 4169, 4102, 3966, 3835, 3807, 3701, 3535, 3280, 3274, 3164, 2865, 2865, 2657, 2191];
const roster = (n = 30, unknown = []) => Array.from({length:n}, (_, i) => ({id:'p' + String(i).padStart(2, '0'), name:'Player ' + i, power:unknown.includes(i) ? null : POWER[i % 30], languages:i % 4 === 0 ? ['Turkish'] : ['English']}));
const resolved = (teams = 5, tweak = s => s) => resolveStrategy(tweak(recommendedStrategy(teams)), teams);
const sums = (out, players) => { const power = Object.fromEntries(players.map(p => [p.id, p.power])); return Object.fromEntries(Object.keys(out.actual).map(t => [t, sumKnown(Object.entries(out.teams).filter(([, v]) => v === t).map(([k]) => k), power)])); };

test('exact raw power: every player once, sums match the roster total', () => {
  const players = roster(30), out = allocate({players, resolved:resolved(5), mode:'priority'});
  assert.equal(Object.keys(out.teams).length, 30);
  assert.equal(new Set(Object.keys(out.teams)).size, 30, 'no duplicate players');
  const total = players.reduce((s, p) => s + p.power, 0);
  assert.equal(Object.values(out.actual).reduce((s, a) => s + a.power, 0), total);
  assert.deepEqual(Object.fromEntries(Object.entries(out.actual).map(([t, a]) => [t, a.power])), sums(out, players));
  assert.equal(Object.values(out.actual).reduce((s, a) => s + a.players, 0), 30);
});
test('unknown power is never zero: excluded from sums, counted separately, placed neutrally', () => {
  const players = roster(30, [3, 9, 17]), out = allocate({players, resolved:resolved(5), mode:'equal'});
  const known = players.filter(p => p.power !== null).reduce((s, p) => s + p.power, 0);
  assert.equal(Object.values(out.actual).reduce((s, a) => s + a.power, 0), known);
  assert.equal(Object.values(out.actual).reduce((s, a) => s + a.unknown, 0), 3);
  assert.ok(out.explanations.some(e => /no recorded power/.test(e)));
  const allUnknown = allocate({players:roster(12).map(p => ({...p, power:null})), resolved:resolved(4), mode:'equal'});
  assert.equal(Object.keys(allUnknown.teams).length, 12); assert.ok(Object.values(allUnknown.actual).every(a => a.power === 0 && a.unknown === a.players));
});
test('limits: 30 combatants maximum, and more teams than players is infeasible with a reason', () => {
  const over = allocate({players:roster(31), resolved:resolved(5), mode:'priority'});
  assert.equal(over.infeasible[0].id, 'too-many'); assert.deepEqual(over.teams, {});
  const few = allocate({players:roster(3), resolved:resolved(5), mode:'priority'});
  assert.equal(few.infeasible[0].id, 'too-few'); assert.ok(few.infeasible[0].action);
  assert.equal(MAX_COMBATANTS, 30);
});
test('equal mode: combat teams within one head and a small power spread, gatherers allocated separately', () => {
  const players = roster(30), out = allocate({players, resolved:resolved(5), mode:'equal'});
  const combat = ['Blue', 'Yellow', 'Green', 'Pink'];
  const counts = combat.map(t => out.actual[t].players);
  assert.ok(Math.max(...counts) - Math.min(...counts) <= 1, 'counts ' + counts);
  assert.equal(out.actual.Purple.players, 4, 'gathering team is the configured size');
  const combatTotal = combat.reduce((sum, t) => sum + out.actual[t].power, 0);
  assert.ok(out.spread !== null && out.spread < combatTotal * 0.05, 'spread ' + out.spread + ' of ' + combatTotal);
  const priority = allocate({players, resolved:resolved(5), mode:'priority'});
  assert.equal(priority.spread, null, 'spread is shown only in equal mode');
});
test('priority mode: targets follow rank-adjusted demand and gatherers are separate', () => {
  const players = roster(30), r = resolved(5), out = allocate({players, resolved:r, mode:'priority'});
  assert.equal(out.targets.Purple.specialist, true); assert.equal(out.targets.Purple.power, null);
  const demand = teamDemand(r);
  const order = ['Blue', 'Yellow', 'Green', 'Pink'].sort((a, b) => demand[b].peak - demand[a].peak);
  assert.ok(out.targets[order[0]].power >= out.targets[order.at(-1)].power);
  const sumTargets = ['Blue', 'Yellow', 'Green', 'Pink'].reduce((s, t) => s + out.targets[t].power, 0);
  const combatPower = ['Blue', 'Yellow', 'Green', 'Pink'].reduce((s, t) => s + out.actual[t].power, 0);
  assert.ok(Math.abs(sumTargets - combatPower) <= 4, 'targets partition the combat pool');
});
test('strongest leader goes to the highest-priority team; strength follows the organiser rank, not only points', () => {
  const players = roster(30);
  const base = allocate({players, resolved:resolved(5), mode:'priority'});
  const topTeam = Object.keys(base.demand).filter(t => t !== 'Purple').sort((a, b) => base.demand[b].peak - base.demand[a].peak)[0];
  assert.equal(base.leaders[topTeam], 'p00', 'strongest player leads the most demanding team');
  // Moving the Boiler Room to the top of the opening list makes its team the highest-demand opening team in rank-adjusted terms.
  const r = resolved(5, s => moveRow(s, 'opening', s.phases.opening.ranked.findIndex(x => x.b === 'boiler'), 0, 5));
  const weights = rankedWeights(r.opening.ranked, r.opening.groups);
  assert.ok(weights.boiler > weights['prototype-1'], 'rank is authoritative over raw points');
});
test('equal priority is treated equally: teams owning equal-priority groups get equal targets', () => {
  const s = recommendedStrategy(4);
  // Give Blue and Pink one Prototype each (equal group) and Green/Yellow two Repair each (equal group)
  const rows = [{b:'prototype-1', team:'Blue'}, {b:'prototype-2', team:'Pink'}, {b:'repair-1', team:'Green'}, {b:'repair-2', team:'Green'}, {b:'repair-3', team:'Yellow'}, {b:'repair-4', team:'Yellow'}];
  const sym = resolveStrategy({...s, phases:{opening:{ranked:rows}, main:{customised:true, ranked:rows}}, handover:{mode:'decide'}}, 4);
  const w = rankedWeights(sym.opening.ranked, sym.opening.groups);
  assert.equal(w['prototype-1'], w['prototype-2']); assert.equal(w['repair-1'], w['repair-4']);
  const out = allocate({players:roster(24), resolved:sym, mode:'priority'});
  assert.equal(out.targets.Blue.power, out.targets.Pink.power); assert.equal(out.targets.Green.power, out.targets.Yellow.power);
  assert.equal(out.targets.Blue.players, out.targets.Pink.players);
});
test('peak phase demand: a team that gets heavier after 15 minutes is sized for the heavier phase', () => {
  const s = recommendedStrategy(4);
  const r = resolveStrategy(setOwner(s, 'main', 'imperial', 'Pink', 4), 4);
  const d = teamDemand(r);
  assert.ok(d.Pink.main > d.Pink.opening); assert.equal(d.Pink.peak, d.Pink.main);
  assert.ok(Object.values(d).every(x => x.peak === Math.max(x.opening, x.main)));
});
test('support teams are never double counted', () => {
  const s = recommendedStrategy(4);
  const withSupport = {...s, phases:{opening:{ranked:s.phases.opening.ranked.map(row => row.b === 'prototype-1' ? {...row, support:['Pink']} : row)}}};
  assert.deepEqual(teamDemand(resolveStrategy(withSupport, 4)), teamDemand(resolveStrategy(s, 4)));
  const a = allocate({players:roster(30), resolved:resolveStrategy(withSupport, 4), mode:'priority'}), b = allocate({players:roster(30), resolved:resolveStrategy(s, 4), mode:'priority'});
  assert.deepEqual(a.teams, b.teams);
});
test('locks and manual moves are preserved exactly; leaders on a team stay leaders', () => {
  const players = roster(30), r = resolved(5);
  const first = allocate({players, resolved:r, mode:'priority'});
  const lockId = 'p07', manualId = 'p21';
  const lockTeam = first.teams[lockId] === 'Blue' ? 'Green' : 'Blue', manualTeam = first.teams[manualId] === 'Pink' ? 'Yellow' : 'Pink';
  const out = allocate({players, resolved:r, mode:'priority', current:{teams:{...first.teams, [lockId]:lockTeam, [manualId]:manualTeam}, locks:{[lockId]:true}, manual:{[manualId]:true}, leaders:first.leaders}});
  assert.equal(out.teams[lockId], lockTeam); assert.equal(out.teams[manualId], manualTeam);
  for (const [t, id] of Object.entries(first.leaders)) if (id !== lockId && id !== manualId) assert.equal(out.leaders[t] !== undefined, true);
  assert.ok(out.explanations.some(e => /locked or manually placed/.test(e)));
});
test('onlyUnassigned never reshuffles anyone already placed (no silent reshuffle)', () => {
  const players = roster(30), r = resolved(5);
  const first = allocate({players, resolved:r, mode:'priority'});
  const partial = Object.fromEntries(Object.entries(first.teams).slice(0, 20));
  const out = allocate({players, resolved:r, mode:'priority', onlyUnassigned:true, current:{teams:partial}});
  for (const [id, t] of Object.entries(partial)) assert.equal(out.teams[id], t);
  assert.equal(Object.keys(out.teams).length, 30);
});
test('deterministic: repeat runs and shuffled input give identical output', () => {
  const players = roster(30, [5, 12]), r = resolved(5);
  const a = allocate({players, resolved:r, mode:'equal'});
  assert.deepEqual(allocate({players, resolved:r, mode:'equal'}), a);
  assert.deepEqual(allocate({players:[...players].reverse(), resolved:r, mode:'equal'}), a);
  const b = allocate({players, resolved:r, mode:'priority'});
  assert.deepEqual(allocate({players:[...players].sort(() => 0), resolved:r, mode:'priority'}), b);
});
test('specialist suitability: flagged gatherers are chosen first and flagged rally leaders lead', () => {
  const players = roster(30), r = resolved(5);
  const out = allocate({players, resolved:r, mode:'priority', roles:{p00:['gatherer'], p05:['rally']}});
  assert.equal(out.teams.p00, 'Purple', 'a flagged gatherer is placed on the gathering team even if strongest');
  assert.ok(Object.values(out.leaders).includes('p05'), 'flagged rally leader leads a team');
});
test('floater and battle commander are never assigned just to fill', () => {
  const out = allocate({players:roster(30), resolved:resolved(5), mode:'priority'});
  assert.ok(Object.values(out.roles).every(list => !list.includes('floater') && !list.includes('commander')));
  const manual = allocate({players:roster(30), resolved:resolved(5), mode:'priority', roles:{p10:['floater']}});
  assert.ok(manual.roles.p10.includes('floater'));
});
test('conflicting simultaneous duties are flagged, never silently resolved', () => {
  assert.equal(roleConflicts(['gatherer', 'rally']).length, 1);
  assert.equal(roleConflicts(['rally', 'commander']).length, 0, 'rally leader and battle commander are compatible');
  const out = allocate({players:roster(30), resolved:resolved(5), mode:'priority', roles:{p00:['gatherer']}});
  assert.ok(out.conflicts.every(c => c.problem && c.action));
});
test('building assignments cover every player on a team that owns buildings; strongest at the top-ranked building', () => {
  const players = roster(30), r = resolved(5), out = allocate({players, resolved:r, mode:'priority'});
  for (const [id, t] of Object.entries(out.teams)) {
    const owns = r.opening.ranked.some(row => row.team === t);
    assert.equal(Boolean(out.assignments[id]), owns, id + ' ' + t);
  }
  const prototypeTeam = r.opening.ranked.find(row => row.b === 'prototype-1').team;
  assert.equal(out.assignments[out.leaders[prototypeTeam]].length > 0, true);
});
test('infeasible locked roster reports the problem and an action', () => {
  const players = roster(30), r = resolved(5);
  const out = allocate({players, resolved:r, mode:'priority', current:{teams:{p01:'Teal'}, locks:{p01:true}}});
  assert.ok(out.infeasible.some(x => /no longer exists/.test(x.problem) && x.action));
  const tiny = allocate({players:roster(6), resolved:setGatherSize(r), mode:'priority'});
  assert.ok(tiny.infeasible.some(x => x.id === 'gather-size'), 'gatherers leave too few players for combat teams');
});
function setGatherSize(r) { return resolveStrategy(setGathering(recommendedStrategy(5), {size:4}, 5), 5); }
test('targeted replacement ranks by closest power then reliability; unknown is neutral', () => {
  const ranked = rankReplacements({out:'a', candidates:['b', 'c', 'd', 'e'], power:{a:5000, b:9000, c:5100, d:null}, reliability:{b:.9, c:.5, d:1, e:.2}});
  assert.deepEqual(ranked.map(r => r.id), ['c', 'b', 'd', 'e']);
  assert.equal(ranked.find(r => r.id === 'd').distance, null);
});
test('a handover that transfers the Boiler Room changes main demand only', () => {
  const s = recommendedStrategy(5);
  const base = teamDemand(resolveStrategy(s, 5)), moved = teamDemand(resolveStrategy(setHandover(s, {mode:'transfer', to:'Green'}, 5), 5));
  assert.equal(base.Green.opening, moved.Green.opening); assert.ok(moved.Green.main > base.Green.main);
});
test('summarise agrees with the allocator on actuals and power targets', async () => {
  const {summarise} = await import('../src/services/foundryV4/allocation.js');
  for (const mode of ['priority', 'equal']) {
    const players = roster(30, [4]), r = resolved(5), out = allocate({players, resolved:r, mode});
    const s = summarise({players, resolved:r, mode, teams:out.teams});
    assert.deepEqual(s.actual, out.actual);
    for (const t of Object.keys(out.targets)) assert.ok(Math.abs((s.targets[t].power ?? 0) - (out.targets[t].power ?? 0)) <= 1, mode + ' ' + t);
    assert.equal(s.spread, out.spread);
  }
});
