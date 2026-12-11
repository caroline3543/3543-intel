// Foundry V4 strategy: building priorities, ownership, phase transition and Boiler Room handover.
// Pure and deterministic. A strategy is stored at plan.v4.strategy and is meant to be edited through the functions below,
// each returning a new object. Nothing here reads player data; allocation (allocation.js) consumes the resolved result.
//
// Stored shape:
//   {version:1,
//    phases:{opening:{ranked:[{b, team, support?:[team]}]}, main?:{ranked:[...], customised:true}},
//    gathering:{size:4, team?:string, approved?:boolean},      // team only used when the Boiler Room is not ranked
//    handover:{mode:'decide'|'transfer'|'defenders'|'abandon', to?:team, defenders?:number},
//    looting:{mode:'decide'|'everyone'|'teams'|'individuals', teams?:[team], players?:[id]},
//    mainConfirmed?:boolean}
// Ranked order is the organiser's strategic priority. A building that is not ranked is ignored: no rank, no team.
import {BUILDINGS, BUILDING_BY_ID, OPENING_IDS, MAIN_NEW_IDS, MAIN_IDS, idsForPhase, buildingName, OPENING_MINUTES} from './buildings.js';

export const TEAM_IDS = Object.freeze(['Blue', 'Yellow', 'Green', 'Pink', 'Purple', 'Teal']);
export const teamIdsFor = count => TEAM_IDS.slice(0, [2, 3, 4, 5, 6].includes(count) ? count : 4);
export const DEFAULT_GATHERING_SIZE = 4;
export const HANDOVER_MODES = Object.freeze([['decide', 'Organiser decides during battle'], ['transfer', 'Transfer to another team'], ['defenders', 'Leave defenders'], ['abandon', 'Abandon']]);
export const LOOTING_MODES = Object.freeze([['decide', 'Decide during battle'], ['everyone', 'Everyone when available'], ['teams', 'Chosen teams'], ['individuals', 'Chosen players']]);

const clone = value => value == null ? value : JSON.parse(JSON.stringify(value));
const value = id => { const item = BUILDING_BY_ID[id]; return item.pointsPerMinute * OPENING_MINUTES + item.firstControlBonus; };
const sameGroup = (left, right) => left && right && BUILDING_BY_ID[left].type === BUILDING_BY_ID[right].type && BUILDING_BY_ID[left].pointsPerMinute === BUILDING_BY_ID[right].pointsPerMinute;

// ---- priority groups ----------------------------------------------------------------------------------------------
// Consecutive buildings of the same type and the same points share a dense rank. Anything between them splits the group,
// and the same type later in the list starts a new rank. Different types never merge, whatever their points.
export function rankGroups(ranked) {
  const groups = [];
  for (const [index, row] of ranked.entries()) {
    const last = groups.at(-1);
    if (last && sameGroup(last.items.at(-1).b, row.b)) last.items.push({...row, index});
    else groups.push({rank:groups.length + 1, items:[{...row, index}]});
  }
  return groups.map(group => ({...group, equal:group.items.length > 1}));
}

// ---- recommended starting strategy --------------------------------------------------------------------------------
// Not proven optimal. Deterministic rule: highest-value buildings first; each goes to the combat team with the least value
// so far (ties: team order). With five or more teams the last team is a dedicated Boiler Room / gathering team.
export function recommendedStrategy(teamCount = 4) {
  const teams = teamIdsFor(teamCount);
  const dedicated = teams.length >= 5 ? teams.at(-1) : null;
  const combat = dedicated ? teams.slice(0, -1) : teams;
  const load = Object.fromEntries(combat.map(team => [team, 0]));
  const order = [...OPENING_IDS].sort((a, b) => value(b) - value(a) || OPENING_IDS.indexOf(a) - OPENING_IDS.indexOf(b));
  const owner = {};
  for (const id of order) {
    if (id === 'boiler' && dedicated) { owner[id] = dedicated; continue; }
    const team = combat.reduce((best, candidate) => load[candidate] < load[best] ? candidate : best, combat[0]);
    owner[id] = team; load[team] += value(id);
  }
  return {version:1, phases:{opening:{ranked:order.map(b => ({b, team:owner[b]}))}}, gathering:{size:DEFAULT_GATHERING_SIZE}, handover:{mode:'decide'}, looting:{mode:'decide'}};
}

