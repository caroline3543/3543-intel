// Foundry programme R06/R07/R12: one authoritative battle plan (`slot.battle`) for strategy, map, timeline and
// instructions. Teams and players stay in the existing slot fields; the battle record holds intent and
// responsibilities only, keyed by stable team ids.
//
// battle = {version, mode, assist, preset, priorities:[[buildingId]], roles:{team}, strength:{team}, sizes:{team},
//   responsibilities:{phaseId:{buildingId:{state, team?}}}, gather:{team, scope, players, handover:{buildingId:choice}}|null,
//   acknowledged:{key:fingerprint}, templates:{role:text}, notes:[{at,by,text}], shared:{fingerprint,at,by,snapshot}}
// States: assigned · unassigned (needs review) · undefended (intentional) · decide (decide in battle) · closed (not yet open).
import {BUILDINGS, BUILDING, PHASES, distance, relativeDistance, isOpen, theoreticalPoints} from './battlefield.js';

export const STATES = Object.freeze({
  assigned: 'Assigned', unassigned: 'Needs review', undefended: 'Leave undefended', decide: 'Decide in battle', closed: 'Not yet open',
});
export const ROLES = Object.freeze({building: 'Building defence', gathering: 'Gathering', looting: 'Looting'});
export const PRESETS = Object.freeze({
  usual: {label: 'Usual four-team plan', description: 'Blue and Yellow share Imperial Foundry; each team holds its own side of the map.', teams: 4},
  balanced: {label: 'Balanced control', description: 'Cover every open building with nearby teams.'},
  'high-value': {label: 'High-value buildings', description: 'Prioritise Imperial Foundry and Prototype Sites; decide lower-value buildings in battle.'},
  gathering: {label: 'Gathering support', description: 'One team defends early, then gathers at Weapon Workshops after 30 minutes.'},
  custom: {label: 'Custom', description: 'Set your own priorities.'},
});
const ids = list => list.map(b => b.id);
const PRIORITY_PRESETS = {
  usual: [['imperial', 'proto1', 'proto2'], ['repair1', 'repair2', 'repair3', 'repair4'], ['boiler', 'transit', 'mercenary', 'munitions']],
  balanced: [['imperial', 'proto1', 'proto2'], ['repair1', 'repair2', 'repair3', 'repair4'], ['boiler', 'transit', 'mercenary', 'munitions']],
  'high-value': [['imperial'], ['proto1', 'proto2'], ['repair1', 'repair2', 'repair3', 'repair4'], ['boiler', 'transit', 'mercenary', 'munitions']],
  gathering: [['imperial', 'proto1', 'proto2'], ['repair1', 'repair2', 'repair3', 'repair4'], ['boiler', 'transit', 'mercenary', 'munitions']],
  custom: [ids(BUILDINGS)],
};

// The alliance's usual four-team layout (building teams in order: Blue, Yellow, Green, Pink). Blue and Yellow share
// Imperial Foundry. Each entry: building → [team position, ...shared team positions].
const USUAL_LAYOUT = {boiler: [0], proto1: [0], imperial: [0, 1], proto2: [1], transit: [1],
  repair1: [2], repair3: [2], munitions: [2], repair4: [3], repair2: [3], mercenary: [3]};
export const presetAvailable = (preset, buildingCount) => !PRESETS[preset]?.teams || PRESETS[preset].teams === buildingCount;
export const defaultPreset = buildingCount => buildingCount === 4 ? 'usual' : 'balanced';
// Every team that holds an assigned row (the lead team first, then teams sharing it).
export const holders = row => row?.state === 'assigned' ? [row.team, ...(row.shared || [])] : [];
function usualResponsibilities(teams) {
  if (teams.length !== 4) return null;
  const out = {};
  for (const phase of PHASES) {
    out[phase.id] = {};
    for (const b of BUILDINGS) {
      if (b.open !== phase.start || !USUAL_LAYOUT[b.id]) continue;
      const [lead, ...rest] = USUAL_LAYOUT[b.id].map(i => teams[i]);
      out[phase.id][b.id] = rest.length ? {state: 'assigned', team: lead, shared: rest} : {state: 'assigned', team: lead};
    }
  }
  return out;
}

export function emptyBattle() {
  return {version: 1, mode: 'simple', assist: 'guided', preset: null, priorities: [], roles: {}, strength: {},
    responsibilities: {}, gather: null, acknowledged: {}, templates: {}, notes: []};
}
// Team roles have one source of truth: the deployed team identity (teamMeta.role: standard · gather · loot).
const ROLE_FROM_META = {gather: 'gathering', loot: 'looting'};
export const META_ROLE = {building: 'standard', gathering: 'gather', looting: 'loot'};
export const rolesFromSlot = slot => Object.fromEntries(Object.entries(slot?.teamMeta || {}).filter(([, m]) => ROLE_FROM_META[m?.role]).map(([t, m]) => [t, ROLE_FROM_META[m.role]]));
export const battleOf = slot => ({...emptyBattle(), ...(slot?.battle || {}), roles: rolesFromSlot(slot)});

