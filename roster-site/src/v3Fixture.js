// Synthetic State 3573 data for the V3 preview and the multi-organiser simulations. Never real players.
import {plannerKey} from '../../src/services/eventPlanner.js';
import {nextEventDate} from '../../src/services/eventOverview.js';

const DAY = 86_400_000;
const TEAMS = ['Blue', 'Yellow', 'Green', 'Pink'];
export const ALLIANCES = ['ARC', 'HOT', 'BAD', 'WAR', 'LUN'];
const iso = ms => new Date(ms).toISOString();

export function v3Players() {
  return ALLIANCES.flatMap((tag, a) => Array.from({length:60}, (_, index) => ({
    id:tag.toLowerCase() + '-' + index, username:tag + ' ' + ['Northvale', 'Juniper', 'Solace', 'Ember', 'Tides', 'Kite', 'Lumen', 'Cypress', 'Aster', 'Wren', 'Marlow'][index % 11] + ' ' + (index + 1),
    fid:String(357300000 + a * 1000 + index), allianceTag:tag, allianceRank:index < 2 ? 'R4' : 'R3', furnaceLevel:'FC6',
    lastFoundryTroopPower:9_000 - index * 120, lastCanyonClashTroopPower:1_520_000_000 - index * 12_000_000})));
}
const playerIds = (tag, from, count) => Array.from({length:count}, (_, index) => tag.toLowerCase() + '-' + (from + index));

function plan({kind, alliance, legion, occ, cycleId, date, time, combatants = 0, subs = 0, teamed = true, from = 0, review}) {
  const key = plannerKey(kind, alliance, legion), occurrenceId = key + ':' + occ;
  const join = playerIds(alliance, from, combatants), sub = playerIds(alliance, from + combatants, subs);
  const registrations = {...Object.fromEntries(join.map(id => [id, 'join'])), ...Object.fromEntries(sub.map(id => [id, 'sub']))};
  return {key, occurrenceId, plan:{occurrenceId, ...(cycleId ? {cycleId} : {}), ...(date ? {date, time} : {}), teamCount:4, registrations,
    registeredUnder:Object.fromEntries(Object.keys(registrations).map(id => [id, alliance])),
    teams:teamed ? Object.fromEntries(join.map((id, index) => [id, TEAMS[index % 4]])) : {}, assignments:{},
    ...(review ? {review:Object.fromEntries(join.slice(0, review).map(id => [id, ['unconfirmed', 'no-troop-info']]))} : {})}};
}

export function v3Workspace(now = Date.now()) {
  const players = v3Players();
  const D = nextEventDate(now - DAY) || iso(now + 2 * DAY).slice(0, 10);
  const D2 = nextEventDate(Date.parse(D + 'T00:00:00Z')) || D;
  const past = iso(now - 12 * DAY).slice(0, 10);
  const cycles = {
    'cycle:canyon:v3-previous':{id:'cycle:canyon:v3-previous', kind:'canyon', date:past, ordinal:1},
    'cycle:canyon:v3-current':{id:'cycle:canyon:v3-current', kind:'canyon', date:D, ordinal:1},
    'cycle:foundry:v3-current':{id:'cycle:foundry:v3-current', kind:'foundry', date:D2, ordinal:1},
    'cycle:foundry:v3-previous':{id:'cycle:foundry:v3-previous', kind:'foundry', date:past, ordinal:1},
  };
  const current = [
    plan({kind:'canyon', alliance:'HOT', legion:1, occ:'dec', cycleId:'cycle:canyon:v3-current', date:D, time:'14:00', combatants:30, subs:10}),
    plan({kind:'canyon', alliance:'HOT', legion:2, occ:'dec', cycleId:'cycle:canyon:v3-current', combatants:18, teamed:false, from:40}),
    plan({kind:'canyon', alliance:'ARC', legion:1, occ:'dec', cycleId:'cycle:canyon:v3-current', date:D, time:'19:00', combatants:30, subs:6}),
    plan({kind:'canyon', alliance:'BAD', legion:1, occ:'dec', cycleId:'cycle:canyon:v3-current', date:D, time:'14:00', combatants:24, subs:4, review:6}),
    plan({kind:'canyon', alliance:'BAD', legion:2, occ:'dec', cycleId:'cycle:canyon:v3-current', date:D, time:'19:30', combatants:16, subs:0, from:28}),
    plan({kind:'canyon', alliance:'WAR', legion:1, occ:'dec', cycleId:'cycle:canyon:v3-current', combatants:9, teamed:false}),
    plan({kind:'foundry', alliance:'ARC', legion:1, occ:'dec', cycleId:'cycle:foundry:v3-current', date:D2, time:'20:00', combatants:30, subs:10}),
    plan({kind:'foundry', alliance:'HOT', legion:1, occ:'dec', cycleId:'cycle:foundry:v3-current', combatants:12, teamed:false}),
  ];
  // History. HOT Legion 1 Canyon Clash: 24 attended, 6 no-shows (80%), fully recorded. ARC Foundry Legion 1: three still pending.
  const history = [
    {...plan({kind:'canyon', alliance:'HOT', legion:1, occ:'nov', cycleId:'cycle:canyon:v3-previous', date:past, time:'14:00', combatants:30, subs:0}), results:index => index < 24 ? 'attended' : 'no-show'},
    {...plan({kind:'foundry', alliance:'ARC', legion:1, occ:'nov', cycleId:'cycle:foundry:v3-previous', date:past, time:'20:00', combatants:30, subs:0}), results:index => index < 3 ? '' : 'attended'},
  ];
  const eventPlans = {}, eventArchives = {};
  for (const row of current) eventPlans[row.key] = row.plan;
  // HOT L1 + ARC L1 slots of the previous events were archived and replaced above (HOT canyon) / by a clean draft (ARC foundry slot is the current one).
  for (const row of history) {
    const [kind, alliance, legion] = JSON.parse(row.key);
    eventArchives[row.occurrenceId] = {kind, alliance, legion, archivedAt:iso(now - 10 * DAY), reason:'archived', plan:row.plan};
    for (const player of players) {
      const index = Object.keys(row.plan.registrations).indexOf(player.id);
      if (index < 0) continue;
      const startAt = iso(Date.parse(row.plan.date + 'T' + row.plan.time + ':00Z'));
      const result = row.results(index);
      player.plannerAttendance = {...player.plannerAttendance, [row.occurrenceId]:{kind, alliance, legion, role:'join', startAt, result, ...(result ? {markedAt:iso(Date.parse(startAt) + 2 * 3_600_000)} : {})}};
    }
  }
  // Current plans also need scheduled attendance placeholders so a start time creates attendance later.
  for (const row of current) {
    if (!row.plan.date) continue;
    const [kind, alliance, legion] = JSON.parse(row.key);
    const startAt = iso(Date.parse(row.plan.date + 'T' + row.plan.time + ':00Z'));
    for (const player of players) {
      const role = row.plan.registrations[player.id];
      if (!role) continue;
      player.plannerAttendance = {...player.plannerAttendance, [row.occurrenceId]:{kind, alliance, legion, role, startAt, result:'', ...(role === 'sub' ? {calledUp:false} : {})}};
    }
  }
  return {players, events:[], customRoles:[], settings:{stateId:'3573'}, foundry:{eventCycles:cycles, eventPlans, eventArchives}};
}