// A suggested order is shown, never stored: rows carry no team until the organiser assigns one.
export function suggestedOrder() {
  return [...OPENING_IDS].sort((a, b) => value(b) - value(a) || OPENING_IDS.indexOf(a) - OPENING_IDS.indexOf(b));
}
export const suggestedStrategy = () => ({version:1, phases:{opening:{ranked:suggestedOrder().map(b => ({b, team:null}))}}, gathering:{size:DEFAULT_GATHERING_SIZE}, handover:{mode:'decide'}, looting:{mode:'decide'}});
export const blankStrategy = () => ({version:1, phases:{opening:{ranked:[]}}, gathering:{size:DEFAULT_GATHERING_SIZE}, handover:{mode:'decide'}, looting:{mode:'decide'}});
export const hasTeam = (row, teams) => Boolean(row?.team) && teams.includes(row.team);

// ---- resolving ----------------------------------------------------------------------------------------------------
// Main battle = opening carried forward plus the three new buildings, until the organiser customises it.
function carriedMain(opening) {
  const ranked = clone(opening.ranked);
  for (const id of MAIN_NEW_IDS) {
    const item = BUILDING_BY_ID[id];
    // insert after the last building worth at least as much per minute, so Imperial Foundry leads and 240/min buildings trail
    let at = 0;
    ranked.forEach((row, index) => { if (BUILDING_BY_ID[row.b].pointsPerMinute >= item.pointsPerMinute) at = index + 1; });
    // New buildings start without a team: carrying the opening forward is not a decision about who holds them.
    ranked.splice(at, 0, {b:id, team:null});
  }
  return ranked;
}

export const boilerOwner = strategy => strategy?.phases?.opening?.ranked?.find(row => row.b === 'boiler')?.team || null;

// Smallest main-battle responsibility wins; ties by team order. Used only to PROPOSE a gathering team.
function proposeGatheringTeam(rankedMain, teams) {
  const load = Object.fromEntries(teams.map(team => [team, 0]));
  for (const row of rankedMain) if (row.team) load[row.team] = (load[row.team] || 0) + value(row.b);
  return teams.reduce((best, team) => load[team] < load[best] ? team : best, teams[0]);
}

export function resolveStrategy(strategy, teamCount = 4) {
  const teams = teamIdsFor(teamCount);
  const s = strategy || {phases:{opening:{ranked:[]}}};
  const opening = {ranked:clone(s.phases?.opening?.ranked || [])};
  let main = s.phases?.main?.customised ? {ranked:clone(s.phases.main.ranked || []), customised:true} : {ranked:carriedMain(opening), customised:false};
  const size = Number.isInteger(s.gathering?.size) && s.gathering.size > 0 ? s.gathering.size : DEFAULT_GATHERING_SIZE;
  const boiler = boilerOwner(s);
  const handover = {mode:'decide', ...s.handover};
  let gathering;
  if (boiler) gathering = {team:boiler, size, source:'boiler', approved:true};
  else if (s.gathering?.team && teams.includes(s.gathering.team) && s.gathering.approved) gathering = {team:s.gathering.team, size, source:'organiser', approved:true};
  else gathering = {team:null, size, source:null, approved:false, proposal:main.ranked.length ? proposeGatheringTeam(main.ranked, teams) : null};

  // The handover decides what the Boiler Room does after 15 minutes. It is derived, so it applies to carried and customised main alike.
  const boilerRow = main.ranked.find(row => row.b === 'boiler');
  const handoverNotes = {};
  if (boilerRow && boiler) {
    if (handover.mode === 'abandon') main.ranked = main.ranked.filter(row => row.b !== 'boiler');
    else if (handover.mode === 'transfer' && teams.includes(handover.to) && handover.to !== boiler) boilerRow.team = handover.to;
    else {
      boilerRow.team = boiler;
      if (handover.mode === 'defenders') handoverNotes.defenders = Math.min(Math.max(1, handover.defenders || 1), Math.max(1, size - 1));
      if (handover.mode === 'decide') handoverNotes.decide = true;
    }
  }
  const ignored = phase => idsForPhase(phase).filter(id => !(phase === 'opening' ? opening : main).ranked.some(row => row.b === id));
  const resolved = {teams, opening:{ranked:opening.ranked, ignored:ignored('opening'), groups:rankGroups(opening.ranked)},
    main:{ranked:main.ranked, ignored:ignored('main'), groups:rankGroups(main.ranked), customised:main.customised},
    gathering, handover, handoverNotes, looting:{mode:'decide', teams:[], players:[], ...s.looting}, mainConfirmed:Boolean(s.mainConfirmed || (main.customised && s.teamsConfirmed === undefined))};
  resolved.warnings = strategyWarnings(resolved);
  return resolved;
}

