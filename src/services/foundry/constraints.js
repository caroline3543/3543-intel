// Foundry programme R03: mandatory allocation constraints, shared by generation, rebalancing, manual moves, swaps,
// bulk moves, drag and drop and final review.
//
// Hard: must stay together (transitive: connected components move atomically), keep apart (across components),
// locks, team capacity, explicitly configured team sizes. Constraints apply only to players who participate in the
// same legion: an absent player or one registered elsewhere never blocks an allocation.
import {readRelationships} from './relationships.js';

const s = v => String(v);

// Builds the constraint context for one roster (participant ids of this legion).
export function constraintContext(prefs, participantIds) {
  const ids = new Set([...participantIds].map(s));
  const parent = new Map([...ids].map(x => [x, x]));
  const find = x => { while (parent.get(x) !== x) { parent.set(x, parent.get(parent.get(x))); x = parent.get(x); } return x; };
  const together = [], apart = [], preferred = [];
  for (const r of readRelationships(prefs).values()) {
    if (!ids.has(r.a) || !ids.has(r.b)) continue;
    if (r.type === 'together') { together.push([r.a, r.b]); parent.set(find(r.a), find(r.b)); }
    else if (r.type === 'apart') apart.push([r.a, r.b]);
    else preferred.push([r.a, r.b]);
  }
  const groups = new Map();
  for (const x of ids) { const root = find(x); if (!groups.has(root)) groups.set(root, []); groups.get(root).push(x); }
  const componentOf = new Map();
  const components = [...groups.values()].map(members => members.sort());
  components.forEach((members, index) => members.forEach(m => componentOf.set(m, index)));
  return {ids, together, apart, preferred, components, componentOf,
    groupOf: x => components[componentOf.get(s(x))] || [s(x)]};
}

// Path between two members of a together component (used to explain indirect contradictions).
function togetherPath(ctx, from, to) {
  const adj = new Map();
  for (const [a, b] of ctx.together) { (adj.get(a) || adj.set(a, []).get(a)).push(b); (adj.get(b) || adj.set(b, []).get(b)).push(a); }
  const prev = new Map([[from, null]]), queue = [from];
  while (queue.length) { const x = queue.shift(); if (x === to) break; for (const y of adj.get(x) || []) if (!prev.has(y)) { prev.set(y, x); queue.push(y); } }
  const path = []; for (let x = to; x != null; x = prev.get(x)) path.unshift(x);
  return path;
}

// Problems that make every allocation impossible, detected before any mutation.
// capacity: {team: max}; sizes: {team: exact}; locks: {player: team}.
export function feasibilityIssues(ctx, {teamIds, capacity = {}, sizes = {}, locks = {}} = {}) {
  const issues = [];
  for (const [a, b] of ctx.apart) if (ctx.componentOf.get(a) === ctx.componentOf.get(b))
    issues.push({type: 'contradiction', players: togetherPath(ctx, a, b), pair: [a, b],
      message: 'These players must stay together through other players, but two of them must be kept apart.'});
  const maxCap = Math.max(...teamIds.map(t => sizes[t] ?? capacity[t] ?? Infinity));
  for (const group of ctx.components) {
    if (group.length > maxCap) issues.push({type: 'oversize', players: group, message: 'This must-stay-together group is larger than any team.'});
    const lockedTo = [...new Set(group.filter(p => locks[p]).map(p => locks[p]))];
    if (lockedTo.length > 1) issues.push({type: 'lock-conflict', players: group.filter(p => locks[p]), message: 'Players who must stay together are locked to different teams.'});
  }
  for (const [a, b] of ctx.apart) if (locks[a] && locks[a] === locks[b])
    issues.push({type: 'lock-conflict', players: [a, b], message: 'Players who must be kept apart are locked to the same team.'});
  const total = ctx.ids.size;
  const room = teamIds.reduce((sum, t) => sum + (sizes[t] ?? capacity[t] ?? Infinity), 0);
  if (room < total) issues.push({type: 'capacity', players: [], message: 'There are more players than the configured team capacity.'});
  const exact = teamIds.filter(t => sizes[t] != null);
  if (exact.length === teamIds.length && exact.reduce((n, t) => n + sizes[t], 0) !== total)
    issues.push({type: 'capacity', players: [], message: 'The configured team sizes do not add up to the number of combatants.'});
  return issues;
}

