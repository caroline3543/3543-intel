// Synthetic State 3573 data for the Foundry V4 preview and tests. Never real players, never real organiser data.
import {plannerKey} from '../../src/services/eventPlanner.js';
import {v3Players} from './v3Fixture.js';

const LANGUAGES = [['English'], ['English'], ['English'], ['English'], ['Turkish'], ['Arabic'], ['English', 'Dutch'], ['Korean'], ['English'], ['Spanish']];
// Raw Foundry troop power as displayed in game (thousands). A few combatants deliberately have none recorded.
const POWER = [16160, 11319, 9550, 8019, 6986, 6587, 6539, 6289, 4721, 4706, 4634, 4447, 4381, 4302, 4294, 4268, 4169, 4102, 3966, 3835, 3807, 3701, 3535, 3280, 3274, 3164, 2865, 2865, 2657, 2191];

export function v4Players() {
  return v3Players().map((player, index) => index < 120 && player.allianceTag === 'HOT' || player.allianceTag === 'HOT'
    ? {...player, languages:LANGUAGES[Number(player.id.split('-')[1]) % LANGUAGES.length]} : player);
}

export function v4Workspace({empty = false, withStrategy = false} = {}) {
  const players = v4Players();
  const key = plannerKey('foundry', 'HOT', 1);
  const combatants = empty ? [] : Array.from({length:30}, (_, i) => 'hot-' + i);
  const subs = empty ? [] : Array.from({length:9}, (_, i) => 'hot-' + (30 + i));
  const registrations = {...Object.fromEntries(combatants.map(id => [id, 'join'])), ...Object.fromEntries(subs.map(id => [id, 'sub']))};
  const powerByPlayer = Object.fromEntries(combatants.slice(0, 27).map((id, i) => [id, POWER[i]]));
  const date = '2026-12-13', time = '19:00';
  const plan = {occurrenceId:key, teamCount:5, registrations, registeredUnder:Object.fromEntries(Object.keys(registrations).map(id => [id, 'HOT'])), teams:{}, assignments:{},
    date, time, powerByPlayer};
  return {players, events:[], customRoles:[], settings:{stateId:'3573'}, foundry:{eventCycles:{}, eventPlans:empty ? {} : {[key]:plan}, eventArchives:{}}, _withStrategy:withStrategy};
}