// ---- validation ---------------------------------------------------------------------------------------------------
export function validateStrategy(strategy, teamCount = 4) {
  const errors = [], teams = teamIdsFor(teamCount);
  for (const phase of ['opening', 'main']) {
    const data = strategy?.phases?.[phase];
    if (!data) continue;
    const seen = new Set();
    for (const row of data.ranked || []) {
      if (!idsForPhase(phase).includes(row.b)) errors.push(phase + ': ' + (BUILDING_BY_ID[row.b] ? buildingName(row.b) + ' is not available in this phase' : 'unknown building'));
      if (seen.has(row.b)) errors.push(phase + ': ' + buildingName(row.b) + ' is listed twice');
      seen.add(row.b);
      if (row.team != null && !teams.includes(row.team)) errors.push(phase + ': ' + buildingName(row.b) + ' needs exactly one responsible team');
      const support = row.support || [];
      if (new Set(support).size !== support.length || support.some(team => !teams.includes(team) || team === row.team)) errors.push(phase + ': ' + buildingName(row.b) + ' has invalid support teams');
    }
  }
  return errors;
}

// ---- warnings: always a problem and an action --------------------------------------------------------------------
export function strategyWarnings(resolved) {
  const out = [], push = (id, problem, action, level = 'warn') => out.push({id, problem, action, level, phase:id === 'no-opening' ? 'opening' : 'main'});
  const {main, gathering, handover, handoverNotes, looting} = resolved;
  if (!resolved.opening.ranked.length) push('no-opening', 'No buildings are ranked for the first 15 minutes.', 'Set building priorities');
  if (resolved.opening.ranked.length && !gathering.team && !resolved.opening.ranked.some(row => row.b === 'boiler')) push('no-gathering', 'The Boiler Room is ignored, so no team gathers points after 15 minutes.', gathering.proposal ? 'Approve ' + gathering.proposal + ' as the gathering team or choose another' : 'Choose a gathering team');
  if (handoverNotes.decide) push('handover-decide', 'The Boiler Room handover is left to a decision during battle, so coverage after 15 minutes is uncertain.', 'Choose a handover now or keep it as an intentional decision', 'info');
  if (handover.mode === 'transfer' && boilerOwner({phases:{opening:{ranked:resolved.opening.ranked}}}) && (!handover.to || handover.to === gathering.team || !resolved.teams.includes(handover.to)))
    push('handover-target', 'The Boiler Room transfer has no valid receiving team.', 'Choose a team other than the gathering team');
  if (gathering.team) {
    const alsoOwns = main.ranked.filter(row => row.team === gathering.team && row.b !== 'boiler');
    if (alsoOwns.length) push('gathering-conflict', gathering.team + ' gathers after 15 minutes and also owns ' + alsoOwns.map(row => buildingName(row.b)).join(', ') + '.', 'Review assignments');
    if (resolved.looting.mode === 'teams' && looting.teams.includes(gathering.team)) push('looting-gathering', gathering.team + ' is both gathering and looting.', 'Review assignments', 'info');
  }
  if (handover.mode === 'transfer' && handover.to) {
    const load = main.ranked.filter(row => row.team === handover.to).length;
    if (load >= 3) push('handover-load', handover.to + ' would own ' + load + ' buildings after 15 minutes and receive the Boiler Room.', 'Review assignments');
  }
  for (const team of resolved.teams) {
    const owned = main.ranked.filter(row => row.team === team);
    const supported = owned.filter(row => (row.support || []).length);
    if (owned.length >= 3 && !supported.length && team !== gathering.team) push('workload-' + team, team + ' team may need support: it owns ' + owned.length + ' buildings after 15 minutes.', 'Review assignments');
  }
  const boilerRanked = resolved.opening.ranked.some(row => row.b === 'boiler');
  if (!boilerRanked || handover.mode === 'abandon')
    if (main.ranked.some(row => ['imperial', 'munitions', 'mercenary'].includes(row.b))) push('boiler-needed', 'The points sheet notes the Boiler Room is required for the buildings that open at 15 minutes.', 'Review the Boiler Room plan', 'info');
  return out;
}

