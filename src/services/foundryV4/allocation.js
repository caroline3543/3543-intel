// Foundry V4 deterministic team allocation. Documented in docs/foundry-v4/ALLOCATION.md.
//
// Two modes only, no manual weights:
//   priority  Team targets follow the organiser's building priorities (rank-adjusted value, below).
//   equal     Combat teams aim for equal raw troop power and equal head count.
// Power is the integer raw Foundry value as displayed (thousands), summed exactly once per player. A player with no recorded
// power is UNKNOWN, never zero: they are excluded from every sum, counted separately, and placed neutrally (as the median of
// known power) only to decide where they stand in the order. Locks and manual team moves are never changed. Nothing here runs
// on its own: callers ask for a preview and apply it explicitly. Ties break by player id and team order, so the same input
// always gives the same output, whatever order the players arrive in.
import {BUILDING_BY_ID} from './buildings.js';

export const ALLOCATION_MODES = Object.freeze([['priority', 'Building priority'], ['equal', 'Equal power']]);
export const MAX_COMBATANTS = 30;
export const RATIO_TOLERANCE = 0.02;   // teams within 2% of the best fill ratio count as equally good, so teammate affinity can decide
export const SWAP_PASSES = 100;

const hasPower = value => value != null && Number.isFinite(Number(value));
const byId = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
export const sumKnown = (members, power) => members.reduce((sum, id) => sum + (hasPower(power[id]) ? Number(power[id]) : 0), 0);

const median = values => { const sorted = [...values].sort((a, b) => a - b); return sorted.length ? (sorted.length % 2 ? sorted[(sorted.length - 1) / 2] : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2) : 0; };

// Theoretical available points for one building in its own window: the same figure the points sheet uses.
export const buildingValue = id => { const b = BUILDING_BY_ID[id]; return b.pointsPerMinute * b.occupiableMinutes + b.firstControlBonus; };

// Rank-adjusted value. The organiser's rank is authoritative: the list of values is sorted high to low and handed out in rank
// order, so a building ranked above a richer one carries the larger weight. Members of one equal-priority group each get the
// group's average, so equal priority is treated equally.
export function rankedWeights(ranked, groups) {
  const values = ranked.map(row => buildingValue(row.b)).sort((a, b) => b - a);
  const weights = {};
  for (const group of groups) {
    const slice = group.items.map(item => values[item.index]);
    const mean = slice.reduce((sum, value) => sum + value, 0) / slice.length;
    for (const item of group.items) weights[item.b] = mean;
  }
  return weights;
}

// Per-team demand in each phase and the peak across phases. Support never adds demand: it is recorded, not double counted.
export function teamDemand(resolved) {
  const demand = {};
  for (const team of resolved.teams) demand[team] = {opening:0, main:0, peak:0, buildings:{opening:[], main:[]}};
  for (const phase of ['opening', 'main']) {
    const weights = rankedWeights(resolved[phase].ranked, resolved[phase].groups);
    for (const row of resolved[phase].ranked) {
      if (!demand[row.team]) continue;
      demand[row.team][phase] += weights[row.b];
      demand[row.team].buildings[phase].push(row.b);
    }
  }
  for (const team of resolved.teams) demand[team].peak = Math.max(demand[team].opening, demand[team].main);
  return demand;
}

// Largest-remainder apportionment with a floor per team. Deterministic: ties go to the earlier team.
function apportion(total, shares, floors) {
  const keys = Object.keys(shares), result = {};
  const base = keys.reduce((sum, key) => sum + (floors[key] || 0), 0);
  if (base >= total) { for (const key of keys) result[key] = floors[key] || 0; return result; }
  let left = total - base;
  const weight = keys.reduce((sum, key) => sum + shares[key], 0) || keys.length;
  const exact = Object.fromEntries(keys.map(key => [key, ((shares[key] || (weight === keys.length ? 1 : 0)) / weight) * total]));
  for (const key of keys) result[key] = Math.max(floors[key] || 0, Math.floor(exact[key]));
  let used = keys.reduce((sum, key) => sum + result[key], 0);
  while (used > total) { const key = [...keys].reverse().find(k => result[k] > (floors[k] || 0)); if (!key) break; result[key]--; used--; }
  const order = [...keys].sort((a, b) => (exact[b] - Math.floor(exact[b])) - (exact[a] - Math.floor(exact[a])) || keys.indexOf(a) - keys.indexOf(b));
  for (let i = 0; used < total; i++, used++) result[order[i % order.length]]++;
  void left;
  return result;
}

