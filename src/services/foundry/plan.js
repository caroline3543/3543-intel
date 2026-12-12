// Foundry programme R08/R09/R13: derived views of the one battle plan — A2 timeline blocks, handovers, readiness,
// next action and change fingerprints. Everything here is a pure function of the slot; nothing is stored twice.
import {BUILDINGS, BUILDING, PHASES, BATTLE_END, WORKSHOPS} from './battlefield.js';
import {battleOf, resolve, strategyWarnings, holders} from './strategy.js';
import {constraintContext, violations, feasibilityIssues} from './constraints.js';
import {activeTeamIds, teamDefs} from '../teamPlanning.js';

// Timeline blocks: one uninterrupted block per continuous responsibility (unchanged phases merge).
export function timeline(slot, teamIds = activeTeamIds(slot)) {
  const battle = battleOf(slot), r = resolve(battle, teamIds), blocks = [], links = [], markers = [];
  for (const b of BUILDINGS) {
    let open = null;
    for (const phase of PHASES) {
      const row = r[phase.id][b.id];
      const key = row.state === 'assigned' ? 'team:' + holders(row).join('+') : row.state;
      if (open && open.key === key) { open.end = phase.end; continue; }
      if (open) { blocks.push(open); if (open.team && row.state === 'assigned' && row.team !== open.team) links.push({building: b.id, at: phase.start, from: open.team, to: row.team, kind: 'handover'}); }
      if (open?.team && row.state !== 'assigned' && row.state !== 'closed') markers.push({building: b.id, at: phase.start, from: open.team, state: row.state, needsHandover: !!row.needsHandover});
      const shared = holders(row).slice(1);
      open = row.state === 'closed' ? null : {id: b.id + ':' + phase.id, key, building: b.id, team: row.state === 'assigned' ? row.team : null,
        state: row.state, start: phase.start, end: phase.end, kind: row.state === 'assigned' ? 'defend' : row.state, ...(shared.length ? {shared} : {})};
    }
    if (open) blocks.push(open);
    // A shared building (e.g. Imperial Foundry held by Blue and Yellow) also appears in each sharing team's lane.
    const sharers = [...new Set(PHASES.flatMap(p => holders(r[p.id][b.id]).slice(1)))];
    for (const team of sharers) {
      let mine = null;
      for (const phase of PHASES) {
        const hs = holders(r[phase.id][b.id]);
        if (hs.slice(1).includes(team)) {
          if (mine) { mine.end = phase.end; continue; }
          mine = {id: b.id + ':' + phase.id + ':' + team, key: 'team:' + hs.join('+'), building: b.id, team, state: 'assigned', start: phase.start, end: phase.end,
            kind: 'defend', shared: hs.filter(t => t !== team), secondary: true};
        } else if (mine) { blocks.push(mine); mine = null; }
      }
      if (mine) blocks.push(mine);
    }
  }
  const gather = battle.gather && teamIds.includes(battle.gather.team) ? battle.gather : null;
  if (gather) blocks.push({id: 'gather:' + gather.team, key: 'gather', building: WORKSHOPS.id, team: gather.team, state: 'assigned', kind: 'gather',
    start: 30, end: BATTLE_END, scope: gather.scope, players: gather.scope === 'players' ? gather.players || [] : null});
  for (const [team, role] of Object.entries(battle.roles || {})) if (teamIds.includes(team) && role !== 'building' && !(gather?.team === team))
    blocks.push({id: role + ':' + team, key: role, building: null, team, state: 'assigned', kind: role, start: role === 'gathering' ? 30 : 0, end: BATTLE_END});
  return {blocks, links, markers};
}

export const blocksForTeam = (tl, team) => tl.blocks.filter(b => b.team === team).sort((a, b) => a.start - b.start || String(a.building).localeCompare(String(b.building)));
export const blocksForBuilding = (tl, building) => tl.blocks.filter(b => b.building === building && !b.secondary).sort((a, b) => a.start - b.start);
export const blocksStartingIn = (tl, phase) => tl.blocks.filter(b => b.start === phase.start);

// Fingerprint of everything that instructions depend on (outdated detection).
export function planFingerprintFull(slot, names = {}) {
  const ids = activeTeamIds(slot);
  const battle = battleOf(slot);
  const data = {teams: Object.entries(slot.teams || {}).filter(([id]) => slot.registrations?.[id] === 'join').sort(),
    leaders: slot.teamLeaders || {}, defs: teamDefs(slot), resp: resolve(battle, ids), gather: battle.gather, roles: battle.roles,
    priorities: battle.priorities, templates: battle.templates, subs: Object.keys(slot.registrations || {}).filter(id => slot.registrations[id] === 'sub').sort(),
    names: Object.fromEntries(Object.keys(slot.registrations || {}).map(id => [id, names[id] || id]))};
  let h = 2166136261; const text = JSON.stringify(data);
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36);
}

