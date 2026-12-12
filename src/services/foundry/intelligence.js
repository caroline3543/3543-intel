// Foundry programme R14: leadership and allocation intelligence. Factual, evidence-aware, never a readiness
// percentage or an effectiveness score. Unknown is never treated as negative. Private assessments stay here.
import {constraintContext, planMove} from './constraints.js';

const known = p => p && p.hasPower && Number.isFinite(p.power);
const langs = p => p?.languages || [];

// Leader suitability factors (soft). Leader selection is not simply the strongest player.
export function leaderFactors(player, team, traits = {}) {
  const t = traits[player.id] || {};
  const others = team.filter(p => p.id !== player.id);
  const reach = others.filter(p => !langs(p).length || langs(p).some(l => langs(player).includes(l))).length;
  return {voice: t.voice === true, strategy: t.strategy === true, reliable: t.reliable === true,
    reach, reachOf: others.length, power: known(player) ? player.power : null};
}
const suitability = f => (f.voice ? 2 : 0) + (f.strategy ? 2 : 0) + (f.reliable ? 1.5 : 0) + (f.reachOf ? 3 * f.reach / f.reachOf : 0);

export function suggestLeaders(team, traits, {exclude = []} = {}) {
  const maxPower = Math.max(1, ...team.filter(known).map(p => p.power));
  return team.filter(p => !exclude.includes(p.id)).map(p => {
    const f = leaderFactors(p, team, traits);
    const reasons = [f.voice && 'uses voice chat', f.strategy && 'understands strategy', f.reliable && 'marked reliable',
      f.reachOf && (f.reach === f.reachOf ? 'shares a language with every teammate' : 'shares a language with ' + f.reach + ' of ' + f.reachOf + ' teammates')].filter(Boolean);
    return {id: p.id, factors: f, reasons, rank: suitability(f) + (f.power ? 0.5 * f.power / maxPower : 0)};
  }).sort((a, b) => b.rank - a.rank || a.id.localeCompare(b.id)).map(({rank: _r, ...x}) => x);
}

// Leader communication: direct (shares a language with everyone who has one recorded), bridge (a multilingual teammate
// connects the rest) or unknown.
export function leaderLanguage(leader, team) {
  if (!leader) return {kind: 'none'};
  const others = team.filter(p => p.id !== leader.id && langs(p).length);
  if (!langs(leader).length || !others.length) return {kind: 'unknown'};
  const unreached = others.filter(p => !langs(p).some(l => langs(leader).includes(l)));
  if (!unreached.length) return {kind: 'direct'};
  const bridges = others.filter(b => langs(b).some(l => langs(leader).includes(l)) && unreached.every(p => p.id === b.id || langs(p).some(l => langs(b).includes(l))));
  return bridges.length ? {kind: 'bridge', via: bridges.map(b => b.id), unreached: unreached.map(p => p.id)} : {kind: 'gap', unreached: unreached.map(p => p.id)};
}

// Strength concentration: share of team power held by its strongest player (dependency), on recorded power only.
export function dependency(team) {
  const rec = team.filter(known);
  const total = rec.reduce((s, p) => s + p.power, 0);
  if (!total) return {share: null, player: null};
  const top = rec.reduce((a, b) => (b.power > a.power ? b : a));
  return {share: top.power / total, player: top.id, provisional: rec.length < team.length};
}

export function teamIntelligence(slot, entries, traits = {}) {
  const byId = new Map(entries.map(p => [p.id, p]));
  const teamIds = [...new Set(Object.values(slot.teams || {}))];
  return Object.fromEntries(teamIds.map(team => {
    const members = Object.keys(slot.teams || {}).filter(id => slot.teams[id] === team && slot.registrations?.[id] === 'join').map(id => byId.get(id)).filter(Boolean);
    const leader = byId.get(slot.teamLeaders?.[team]);
    return [team, {members: members.length, dependency: dependency(members), language: leaderLanguage(leader, members),
      backups: suggestLeaders(members, traits, {exclude: leader ? [leader.id] : []}).slice(0, 2)}];
  }));
}