export const ROLE_LABELS = Object.freeze({rally:'Rally/Garrison leader', joiner:'Joiner/Reinforcement', gatherer:'Gatherer', looter:'Looter', burner:'Burner', floater:'Floater', commander:'Battle commander'});
// Pairs that ask a player to do two full-attention jobs at once. A flag, never a block: the organiser can always override.
const CONFLICTS = [['rally', 'gatherer'], ['rally', 'floater'], ['rally', 'joiner'], ['gatherer', 'burner'], ['gatherer', 'floater'], ['commander', 'gatherer'], ['joiner', 'floater'], ['commander', 'joiner']];
export function roleConflicts(roles = []) {
  const set = new Set(roles);
  return CONFLICTS.filter(([a, b]) => set.has(a) && set.has(b)).map(([a, b]) => ({a, b, problem:ROLE_LABELS[a] + ' and ' + ROLE_LABELS[b] + ' at the same time', action:'Choose one role or confirm both'}));
}

// Role recommendations: structural roles from the allocation plus anything the organiser set. Floater and Battle commander need
// evidence or a manual choice, so nobody becomes a floater just because nothing else fits.
export function recommendRoles({teams, leaders, resolved, manualRoles = {}, gatherTeam = resolved.gathering.team, dedicated}) {
  const recommended = {}, add = (id, role) => { recommended[id] = [...new Set([...(recommended[id] || []), role])]; };
  const onTeam = t => Object.entries(teams).filter(([, v]) => v === t).map(([k]) => k).sort();
  const lead = new Set(Object.values(leaders));
  const isDedicated = dedicated ?? (Boolean(gatherTeam) && !resolved.main.ranked.concat(resolved.opening.ranked).some(row => row.team === gatherTeam && row.b !== 'boiler'));
  for (const id of lead) add(id, 'rally');
  if (gatherTeam) for (const id of onTeam(gatherTeam)) if (isDedicated || !lead.has(id)) add(id, 'gatherer');
  for (const t of resolved.teams) { if (isDedicated && t === gatherTeam) continue; for (const id of onTeam(t)) if (!lead.has(id)) add(id, 'joiner'); }
  if (resolved.looting.mode === 'individuals') for (const id of resolved.looting.players) if (teams[id]) add(id, 'looter');
  if (resolved.looting.mode === 'teams') for (const t of resolved.looting.teams) for (const id of onTeam(t)) add(id, 'looter');
  for (const [id, list] of Object.entries(manualRoles)) if (teams[id]) for (const role of list) add(id, role);
  return recommended;
}