// Decision-based readiness: outstanding decisions in order, the single next action, and whether the plan is ready.
// No percentage. An incomplete roster may continue planning but is never reported as ready.
export function readiness(slot, {players = [], preferences = {}, names = {}, capacity = 30} = {}) {
  const ids = activeTeamIds(slot), battle = battleOf(slot), out = [];
  const combatants = Object.keys(slot.registrations || {}).filter(id => slot.registrations[id] === 'join');
  const subs = Object.keys(slot.registrations || {}).filter(id => slot.registrations[id] === 'sub');
  const powerOf = new Map(players.map(p => [String(p.id), p.hasPower ? p.power : null]));
  const add = (id, stage, text, action, extra = {}) => out.push({id, stage, text, action, ...extra});
  if (!combatants.length) add('players', 'players', 'Add the players registered for this battle.', 'Add players', {blocking: true});
  else if (combatants.length < capacity) add('roster', 'players', combatants.length + ' of ' + capacity + ' combatants registered. You can keep planning.', 'Add players', {blocking: false, incomplete: true});
  const unknown = combatants.filter(id => powerOf.get(id) == null).length;
  if (combatants.length && unknown) add('power', 'players', (unknown === 1 ? 'One player has' : unknown + ' players have') + ' unknown troop power. Team balance is provisional.', 'Update troop power', {blocking: false});
  if (!slot.date || !slot.time) add('date', 'players', 'Battle date and time are not set.', 'Set date and time', {blocking: false, recommended: true});
  const ctx = constraintContext(preferences, combatants);
  const impossible = feasibilityIssues(ctx, {teamIds: ids}).filter(i => i.type === 'contradiction' || i.type === 'oversize');
  if (impossible.length) add('rules', 'teams', impossible[0].message, 'Review relationships', {blocking: true, severity: 'conflict', players: impossible[0].players});
  if (combatants.length && !slot.battle) add('strategy', 'strategy', 'Decide what your teams should focus on.', 'Set up strategy', {blocking: true});
  const unplaced = combatants.filter(id => !slot.teams?.[id] || !ids.includes(slot.teams[id]));
  if (combatants.length && unplaced.length) add('teams', 'teams', unplaced.length === combatants.length ? 'Organise players around your strategy.' : unplaced.length + (unplaced.length === 1 ? ' combatant is' : ' combatants are') + ' not on a team.', 'Generate teams', {blocking: true});
  const hard = violations(ctx, slot.teams || {}, {capacity:slot.teamCaps||{}});
  if (combatants.length > capacity || subs.length > 10) add('over','players','Registration exceeds the legion limit.','Review players',{blocking:true});
  const gather = battle.gather;
  if (gather && (!ids.includes(gather.team) || (gather.scope==='players' && (!gather.players?.length || gather.players.some(id=>!combatants.includes(id)||slot.teams?.[id]!==gather.team)))))
    add('gather','plan','Choose current team members for gathering.','Review gathering',{blocking:true});
  if (hard.length) add('hard', 'teams', hard[0].message + (hard.length > 1 ? ' (' + hard.length + ' rules)' : ''), 'Review teams', {blocking: true, severity: 'conflict'});
  const withPlayers = ids.filter(t => combatants.some(id => slot.teams?.[id] === t));
  const leaderless = withPlayers.filter(t => !combatants.some(id=>slot.teamLeaders?.[t]===id && slot.teams[id]===t));
  if (!unplaced.length && combatants.length) {
    const duties=timeline(slot,ids).blocks;
    if (duties.some(d=>d.team && !withPlayers.includes(d.team))) add('empty','teams','A team with responsibilities has no players.','Review teams',{blocking:true});
    if (gather && gather.scope!=='players' && duties.some(d=>d.team===gather.team && d.kind==='defend' && d.end>30)) add('overlap','plan','The gathering team still has a building after 30 minutes.','Review handovers',{blocking:true});
  }
  if (!unplaced.length && leaderless.length) add('leaders', 'teams', (leaderless.length === 1 ? 'One team needs' : leaderless.length + ' teams need') + ' a leader.', 'Choose leaders', {blocking: true});
  if (slot.battle) for (const w of strategyWarnings(battle, ids, {unknownPower: 0}))
    if (w.severity === 'review' && !w.acknowledged) add('w:' + w.key, 'plan', w.text, 'Review responsibilities', {blocking: true, warning: w.key});
  const vacancies = Object.keys(slot.teamVacancies || {}).length;
  if (vacancies) add('vacancies', 'teams', vacancies + (vacancies === 1 ? ' registration change affects' : ' registration changes affect') + ' your teams.', 'Review changes', {blocking: true});
  const fp = planFingerprintFull(slot, names);
  const shared = battle.shared;
  if (!out.some(x => x.blocking)) {
    if (!shared) add('share', 'review', 'Prepare and copy instructions for your teams.', 'Review instructions', {blocking: false});
    else if (shared.fingerprint !== fp) add('outdated', 'review', 'Instructions are outdated. The plan changed since you marked them as shared.', 'Review changes', {blocking: false, outdated: true});
  }
  const blocking = out.filter(x => x.blocking);
  const next = blocking[0] || out.find(x => !x.recommended && !x.incomplete) || null;
  return {items: out, next, ready: !blocking.length && combatants.length >= capacity && !!slot.battle,
    incomplete: combatants.length < capacity, combatants: combatants.length, substitutes: subs.length, fingerprint: fp,
    outdated: !!shared && shared.fingerprint !== fp};
}