export const priorityRank = (battle, buildingId) => {
  const groups = battle.priorities?.length ? battle.priorities : PRIORITY_PRESETS.custom;
  const index = groups.findIndex(g => g.includes(buildingId));
  return index < 0 ? groups.length : index;
};

// Teams that defend buildings (gathering/looting/floater teams are opt-in and never inferred from names).
export const buildingTeams = (battle, teamIds) => teamIds.filter(t => !battle.roles?.[t] || battle.roles[t] === 'building');

// Suggested, editable responsibilities: priority first, then geography, then workload. Deterministic.
export function suggestResponsibilities(battle, teamIds) {
  const teams = buildingTeams(battle, teamIds);
  const out = {};
  if (!teams.length) return out;
  if ((battle.preset || defaultPreset(teams.length)) === 'usual' && !battle.gather) { const usual = usualResponsibilities(teams); if (usual) return usual; }
  const anchor = {}, load = Object.fromEntries(teams.map(t => [t, 0]));
  const held = Object.fromEntries(teams.map(t => [t, []]));
  const order = [...BUILDINGS].sort((a, b) => a.open - b.open || priorityRank(battle, a.id) - priorityRank(battle, b.id) || b.perMinute - a.perMinute || a.id.localeCompare(b.id));
  const skipLowest = battle.preset === 'high-value';
  const lowest = (battle.priorities?.length || 1) - 1;
  // Farthest-first anchors spread teams across the map from the highest-priority opening buildings.
  const opening = order.filter(b => b.open === 0);
  for (const team of teams) {
    const free = opening.filter(b => !Object.values(anchor).includes(b.id));
    const pick = free.sort((a, b) => {
      const da = Math.min(Infinity, ...Object.values(anchor).map(x => distance(a.id, x)));
      const db = Math.min(Infinity, ...Object.values(anchor).map(x => distance(b.id, x)));
      return priorityRank(battle, a.id) - priorityRank(battle, b.id) || db - da || a.id.localeCompare(b.id);
    })[0];
    if (pick) anchor[team] = pick.id;
  }
  for (const phase of PHASES) {
    out[phase.id] = {};
    for (const b of order) {
      if (!isOpen(b.id, phase.id)) continue;
      if (BUILDINGS.find(x => x.id === b.id).open < phase.start) continue; // inherited from an earlier phase
      if (skipLowest && priorityRank(battle, b.id) >= lowest && battle.priorities?.length > 1) { out[phase.id][b.id] = {state: 'decide'}; continue; }
      const anchored = Object.entries(anchor).find(([, x]) => x === b.id)?.[0];
      const staying = phase.start >= 15 && battle.gather ? teams.filter(t => t !== battle.gather.team) : teams;
      const team = anchored || [...(staying.length ? staying : teams)].sort((x, y) => {
        const centre = t => held[t].length ? Math.min(...held[t].map(h => distance(h, b.id))) : (anchor[t] ? distance(anchor[t], b.id) : 0);
        return (load[x] - load[y]) * 60 + centre(x) - centre(y) || teams.indexOf(x) - teams.indexOf(y);
      })[0];
      out[phase.id][b.id] = {state: 'assigned', team};
      held[team].push(b.id); load[team]++;
    }
  }
  return out;
}

export function applyPreset(battle, preset, teamIds) {
  const next = {...battle, preset, priorities: PRIORITY_PRESETS[preset] || PRIORITY_PRESETS.custom};
  next.gather = preset === 'custom' ? battle.gather : null;
  next.responsibilities = preserveIntentional(battle.responsibilities, suggestResponsibilities(next, teamIds));
  if (preset === 'gathering' && teamIds.length) {
    next.gather = {team: suggestGatherTeam(next, teamIds), scope: 'team', players: [], handover: {}};
    // The gathering team leaves at 30 minutes, so later-opening buildings go to teams that stay.
    next.responsibilities = preserveIntentional(battle.responsibilities, suggestResponsibilities(next, teamIds));
  }
  return next;
}
// The team holding the Boiler Room at opening (if any) is the natural gathering candidate.
export function suggestGatherTeam(battle, teamIds) {
  const r = resolve(battle, teamIds);
  return r.opening.boiler?.team || teamIds[teamIds.length - 1];
}
// Generation and reuse never overwrite deliberate omissions (undefended / decide in battle).
export function preserveIntentional(previous = {}, suggested = {}) {
  const out = structuredClone(suggested);
  for (const [phase, rows] of Object.entries(previous || {})) for (const [b, row] of Object.entries(rows || {}))
    if (row?.state === 'undefended' || row?.state === 'decide') (out[phase] ??= {})[b] = {state: row.state};
  return out;
}