// ---- edits (return new strategy objects; never mutate) -----------------------------------------------------------
function ensure(strategy, teamCount) {
  return strategy ? clone(strategy) : blankStrategy();
}
// Editing the main battle for the first time snapshots the carried-forward list so it stops following the opening.
function editable(strategy, phase, teamCount) {
  const next = ensure(strategy, teamCount);
  next.phases ||= {opening:{ranked:[]}};
  if (phase === 'main' && !next.phases.main?.customised) {
    const resolved = resolveStrategy(next, teamCount);
    const ranked = clone(carriedMain(next.phases.opening));
    void resolved;
    next.phases.main = {ranked, customised:true};
  }
  return next;
}
const rows = (strategy, phase) => strategy.phases[phase].ranked;

export function moveRow(strategy, phase, from, to, teamCount = 4) {
  const next = editable(strategy, phase, teamCount), list = rows(next, phase);
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return strategy;
  const [row] = list.splice(from, 1); list.splice(to, 0, row);
  return next;
}
export function setOwner(strategy, phase, building, team, teamCount = 4) {
  if (team !== null && !teamIdsFor(teamCount).includes(team)) return strategy;
  const next = editable(strategy, phase, teamCount), row = rows(next, phase).find(item => item.b === building);
  if (!row || (row.team ?? null) === team) return strategy;
  row.team = team; if (row.support) { row.support = row.support.filter(item => item !== team); if (!row.support.length) delete row.support; }
  return next;
}
export function toggleSupport(strategy, phase, building, team, teamCount = 4) {
  const next = editable(strategy, phase, teamCount), row = rows(next, phase).find(item => item.b === building);
  if (!row || row.team === team || !teamIdsFor(teamCount).includes(team)) return strategy;
  const support = new Set(row.support || []);
  support.has(team) ? support.delete(team) : support.add(team);
  if (support.size) row.support = teamIdsFor(teamCount).filter(item => support.has(item)); else delete row.support;
  return next;
}
// Ignoring removes the building from the list, so it has neither rank nor team.
export function ignoreBuilding(strategy, phase, building, teamCount = 4) {
  const next = editable(strategy, phase, teamCount), list = rows(next, phase), index = list.findIndex(row => row.b === building);
  if (index < 0 || (phase === 'opening' && list.length === 1)) return strategy; // the opening list cannot be emptied
  list.splice(index, 1);
  return next;
}
export function includeBuilding(strategy, phase, building, team = null, teamCount = 4) {
  if (!idsForPhase(phase).includes(building) || (team !== null && !teamIdsFor(teamCount).includes(team))) return strategy;
  const next = editable(strategy, phase, teamCount), list = rows(next, phase);
  if (list.some(row => row.b === building)) return strategy;
  list.push({b:building, team});
  return next;
}
export const setGathering = (strategy, patch, teamCount = 4) => ({...ensure(strategy, teamCount), gathering:{...ensure(strategy, teamCount).gathering, ...patch}});
export const setHandover = (strategy, handover, teamCount = 4) => ({...ensure(strategy, teamCount), handover:{...handover}});
export const setLooting = (strategy, looting, teamCount = 4) => ({...ensure(strategy, teamCount), looting:{...looting}});
export const confirmMain = (strategy, teamCount = 4) => ({...ensure(strategy, teamCount), mainConfirmed:true});
// "Use the opening plan as it is" keeps carrying forward but records that the organiser looked at the main battle.
export function setTeamCount(strategy, newCount) {
  const next = ensure(strategy, newCount), teams = teamIdsFor(newCount);
  for (const phase of ['opening', 'main']) {
    for (const row of next.phases[phase]?.ranked || []) {
      if (row.team && !teams.includes(row.team)) row.team = null;
      if (row.support) { row.support = row.support.filter(team => teams.includes(team) && team !== row.team); if (!row.support.length) delete row.support; }
    }
  }
  if (next.handover?.to && !teams.includes(next.handover.to)) next.handover = {mode:'decide'};
  if (next.gathering?.team && !teams.includes(next.gathering.team)) delete next.gathering.team;
  return next;
}