// Targeted replacement (R08/R14): a departing combatant is replaced with minimum disruption. Candidates are
// substitutes and unplaced combatants; each is checked against hard rules for the departing player's team.
export function replacementOptions(slot, leavingId, entries, prefs, {traits = {}, limit = 3} = {}) {
  const team = slot.teams?.[leavingId];
  const byId = new Map(entries.map(p => [p.id, p]));
  const leaving = byId.get(leavingId);
  const members = Object.keys(slot.teams || {}).filter(id => slot.teams[id] === team && id !== leavingId && slot.registrations?.[id] === 'join').map(id => byId.get(id)).filter(Boolean);
  const pool = Object.keys(slot.registrations || {}).filter(id => id !== leavingId && slot.registrations[id] === 'sub');
  const combatants = [...Object.keys(slot.registrations || {}).filter(id => slot.registrations[id] === 'join' && id !== leavingId)];

  const teams = {...slot.teams}; delete teams[leavingId];
  const options = pool.map(id => {
    const p = byId.get(id);
    if (!p) return null;
    const ctx = constraintContext(prefs, [...combatants, id]);
    const move = team ? planMove(ctx, teams, [id], team, {capacity:slot.teamCaps||{},locks: Object.fromEntries(Object.keys(slot.teamLocks || {}).map(x => [x, slot.teams[x]]))}) : {ok: true, moving: [id]};
    if (slot.teamLocks?.[leavingId]) Object.assign(move,{ok:false,message:'Unlock the departing player in Teams first.'});
    else if (move.ok && move.moving.some(other => other !== id && teams[other] !== team))
      Object.assign(move,{ok:false,message:'This would move another player. Review teams first.'});
    const delta = known(p) && known(leaving) ? p.power - leaving.power : null;
    const shared = members.filter(m => langs(m).some(l => langs(p).includes(l))).length;
    const reasons = [delta == null ? 'troop power unknown' : 'power ' + (delta >= 0 ? '+' : '−') + Math.abs(delta).toLocaleString('en-NZ'),
      langs(p).length ? 'shares a language with ' + shared + ' of ' + members.length + ' teammates' : 'languages not recorded',
      slot.registrations[id] === 'sub' ? 'registered substitute' : 'unplaced combatant',
      move.extra?.length ? 'brings ' + move.extra.length + ' must-stay-together ' + (move.extra.length === 1 ? 'player' : 'players') : null,
      traits[id]?.reliable === true ? 'marked reliable' : null].filter(Boolean);
    return {id, ok: move.ok, reason: move.ok ? null : move.message, moving: move.moving, delta, shared, reasons,
      disruption: move.moving?.length || 1};
  }).filter(Boolean).sort((a, b) => Number(b.ok) - Number(a.ok) || a.disruption - b.disruption ||
    (a.delta == null) - (b.delta == null) || Math.abs(a.delta ?? 0) - Math.abs(b.delta ?? 0) || b.shared - a.shared || a.id.localeCompare(b.id));
  const wasLeader = Object.entries(slot.teamLeaders || {}).find(([, id]) => id === leavingId)?.[0] || null;
  return {team, wasLeader, options: options.slice(0, limit), leaderSuggestions: wasLeader ? suggestLeaders(members, traits).slice(0, 3) : []};
}

// Non-destructive what-if: compares two allocations of the identical roster (never applied implicitly).
export function compareAllocations(entries, a, b) {
  const byId = new Map(entries.map(p => [p.id, p]));
  const totals = teams => { const t = {}; for (const [id, team] of Object.entries(teams)) { const p = byId.get(id); t[team] = (t[team] || 0) + (known(p) ? p.power : 0); } return t; };
  const ta = totals(a), tb = totals(b);
  const spread = t => { const v = Object.values(t); return v.length ? Math.max(...v) - Math.min(...v) : 0; };
  return {moved: Object.keys(b).filter(id => a[id] !== b[id]).length, spreadBefore: spread(ta), spreadAfter: spread(tb), totalsBefore: ta, totalsAfter: tb};
}