// Effective state of every building in every phase with inheritance and the gathering transition applied.
export function resolve(battle, teamIds) {
  const out = {}; let carried = {};
  const gather = battle.gather && teamIds.includes(battle.gather.team) ? battle.gather : null;
  for (const phase of PHASES) {
    const rows = {};
    for (const b of BUILDINGS) {
      if (!isOpen(b.id, phase.id)) { rows[b.id] = {state: 'closed', inherited: false, changed: false}; continue; }
      const own = battle.responsibilities?.[phase.id]?.[b.id];
      const previous = carried[b.id];
      let row = own ? {...own, inherited: false} : previous && previous.state !== 'closed' ? {...previous, inherited: true} : {state: 'unassigned', inherited: false};
      if (row.state === 'assigned' && !teamIds.includes(row.team)) row = {state: 'unassigned', inherited: false, orphaned: true};
      if (row.shared) { const shared = row.shared.filter(t => t !== row.team && teamIds.includes(t)); row = shared.length && row.state === 'assigned' ? {...row, shared} : (({shared: _s, ...rest}) => rest)(row); }
      // At 30 minutes the gathering team leaves its buildings unless the organiser explicitly kept them.
      // A shared building simply stays with the teams that remain when one of its holders leaves to gather.
      if (gather && phase.id === 'final' && gather.scope !== 'players' && row.state === 'assigned' && !own && holders(row).includes(gather.team) && holders(row).length > 1) {
        const [team, ...shared] = holders(row).filter(t => t !== gather.team);
        row = {state: 'assigned', team, ...(shared.length ? {shared} : {}), inherited: false};
      }
      if (gather && phase.id === 'final' && gather.scope !== 'players' && row.state === 'assigned' && row.team === gather.team && !own) {
        const choice = gather.handover?.[b.id];
        row = choice?.startsWith?.('team:') && teamIds.includes(choice.slice(5)) ? {state: 'assigned', team: choice.slice(5), handover: true, from: gather.team, inherited: false}
          : choice === 'undefended' ? {state: 'undefended', handover: true, from: gather.team, inherited: false}
          : choice === 'decide' ? {state: 'decide', handover: true, from: gather.team, inherited: false}
          : {state: 'unassigned', handover: true, from: gather.team, needsHandover: true, inherited: false};
      }
      row.changed = !previous || previous.state === 'closed' || previous.state !== row.state || holders(previous).join() !== holders(row).join();
      rows[b.id] = row;
    }
    out[phase.id] = rows; carried = rows;
  }
  return out;
}

// What each team does in each phase (same data as by-building, viewed by team).
export function byTeam(battle, teamIds) {
  const r = resolve(battle, teamIds);
  return Object.fromEntries(teamIds.map(team => [team, PHASES.map(phase => ({
    phase: phase.id,
    buildings: BUILDINGS.filter(b => holders(r[phase.id][b.id]).includes(team)).map(b => b.id),
    sharedWith: Object.fromEntries(BUILDINGS.filter(b => holders(r[phase.id][b.id]).includes(team) && holders(r[phase.id][b.id]).length > 1)
      .map(b => [b.id, holders(r[phase.id][b.id]).filter(t => t !== team)])),
    gathering: !!battle.gather && battle.gather.team === team && phase.id === 'final',
    gatherScope: battle.gather?.team === team ? battle.gather.scope : null,
    role: battle.roles?.[team] || 'building',
  }))]));
}