// Violations of a concrete allocation (teams: {player: team}). Unassigned players are ignored.
export function violations(ctx, teams, {capacity = {}, locks = {}, previous = null} = {}) {
  const out = [];
  for (const group of ctx.components) {
    const placed = [...new Set(group.map(p => teams[p]).filter(Boolean))];
    if (placed.length > 1) out.push({type: 'together', players: group, message: 'A must-stay-together group is split across teams.'});
  }
  for (const [a, b] of ctx.apart) if (teams[a] && teams[a] === teams[b])
    out.push({type: 'apart', players: [a, b], message: 'These players must stay apart.'});
  const counts = {};
  for (const [p, t] of Object.entries(teams)) if (ctx.ids.has(p) && t) counts[t] = (counts[t] || 0) + 1;
  for (const [t, n] of Object.entries(counts)) if (capacity[t] != null && n > capacity[t])
    out.push({type: 'capacity', team: t, players: [], message: 'A team has more players than its capacity.'});
  for (const [p, t] of Object.entries(locks)) if (previous?.[p] === t && teams[p] !== t)
    out.push({type: 'lock', players: [p], message: 'A locked player was moved.'});
  return out;
}
const sig = v => v.type + ':' + (v.team || '') + ':' + [...v.players].sort().join(',');
// Only violations introduced by a change (pre-existing ones are reported but never block an unrelated edit).
export function newViolations(ctx, before, after, opts) {
  const old = new Set(violations(ctx, before, opts).map(sig));
  return violations(ctx, after, {...opts, previous: before}).filter(v => !old.has(sig(v)));
}

// Expands a move to whole together-groups and checks the destination. Returns what would move and why not.
export function planMove(ctx, teams, playerIds, to, {capacity = {}, locks = {}} = {}) {
  const moving = [...new Set(playerIds.flatMap(p => ctx.groupOf(p)))].filter(p => teams[p] !== to);
  const locked = moving.filter(p => locks[p]);
  if (locked.length) return {ok: false, moving, reason: 'locked', players: locked, message: 'A player in this group is locked to their team.'};
  const after = {...teams}; for (const p of moving) after[p] = to;
  const clash = ctx.apart.find(([a, b]) => after[a] === to && after[b] === to && (moving.includes(a) || moving.includes(b)));
  if (clash) return {ok: false, moving, reason: 'apart', players: clash, message: 'These players must stay apart.'};
  const size = Object.entries(after).filter(([p, t]) => t === to && ctx.ids.has(p)).length;
  if (capacity[to] != null && size > capacity[to]) return {ok: false, moving, reason: 'capacity', players: [], message: 'This team is full.'};
  return {ok: true, moving, after, extra: moving.filter(p => !playerIds.map(s).includes(p))};
}

// Every destination for a selection, with a reason for the disabled ones.
export function destinations(ctx, teams, playerIds, teamIds, opts) {
  return teamIds.map(team => ({team, ...planMove(ctx, teams, playerIds, team, opts)}))
    .map(d => ({team: d.team, ok: d.ok && d.moving.length > 0, reason: d.ok ? (d.moving.length ? null : 'same-team') : d.reason, message: d.message, moving: d.moving}));
}

// Swaps two players' teams; each brings their whole together-group. Atomic: all or nothing.
export function planSwap(ctx, teams, a, b, {capacity = {}, locks = {}} = {}) {
  const ta = teams[s(a)], tb = teams[s(b)];
  if (!ta || !tb || ta === tb) return {ok: false, reason: 'same-team', moving: [], message: 'Those players are already on the same team.'};
  const ga = ctx.groupOf(a), gb = ctx.groupOf(b), moving = [...ga, ...gb];
  const locked = moving.filter(p => locks[p]);
  if (locked.length) return {ok: false, moving, reason: 'locked', players: locked, message: 'A player in this group is locked to their team.'};
  const after = {...teams}; for (const p of ga) after[p] = tb; for (const p of gb) after[p] = ta;
  const clash = ctx.apart.find(([x, y]) => after[x] && after[x] === after[y] && (moving.includes(x) || moving.includes(y)));
  if (clash) return {ok: false, moving, reason: 'apart', players: clash, message: 'These players must stay apart.'};
  for (const t of [ta, tb]) {
    const size = Object.entries(after).filter(([p, x]) => x === t && ctx.ids.has(p)).length;
    if (capacity[t] != null && size > capacity[t]) return {ok: false, moving, reason: 'capacity', players: [], message: 'This team is full.'};
  }
  return {ok: true, moving, after, extra: moving.filter(p => p !== s(a) && p !== s(b))};
}