// Targets and actuals for the current teams, without moving anyone (what the Teams workspace shows between generations).
export function summarise({players, resolved, mode, teams}) {
  const ids = resolved.teams, power = Object.fromEntries(players.map(p => [p.id, hasPower(p.power) ? Number(p.power) : null]));
  const gatherTeam = resolved.gathering.team;
  const ownsOther = gatherTeam ? resolved.main.ranked.concat(resolved.opening.ranked).some(row => row.team === gatherTeam && row.b !== 'boiler') : false;
  const dedicated = Boolean(gatherTeam) && !ownsOther;
  const combat = ids.filter(t => !(dedicated && t === gatherTeam));
  const demand = teamDemand(resolved);
  const memberIds = t => players.filter(p => teams[p.id] === t).map(p => p.id);
  const actual = Object.fromEntries(ids.map(t => [t, {players:memberIds(t).length, power:sumKnown(memberIds(t), power), unknown:memberIds(t).filter(id => power[id] === null).length}]));
  const pool = players.filter(p => teams[p.id] && !(dedicated && teams[p.id] === gatherTeam));
  const poolPower = pool.reduce((sum, p) => sum + (power[p.id] ?? 0), 0);
  const weight = t => mode === 'equal' ? 1 : demand[t].peak;
  const weightTotal = combat.reduce((sum, t) => sum + weight(t), 0) || combat.length;
  const targets = Object.fromEntries(ids.map(t => [t, combat.includes(t) ? {power:Math.round(poolPower * (weight(t) || (weightTotal === combat.length ? 1 : 0)) / weightTotal), share:(weight(t) || 0) / weightTotal, specialist:false} : {power:null, share:null, specialist:true}]));
  const powers = combat.map(t => actual[t].power);
  return {actual, targets, spread:mode === 'equal' && combat.length > 1 ? Math.max(...powers) - Math.min(...powers) : null, combat, dedicated, gatherTeam};
}