// Advisory warnings (never blocking). Each has a stable key and a fingerprint of the inputs it depends on, so an
// acknowledged warning stays acknowledged until something relevant changes.
export function strategyWarnings(battle, teamIds, {teamNames = {}, unknownPower = 0} = {}) {
  const r = resolve(battle, teamIds), name = t => teamNames[t] || t, out = [];
  const T = byTeam(battle, teamIds);
  for (const team of teamIds) for (const row of T[team]) {
    if (row.buildings.length > 1) {
      let far = null;
      for (let i = 0; i < row.buildings.length; i++) for (let j = i + 1; j < row.buildings.length; j++)
        if (relativeDistance(row.buildings[i], row.buildings[j]) > 0.5) far = [row.buildings[i], row.buildings[j]];
      if (far) out.push({key: 'far:' + team + ':' + row.phase, severity: 'advisory', team, phase: row.phase, buildings: far,
        text: BUILDING[far[0]].name + ' and ' + BUILDING[far[1]].name + ' are far apart. Consider assigning a closer team.', fingerprint: far.join(',')});
    }
    if (row.buildings.length > 3) out.push({key: 'load:' + team + ':' + row.phase, severity: 'advisory', team, phase: row.phase,
      text: name(team) + ' is responsible for ' + row.buildings.length + ' buildings at the same time.', fingerprint: row.buildings.join(',')});
  }
  const opening = BUILDINGS.filter(b => r.opening[b.id].state === 'unassigned');
  if (opening.length) out.push({key: 'unassigned', severity: 'review', buildings: opening.map(b => b.id),
    text: (opening.length === 1 ? opening[0].name + ' needs' : opening.length + ' open buildings need') + ' a team or a decision.', fingerprint: opening.map(b => b.id).join(',')});
  for (const phase of PHASES.slice(1)) for (const b of BUILDINGS) {
    const row = r[phase.id][b.id];
    if (row.needsHandover) out.push({key: 'handover:' + b.id, severity: 'review', buildings: [b.id], phase: phase.id,
      text: 'The ' + b.name + ' needs a handover after ' + phase.start + ' minutes.', fingerprint: (battle.gather?.team || '') + b.id});
    else if (row.state === 'unassigned' && row.changed) out.push({key: 'unassigned:' + phase.id + ':' + b.id, severity: 'review', buildings: [b.id], phase: phase.id,
      text: b.name + ' needs a team or a decision at ' + phase.start + ' minutes.', fingerprint: b.id});
  }
  const gatherers = teamIds.filter(t => battle.roles?.[t] === 'gathering' || battle.gather?.team === t);
  if (gatherers.length > 1) out.push({key: 'two-gather', severity: 'advisory', text: (gatherers.length === 2 ? 'Two' : gatherers.length) + ' teams will gather after 30 minutes. Keep both if additional gathering support is needed.', fingerprint: gatherers.join(',')});
  if (unknownPower) out.push({key: 'unknown-power', severity: 'review', text: (unknownPower === 1 ? 'One player has' : unknownPower + ' players have') + ' unknown troop power. Team balance is provisional.', fingerprint: String(unknownPower)});
  return out.map(w => ({...w, acknowledged: w.severity !== 'review' && battle.acknowledged?.[w.key] === w.fingerprint}));
}

// Theoretical uninterrupted coverage per phase (no wins or opponents predicted).
export function coverage(battle, teamIds) {
  const r = resolve(battle, teamIds);
  return PHASES.map(phase => {
    const open = BUILDINGS.filter(b => r[phase.id][b.id].state !== 'closed');
    const covered = open.filter(b => r[phase.id][b.id].state === 'assigned');
    const rate = list => list.reduce((s, b) => s + b.perMinute, 0);
    return {phase: phase.id, openRate: rate(open), coveredRate: rate(covered), uncoveredRate: rate(open) - rate(covered),
      uncovered: open.filter(b => !covered.includes(b)).map(b => b.id),
      theoretical: covered.reduce((s, b) => s + theoreticalPoints(b.id, {start: phase.start, end: phase.end}).points, 0)};
  });
}

// Reusable strategy (R07): priorities, roles, phases, omissions, optional setup. No registrations, power or locks.
export function strategyForLibrary(battle, name) {
  const {acknowledged: _a, notes: _n, shared: _s, roles: _roles, rev: _rev, ops: _ops, ...rest} = battle;
  if (rest.gather) rest.gather = {...rest.gather, players: []};
  return {name: String(name || 'Strategy').slice(0, 60), battle: structuredClone(rest)};
}
export function strategyCompatibility(saved, teamIds) {
  const used = new Set([...Object.values(saved.battle.responsibilities || {}).flatMap(rows => Object.values(rows).map(r => r.team)), saved.battle.gather?.team].filter(Boolean));
  const missing = [...used].filter(t => !teamIds.includes(t));
  return {ok: !missing.length, missing, message: missing.length ? 'This strategy uses ' + missing.length + (missing.length === 1 ? ' team' : ' teams') + ' that this event does not have. Their buildings will need review.' : null};
}
// Applying a strategy is a draft change to the battle record only; registrations, power, teams and locks are untouched.
export function applyStrategy(current, saved) {
  return {...emptyBattle(), ...structuredClone(saved.battle),
    gather: saved.battle.gather ? {...structuredClone(saved.battle.gather), players: []} : null,
    responsibilities: preserveIntentional(current.responsibilities, saved.battle.responsibilities),
    roles: current.roles || {}, notes: current.notes || [], shared: current.shared, acknowledged: {}};
}