// ---- explicit decisions ---------------------------------------------------------------------------------------------
export const confirmTeams = (strategy, teamCount = 4) => ({...ensure(strategy, teamCount), teamsConfirmed:true, confirmedTeamCount:teamCount});
// A confirmation belongs to the team count it was given for: changing the count asks for a new confirmation.
export const teamsConfirmed = (strategy, teamCount) => Boolean(strategy && (strategy.teamsConfirmed === true
  ? strategy.confirmedTeamCount === undefined || teamCount === undefined || strategy.confirmedTeamCount === teamCount
  // A strategy saved before teams were confirmed explicitly already has teams assigned: keep it as the organiser left it.
  : strategy.teamsConfirmed === undefined && (strategy.phases?.opening?.ranked || []).some(row => row.team)));

// Fill only the buildings that have no team, from the deterministic suggestion. Applied on request, never silently.
export function applySuggestedAssignments(strategy, phase, teamCount = 4) {
  const teams = teamIdsFor(teamCount), next = editable(strategy, phase, teamCount), list = rows(next, phase);
  if (!list.some(row => !hasTeam(row, teams))) return strategy;
  if (phase === 'opening') {
    const owners = Object.fromEntries(recommendedStrategy(teamCount).phases.opening.ranked.map(row => [row.b, row.team]));
    for (const row of list) if (!hasTeam(row, teams)) row.team = owners[row.b] || teams[0];
  } else {
    const gatherer = list.find(row => row.b === 'boiler')?.team || null;
    const pool = teams.filter(team => team !== gatherer).length ? teams.filter(team => team !== gatherer) : teams;
    const load = Object.fromEntries(teams.map(team => [team, 0]));
    for (const row of list) if (hasTeam(row, teams)) load[row.team] += value(row.b);
    for (const row of list) if (!hasTeam(row, teams)) {
      const owner = pool.reduce((best, team) => load[team] < load[best] ? team : best, pool[0]);
      row.team = owner; load[owner] += value(row.b);
    }
  }
  return next;
}

// Which workflow steps rest on confirmed decisions. Nothing here counts a suggestion or a default.
export const STRATEGY_STEPS = Object.freeze([['teams', 'Teams'], ['rank', 'Priorities'], ['assign', 'Assign'], ['main', 'Main battle']]);
export function strategySteps(strategy, teamCount = 4) {
  const teams = teamIdsFor(teamCount), stored = strategy || null;
  const resolved = resolveStrategy(stored, teamCount);
  const opening = resolved.opening.ranked, main = resolved.main.ranked;
  const teamsDone = teamsConfirmed(stored, teamCount);
  const rankDone = teamsDone && opening.length > 0;
  const openingMissing = opening.filter(row => !hasTeam(row, teams)).length;
  const assignDone = rankDone && openingMissing === 0;
  const mainMissing = main.filter(row => !hasTeam(row, teams)).length;
  const mainDone = assignDone && resolved.mainConfirmed && mainMissing === 0;
  const done = {teams:teamsDone, rank:rankDone, assign:assignDone, main:mainDone};
  const current = STRATEGY_STEPS.map(([id]) => id).find(id => !done[id]) || 'done';
  return {done, current, openingMissing, mainMissing, openingTotal:opening.length, mainTotal:main.length, complete:current === 'done', started:Boolean(stored)};
}

// Which team owns which buildings in a phase: {Blue:['prototype-1',...]}.
export function ownership(resolved, phase) {
  const out = Object.fromEntries(resolved.teams.map(team => [team, []]));
  for (const row of resolved[phase].ranked) if (row.team) out[row.team]?.push(row.b);
  return out;
}
export const allBuildingsFor = phase => (phase === 'opening' ? OPENING_IDS : MAIN_IDS).map(id => BUILDING_BY_ID[id]);
export {BUILDINGS};