// ---- the allocator -------------------------------------------------------------------------------------------------
// players: [{id, name?, power?: integer|null, languages?:[string]}]; resolved: resolveStrategy(...);
// current: {teams, leaders, locks, manual}; roles: {playerId:[role]}; evidence: {playerId:{gathering:n}} (optional, M5)
export function allocate({players, resolved, mode = 'priority', current = {}, roles = {}, evidence = {}, preferences = {}, onlyUnassigned = false}) {
  const teams = resolved.teams, infeasible = [], explanations = [];
  const roster = [...players].sort(byId);
  const N = roster.length;
  const power = Object.fromEntries(roster.map(p => [p.id, hasPower(p.power) ? Number(p.power) : null]));
  const known = roster.filter(p => power[p.id] !== null).map(p => power[p.id]);
  const neutral = known.length ? median(known) : 0;
  const place = id => power[id] !== null ? power[id] : neutral;           // placement power only: never added to a sum
  const fail = (id, problem, action) => infeasible.push({id, problem, action});
  const empty = () => ({teams:{}, leaders:{}, assignments:{}, targets:{}, actual:{}, spread:null, explanations, infeasible, roles:{}, conflicts:[], demand:{}});
  if (N > MAX_COMBATANTS) { fail('too-many', N + ' combatants is more than the ' + MAX_COMBATANTS + ' a Foundry legion allows.', 'Move players to substitutes'); return empty(); }
  if (N < teams.length) { fail('too-few', 'There are ' + N + ' combatants for ' + teams.length + ' teams.', 'Add players or use fewer teams'); return empty(); }

  const demand = teamDemand(resolved);
  const gatherTeam = resolved.gathering.team;
  const gatherSize = Math.min(resolved.gathering.size, N);
  const ownsOther = gatherTeam ? resolved.main.ranked.concat(resolved.opening.ranked).some(row => row.team === gatherTeam && row.b !== 'boiler') : false;
  const dedicated = Boolean(gatherTeam) && !ownsOther;
  const combat = teams.filter(team => !(dedicated && team === gatherTeam));
  if (dedicated && N - gatherSize < combat.length) fail('gather-size', 'Gathering needs ' + gatherSize + ' players, leaving ' + (N - gatherSize) + ' for ' + combat.length + ' combat teams.', 'Reduce the gathering team size');

  const members = Object.fromEntries(teams.map(team => [team, []]));
  const team = {}, fixed = new Set(), leaders = {};
  const put = (id, to) => { team[id] = to; members[to].push(id); };

  // 1. Protected players keep their team: locks, manual moves, and (when asked) everyone already on a team.
  const lockedTeams = current.locks || {}, manual = current.manual || {};
  for (const p of roster) {
    const was = current.teams?.[p.id];
    const protectedId = lockedTeams[p.id] || manual[p.id] || (onlyUnassigned && was);
    if (!protectedId || !was) continue;
    if (!teams.includes(was)) { fail('locked-removed-' + p.id, (p.name || p.id) + ' is locked to a team that no longer exists.', 'Unlock or move the player'); continue; }
    put(p.id, was); fixed.add(p.id);
  }
  for (const [t, id] of Object.entries(current.leaders || {})) if (team[id] === t) leaders[t] = id;

  // 2. Head-count targets. Shares come from peak demand (priority) or are equal (equal mode).
  const shares = {}, floors = {};
  for (const t of teams) {
    floors[t] = members[t].length;
    shares[t] = mode === 'equal' ? 1 : demand[t].peak;
  }
  let targetCount;
  if (dedicated) {
    const rest = Object.fromEntries(combat.map(t => [t, shares[t]]));
    const restFloors = Object.fromEntries(combat.map(t => [t, floors[t]]));
    const reserved = Math.max(gatherSize, floors[gatherTeam]);
    targetCount = {...apportion(N - reserved, rest, restFloors), [gatherTeam]:reserved};
  } else {
    const minimum = Object.fromEntries(teams.map(t => [t, Math.max(floors[t], t === gatherTeam ? gatherSize : (shares[t] > 0 || mode === 'equal' ? 1 : 0))]));
    targetCount = apportion(N, shares, minimum);
  }
  for (const t of teams) if (members[t].length > targetCount[t]) targetCount[t] = members[t].length;
  const total = teams.reduce((sum, t) => sum + targetCount[t], 0);
  if (total > N) fail('locks-exceed', 'Locked and manual players need more places than there are combatants.', 'Unlock some players');

  const free = () => roster.filter(p => !(p.id in team));
  const capacity = t => targetCount[t] - members[t].length;

  // 3. Gatherers: players flagged Gatherer first, then recorded gathering evidence, then the lowest known power (strong players
  //    are kept for rally and garrison leadership). Unknown power sits at the median.
  if (gatherTeam && capacity(gatherTeam) > 0) {
    const pool = free().sort((a, b) => Number((roles[b.id] || []).includes('gatherer')) - Number((roles[a.id] || []).includes('gatherer'))
      || (evidence[b.id]?.gathering || 0) - (evidence[a.id]?.gathering || 0) || place(a.id) - place(b.id) || byId(a, b));
    for (const p of pool.slice(0, capacity(gatherTeam))) put(p.id, gatherTeam);
  }

  // 4. Leaders: the strongest suitable player leads the highest-demand team. "Suitable" = flagged Rally/Garrison leader first.
  const leaderOrder = [...combat.filter(t => !leaders[t])].sort((a, b) => (mode === 'equal' ? 0 : demand[b].peak - demand[a].peak) || teams.indexOf(a) - teams.indexOf(b));
  const leaderPool = free().sort((a, b) => Number((roles[b.id] || []).includes('rally')) - Number((roles[a.id] || []).includes('rally')) || place(b.id) - place(a.id) || byId(a, b));
  for (const t of leaderOrder) {
    if (capacity(t) <= 0) continue;
    const pick = leaderPool.shift(); if (!pick) break;
    put(pick.id, t); leaders[t] = pick.id;
  }
  if (!dedicated && gatherTeam && !leaders[gatherTeam] && capacity(gatherTeam) > 0 && members[gatherTeam].length) leaders[gatherTeam] = members[gatherTeam].find(id => !(roles[id] || []).includes('gatherer')) || members[gatherTeam][0];

  // 5. Targets for combat power. The pool is everyone not on a dedicated gathering team.
  const combatPlayers = roster.filter(p => !(dedicated && team[p.id] === gatherTeam));
  const poolPower = combatPlayers.reduce((sum, p) => sum + (power[p.id] ?? 0), 0);
  const shareTotal = combat.reduce((sum, t) => sum + (mode === 'equal' ? 1 : demand[t].peak), 0) || combat.length;
  const targetPower = Object.fromEntries(combat.map(t => [t, poolPower * ((mode === 'equal' ? 1 : demand[t].peak) || (shareTotal === combat.length ? 1 : 0)) / shareTotal]));
  const placed = Object.fromEntries(teams.map(t => [t, members[t].reduce((sum, id) => sum + place(id), 0)]));

  // 6. Everyone else, strongest first, to the team furthest below its target. Affinity (teammates, shared language) breaks near-ties.
  const links = [...(preferences.pairs || []), ...(preferences.groups || []).map(g => g.memberIds)].filter(Array.isArray).map(g => new Set(g.map(String)));
  const affinity = (p, t) => members[t].reduce((score, other) => score + (links.some(g => g.has(String(p.id)) && g.has(String(other))) ? 2 : 0)
    + (p.languages?.some(l => roster.find(x => x.id === other)?.languages?.includes(l)) ? 1 : 0), 0);
  const ratio = (t, extra) => targetPower[t] > 0 ? (placed[t] + extra) / targetPower[t] : (members[t].length + 1) / Math.max(1, targetCount[t]);
  for (const p of free().sort((a, b) => place(b.id) - place(a.id) || byId(a, b))) {
    const open = combat.filter(t => capacity(t) > 0);
    const options = open.length ? open : teams.filter(t => capacity(t) > 0);
    if (!options.length) { fail('no-room-' + p.id, (p.name || p.id) + ' has no open place on any team.', 'Review team sizes'); continue; }
    const best = Math.min(...options.map(t => ratio(t, place(p.id))));
    const close = options.filter(t => ratio(t, place(p.id)) <= best * (1 + RATIO_TOLERANCE) + 1e-12);
    close.sort((a, b) => affinity(p, b) - affinity(p, a) || ratio(a, place(p.id)) - ratio(b, place(p.id)) || teams.indexOf(a) - teams.indexOf(b));
    put(p.id, close[0]); placed[close[0]] += place(p.id);
  }

  // 7. Swap improvement between combat teams. Head counts, leaders, protected players and gatherers never move.
  const stuck = new Set([...fixed, ...Object.values(leaders)]);
  const deviation = () => combat.reduce((sum, t) => sum + Math.abs(placed[t] - targetPower[t]), 0);
  for (let pass = 0; pass < SWAP_PASSES; pass++) {
    let best = null, bestDelta = 1e-9, current_ = deviation();
    for (let i = 0; i < combat.length; i++) for (let j = i + 1; j < combat.length; j++) {
      const A = combat[i], B = combat[j];
      for (const a of members[A].filter(id => !stuck.has(id)).sort()) for (const b of members[B].filter(id => !stuck.has(id)).sort()) {
        const delta = place(b) - place(a);
        const next = Math.abs(placed[A] + delta - targetPower[A]) + Math.abs(placed[B] - delta - targetPower[B]) - Math.abs(placed[A] - targetPower[A]) - Math.abs(placed[B] - targetPower[B]);
        if (-next > bestDelta) { best = {A, B, a, b, delta}; bestDelta = -next; }
      }
    }
    void current_;
    if (!best) break;
    members[best.A][members[best.A].indexOf(best.a)] = best.b; members[best.B][members[best.B].indexOf(best.b)] = best.a;
    team[best.a] = best.B; team[best.b] = best.A; placed[best.A] += best.delta; placed[best.B] -= best.delta;
  }

  // 8. Buildings (opening): each team's members are spread over its buildings by rank-adjusted weight, strongest to the top building.
  const openingWeights = rankedWeights(resolved.opening.ranked, resolved.opening.groups);
  const assignments = {};
  for (const t of teams) {
    const owned = resolved.opening.ranked.filter(row => row.team === t);
    if (!owned.length || !members[t].length) continue;
    const counts = apportion(members[t].length, Object.fromEntries(owned.map(row => [row.b, openingWeights[row.b]])), Object.fromEntries(owned.map(row => [row.b, members[t].length >= owned.length ? 1 : 0])));
    const queue = [...members[t]].sort((a, b) => (leaders[t] === a ? -1 : leaders[t] === b ? 1 : 0) || place(b) - place(a) || (a < b ? -1 : 1));
    for (const row of owned) for (let i = 0; i < counts[row.b]; i++) { const id = queue.shift(); if (id) assignments[id] = BUILDING_BY_ID[row.b].name; }
  }

  // Summaries. Actual power is the exact sum of RECORDED values, once per player.
  const actual = Object.fromEntries(teams.map(t => [t, {players:members[t].length, power:sumKnown(members[t], power), unknown:members[t].filter(id => power[id] === null).length}]));
  const targets = Object.fromEntries(teams.map(t => [t, {players:targetCount[t], power:combat.includes(t) ? Math.round(targetPower[t]) : null, specialist:t === gatherTeam && dedicated}]));
  const combatActual = combat.map(t => actual[t].power);
  const spread = mode === 'equal' && combat.length > 1 ? Math.max(...combatActual) - Math.min(...combatActual) : null;

  const recommended = recommendRoles({teams:team, leaders, resolved, manualRoles:roles, gatherTeam, dedicated});
  const conflicts = Object.entries(recommended).flatMap(([id, list]) => roleConflicts(list).map(conflict => ({id, ...conflict})));

  // Explanations of material recommendations.
  const name = id => roster.find(p => p.id === id)?.name || id;
  const fmt = n => Number(n).toLocaleString('en-NZ');
  for (const t of leaderOrder.slice(0, 2)) if (leaders[t] && !fixed.has(leaders[t]))
    explanations.push(t + ' leads ' + demand[t].buildings.opening.slice(0, 2).map(id => BUILDING_BY_ID[id].name).join(' and ') + ', so it received ' + name(leaders[t]) + (power[leaders[t]] !== null ? ' (' + fmt(power[leaders[t]]) + ')' : '') + ' as leader.');
  if (gatherTeam && members[gatherTeam].length) explanations.push(gatherTeam + ' gathers after 15 minutes with ' + members[gatherTeam].length + ' players: flagged gatherers first, then recorded gathering evidence, then the lowest recorded power.');
  const unknownCount = roster.filter(p => power[p.id] === null).length;
  if (unknownCount) explanations.push(unknownCount + ' player' + (unknownCount === 1 ? ' has' : 's have') + ' no recorded power. They are placed neutrally and left out of every total.');
  if (fixed.size) explanations.push(fixed.size + ' locked or manually placed player' + (fixed.size === 1 ? ' stays' : 's stay') + ' where they are.');
  if (mode === 'priority') explanations.push('Targets follow your building priorities and the busiest phase for each team.');
  if (mode === 'equal') explanations.push('Combat teams aim for equal troop power and head count. Gatherers are chosen separately.');

  return {teams:team, leaders, assignments, targets, actual, spread, explanations, infeasible, roles:recommended, conflicts,
    demand:Object.fromEntries(teams.map(t => [t, {opening:Math.round(demand[t].opening), main:Math.round(demand[t].main), peak:Math.round(demand[t].peak)}])),
    mode, dedicatedGathering:dedicated, gatherTeam};
}

// Ranked substitutes for a targeted replacement: closest recorded power first, attendance reliability and preferred roles as
// soft evidence, unknown neutral. Never moves anyone by itself.
export function rankReplacements({out, candidates, power = {}, reliability = {}, roles = {}, neededRole = null}) {
  const target = hasPower(power[out]) ? Number(power[out]) : null;
  return [...candidates].filter(id => id !== out).map(id => {
    const distance = target !== null && hasPower(power[id]) ? Math.abs(Number(power[id]) - target) : null;
    return {id, distance, reliability:reliability[id] ?? null, fitsRole:neededRole ? (roles[id] || []).includes(neededRole) : false};
  }).sort((a, b) => Number(b.fitsRole) - Number(a.fitsRole) || (a.distance === null) - (b.distance === null) || (a.distance ?? 0) - (b.distance ?? 0)
    || (b.reliability ?? -1) - (a.reliability ?? -1) || (a.id < b.id ? -1 : 1));
}
