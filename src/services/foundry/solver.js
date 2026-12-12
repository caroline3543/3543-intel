// Foundry programme R03/R14: constraint-first team allocation.
//
// 1. Validate (contradictions, oversize groups, conflicting locks, capacity) before any mutation.
// 2. Find a feasible allocation by bounded backtracking over atomic together-groups. An exhausted search proves there is
//    no valid allocation; running out of time is reported as a timeout, never as infeasible.
// 3. Improve the feasible allocation by deterministic local search (group moves and swaps) that never breaks a hard
//    rule, optimising relative-strength power targets, team sizes, shared languages, preferred pairs and disruption.
// Unknown power is not zero: it is excluded from totals and the result is marked provisional.
import {feasibilityIssues, violations} from './constraints.js';

export const OBJECTIVES = Object.freeze({
  balanced: {label: 'Balanced', power: 1, size: 1, language: 0.3, preferred: 0.4, disruption: 0},
  building: {label: 'Building control', power: 1.4, size: 1, language: 0.2, preferred: 0.2, disruption: 0},
  communication: {label: 'Communication', power: 0.7, size: 1, language: 1, preferred: 0.6, disruption: 0},
  leadership: {label: 'Leadership focus', power: 0.9, size: 1, language: 0.6, preferred: 0.5, disruption: 0},
});

// Deterministic PRNG (mulberry32).
export function rng(seed) {
  let a = seed >>> 0;
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}

const known = p => p.power != null && Number.isFinite(p.power);

// Size targets: explicit sizes are exact; remaining combatants are spread evenly over the other teams,
// in proportion to nothing else (relative strength affects power, not headcount).
export function sizeTargets(n, teamIds, sizes = {}) {
  const exact = teamIds.filter(t => Number.isInteger(sizes[t]));
  const free = teamIds.filter(t => !exact.includes(t));
  const rest = Math.max(0, n - exact.reduce((sum, t) => sum + sizes[t], 0));
  const out = {};
  for (const t of exact) out[t] = sizes[t];
  free.forEach((t, i) => { out[t] = Math.floor(rest / free.length) + (i < rest % free.length ? 1 : 0); });
  return out;
}

// Target power per team = recorded total × weight / sum of weights (R07/R14 normalisation).
export function powerTargets(players, teamIds, weights = {}) {
  const total = players.filter(known).reduce((sum, p) => sum + p.power, 0);
  const w = Object.fromEntries(teamIds.map(t => [t, Number(weights[t]) > 0 ? Number(weights[t]) : 1]));
  const sum = Object.values(w).reduce((a, b) => a + b, 0);
  return {total, targets: Object.fromEntries(teamIds.map(t => [t, total * w[t] / sum])), weights: w,
    provisional: players.some(p => !known(p)), unknown: players.filter(p => !known(p)).map(p => p.id)};
}

// Language compatibility is precomputed once per allocation (pairs without a shared recorded language).
export function languageIndex(players) {
  const withLang = players.filter(p => (p.languages || []).length);
  const unsharedPairs = [], compatible = new Map(withLang.map(p => [p.id, []]));
  for (let i = 0; i < withLang.length; i++) for (let j = i + 1; j < withLang.length; j++) {
    const a = withLang[i], b = withLang[j];
    if (a.languages.some(l => b.languages.includes(l))) { compatible.get(a.id).push(b.id); compatible.get(b.id).push(a.id); } else unsharedPairs.push([a.id, b.id]);
  }
  return {withLang: withLang.map(p => p.id), unsharedPairs, compatible};
}

export function evaluate(teams, {players, teamIds, ctx, targets, sizeGoal, exact, previous, weights: W, lang = languageIndex(players)}) {
  const power = Object.fromEntries(teamIds.map(t => [t, 0])), count = Object.fromEntries(teamIds.map(t => [t, 0])), langCount = {};
  for (const p of players) { const t = teams[p.id]; if (!t) continue; count[t]++; if (known(p)) power[t] += p.power; }
  for (const id of lang.withLang) { const t = teams[id]; if (t) langCount[t] = (langCount[t] || 0) + 1; }
  const total = Object.values(targets).reduce((a, b) => a + b, 0) || 1;
  const dev = teamIds.map(t => Math.abs(power[t] - targets[t]) / total);
  const ratio = teamIds.map(t => targets[t] ? power[t] / targets[t] : 1);
  const powerScore = dev.reduce((a, b) => a + b, 0) * 10 + (Math.max(...ratio) - Math.min(...ratio)) * 5;
  const sizeScore = teamIds.filter(t => !exact[t]).reduce((sum, t) => sum + Math.abs(count[t] - sizeGoal[t]), 0) * 0.6;
  let unshared = 0, isolated = 0;
  for (const [a, b] of lang.unsharedPairs) if (teams[a] && teams[a] === teams[b]) unshared++;
  for (const id of lang.withLang) {
    const t = teams[id];
    if (t && langCount[t] > 1 && !lang.compatible.get(id).some(x => teams[x] === t)) isolated++;
  }
  const split = ctx.preferred.filter(([a, b]) => teams[a] && teams[b] && teams[a] !== teams[b]).length;
  const moved = previous ? players.filter(p => previous[p.id] && previous[p.id] !== teams[p.id]).length : 0;
  const score = W.power * powerScore + W.size * sizeScore + W.language * (0.3 * isolated + 1.5 * unshared / Math.max(1, players.length)) + W.preferred * 0.4 * split + W.disruption * 0.5 * moved;
  return {score, power, count, isolated, unshared, split, moved};
}

export function allocate(input) {
  const started = Date.now();
  const {players, teamIds, ctx, sizes = {}, capacity = {}, weights = {}, locks = {}, leaders = {}, previous = null,
    objective = 'balanced', objectiveWeights, seed = 1, timeLimitMs = 1500, nodeLimit = 200000} = input;
  const W = {...OBJECTIVES.balanced, ...(OBJECTIVES[objective] || {}), ...(objectiveWeights || {})};
  const fixed = {...locks};
  for (const [team, id] of Object.entries(leaders)) if (id) fixed[id] = fixed[id] && fixed[id] !== team ? '__conflict' : team;
  const conflictLeaders = Object.entries(fixed).filter(([, t]) => t === '__conflict').map(([id]) => id);
  const ids = new Set(players.map(p => p.id));
  const issues = feasibilityIssues(ctx, {teamIds, capacity, sizes, locks: fixed});
  for (const t of teamIds) if (sizes[t]!=null && sizes[t] > (capacity[t] ?? Infinity))
    issues.push({type:'capacity',players:[],message:'An exact team size exceeds its capacity.'});
  if (conflictLeaders.length) issues.push({type: 'lock-conflict', players: conflictLeaders, message: 'A leader is locked to a different team.'});
  if (!teamIds.length) issues.push({type: 'capacity', players: [], message: 'Choose at least one team.'});
  if (issues.length) return {status: 'infeasible', proven: true, issues, runtimeMs: Date.now() - started};

  const sizeGoal = sizeTargets(players.length, teamIds, sizes);
  const exact = Object.fromEntries(teamIds.map(t => [t, Number.isInteger(sizes[t])]));
  // Headcount stays even (within one player) unless together-groups or keep-apart rules need slack; the relaxed bound is
  // tried only when the strict one has no solution, so evenness never causes a false "infeasible".
  const slack0 = Math.max(0, ...ctx.components.map(g => g.filter(x => ids.has(x)).length - 1));
  let slack = slack0;
  const freeGoals = teamIds.filter(t => !exact[t]).map(t => sizeGoal[t]);
  const base = freeGoals.length ? Math.min(...freeGoals) : 0, top = freeGoals.length ? Math.max(...freeGoals) : 0;
  const capOf = t => exact[t] ? sizes[t] : Math.min(capacity[t] ?? Infinity, Math.max(top, base + 1) + slack);
  const floorOf = t => exact[t] ? sizes[t] : Math.max(0, base - slack);
  let cap = Object.fromEntries(teamIds.map(t => [t, capOf(t)]));
  const {targets, provisional, unknown, total} = powerTargets(players, teamIds, weights);
  const byId = new Map(players.map(p => [p.id, p]));
  const units = ctx.components.map(m => m.filter(x => ids.has(x))).filter(m => m.length).map((members, i) => ({
    i, members, size: members.length, power: members.reduce((sum, x) => sum + (known(byId.get(x)) ? byId.get(x).power : 0), 0),
    lock: members.map(x => fixed[x]).find(Boolean) || null}));
  const unitOf = new Map(); units.forEach(u => u.members.forEach(m => unitOf.set(m, u.i)));
  const apartUnits = units.map(() => new Set());
  for (const [a, b] of ctx.apart) if (unitOf.has(a) && unitOf.has(b)) { apartUnits[unitOf.get(a)].add(unitOf.get(b)); apartUnits[unitOf.get(b)].add(unitOf.get(a)); }

  // --- feasibility: bounded backtracking -------------------------------------------------------------------
  const order = [...units].sort((a, b) => Number(!!b.lock) - Number(!!a.lock) || apartUnits[b.i].size - apartUnits[a.i].size || b.size - a.size || b.power - a.power || a.i - b.i);
  const place = new Array(units.length).fill(null), load = Object.fromEntries(teamIds.map(t => [t, 0])), pw = Object.fromEntries(teamIds.map(t => [t, 0]));
  const remainingExact = () => teamIds.every(t => exact[t] ? load[t] === sizes[t] : load[t] >= floorOf(t) && load[t] <= cap[t]);
  let nodes = 0, timedOut = false;
  const suffix = []; let acc = 0; for (let k = order.length - 1; k >= 0; k--) { acc += order[k].size; suffix[k] = acc; }
  function dfs(k) {
    if (++nodes > nodeLimit || timeLimitMs <= 0 || (nodes % 128 === 0 && Date.now() - started >= timeLimitMs * 0.6)) { timedOut = true; return false; }
    if (k === order.length) return remainingExact();
    // Prune: exact teams still needing players must be fillable by what remains.
    const need = teamIds.filter(t => exact[t]).reduce((sum, t) => sum + (sizes[t] - load[t]), 0);
    if (need > suffix[k]) return false;
    const u = order[k];
    const options = (u.lock ? [u.lock] : teamIds).filter(t => teamIds.includes(t) && load[t] + u.size <= cap[t] && ![...apartUnits[u.i]].some(j => place[j] === t));
    options.sort((a, b) => ((load[a] - sizeGoal[a]) - (load[b] - sizeGoal[b])) || ((pw[a] - targets[a]) - (pw[b] - targets[b])) || teamIds.indexOf(a) - teamIds.indexOf(b));
    for (const t of options) {
      place[u.i] = t; load[t] += u.size; pw[t] += u.power;
      if (dfs(k + 1)) return true;
      place[u.i] = null; load[t] -= u.size; pw[t] -= u.power;
      if (timedOut) return false;
    }
    return false;
  }
  let found = dfs(0);
  for (const relaxed of [slack0 + 2, players.length]) {
    if (found || timedOut) break;
    slack = relaxed; cap = Object.fromEntries(teamIds.map(t => [t, capOf(t)]));
    place.fill(null); for (const t of teamIds) { load[t] = 0; pw[t] = 0; }
    found = dfs(0);
  }
  if (!found) return timedOut
    ? {status: 'timeout', proven: false, issues: [{type: 'timeout', players: [], message: 'Couldn’t find a valid allocation in time.'}], runtimeMs: Date.now() - started, nodes}
    : {status: 'infeasible', proven: true, issues: [{type: 'no-solution', players: [], message: 'No valid allocation exists with these rules and team sizes.'}], runtimeMs: Date.now() - started, nodes};

  // --- optimisation: deterministic local search ------------------------------------------------------------
  const teams = {};
  units.forEach(u => u.members.forEach(m => { teams[m] = place[u.i]; }));
  const env = {players, teamIds, ctx, targets, sizeGoal, exact, previous, weights: W, lang: languageIndex(players)};
  let current = evaluate(teams, env), iterations = 0;
  const random = rng(seed);
  const free = units.filter(u => !u.lock);
  const okIn = (u, t, without = null) => ![...apartUnits[u.i]].some(j => j !== without && place[j] === t);
  const unitLoad = t => units.reduce((sum, u) => sum + (place[u.i] === t ? u.size : 0), 0);
  const apply = (u, t) => { place[u.i] = t; u.members.forEach(m => { teams[m] = t; }); };
  const localSearch = () => { let improved = true;
  while (improved && Date.now() - started < timeLimitMs) {
    improved = false; iterations++;
    const shuffled = [...free].sort(() => random() - 0.5);
    for (const u of shuffled) {
      const from = place[u.i];
      for (const t of teamIds) {
        if (t === from || exact[t] || exact[from] || unitLoad(t) + u.size > cap[t] || unitLoad(from) - u.size < floorOf(from) || !okIn(u, t)) continue;
        apply(u, t); const next = evaluate(teams, env);
        if (next.score < current.score - 1e-9) { current = next; improved = true; break; }
        apply(u, from);
      }
    }
    for (let x = 0; x < shuffled.length && Date.now() - started < timeLimitMs; x++) for (let y = x + 1; y < shuffled.length; y++) {
      const u = shuffled[x], v = shuffled[y], tu = place[u.i], tv = place[v.i];
      if (tu === tv) continue;
      if ((exact[tu] || exact[tv]) && u.size !== v.size) continue;
      if (unitLoad(tu) - u.size + v.size > cap[tu] || unitLoad(tv) - v.size + u.size > cap[tv] || unitLoad(tu) - u.size + v.size < floorOf(tu) || unitLoad(tv) - v.size + u.size < floorOf(tv)) continue;
      if (!okIn(u, tv, v.i) || !okIn(v, tu, u.i)) continue;
      apply(u, tv); apply(v, tu); const next = evaluate(teams, env);
      if (next.score < current.score - 1e-9) { current = next; improved = true; } else { apply(u, tu); apply(v, tv); }
    }
  }
  };
  localSearch();
  // Iterated local search: perturb the best allocation with a few random valid swaps, re-optimise, keep improvements.
  let best = {score: current.score, place: [...place]};
  const restore = snapshot => { snapshot.forEach((t, i) => { if (units[i]) apply(units[i], t); }); };
  const kicks = units.some(u => u.size > 1) || teamIds.some(t => exact[t]) ? 15 : 0;
  for (let kick = 0; kick < kicks && free.length > 1 && Date.now() - started < timeLimitMs * 0.9; kick++) {
    restore(best.place);
    for (let k = 0; k < 3; k++) {
      const u = free[Math.floor(random() * free.length)], v = free[Math.floor(random() * free.length)];
      const tu = place[u.i], tv = place[v.i];
      if (u === v || tu === tv || ((exact[tu] || exact[tv]) && u.size !== v.size)) continue;
      if (unitLoad(tu) - u.size + v.size > cap[tu] || unitLoad(tv) - v.size + u.size > cap[tv] || unitLoad(tu) - u.size + v.size < floorOf(tu) || unitLoad(tv) - v.size + u.size < floorOf(tv)) continue;
      if (!okIn(u, tv, v.i) || !okIn(v, tu, u.i)) continue;
      apply(u, tv); apply(v, tu);
    }
    current = evaluate(teams, env); localSearch();
    if (current.score < best.score - 1e-9) best = {score: current.score, place: [...place]};
  }
  restore(best.place); current = evaluate(teams, env);
  const hard = violations(ctx, teams, {capacity: cap});
  const leaderMap = {};
  for (const [team, id] of Object.entries(leaders)) if (id && teams[id] === team) leaderMap[team] = id;
  return {status: 'ok', teams, leaders: leaderMap, runtimeMs: Date.now() - started, nodes, iterations,
    metrics: {...current, targets, total, provisional, unknown, hardViolations: hard.length}, explanation: explain(current, {teamIds, targets, ctx, locks: fixed, provisional, unknown})};
}

// Factual explanations only: no effectiveness score.
export function explain(m, {teamIds, targets, ctx, locks, provisional, unknown}) {
  const lines = [];
  const strongest = Math.max(...teamIds.map(t => m.power[t]));
  const spread = strongest - Math.min(...teamIds.map(t => m.power[t]));
  lines.push({kind: 'balance', spread, percent: strongest ? spread / strongest : null});
  const off = teamIds.filter(t => targets[t] && Math.abs(m.power[t] - targets[t]) / targets[t] > 0.05);
  if (off.length && (ctx.components.some(g => g.length > 1) || Object.keys(locks).length || ctx.apart.length))
    lines.push({kind: 'constraint-deviation', teams: off, text: 'Must-stay-together groups, keep-apart rules and locks were applied first, so some teams differ from their power target.'});
  if (provisional) lines.push({kind: 'provisional', count: unknown.length, text: (unknown.length === 1 ? 'One player has' : unknown.length + ' players have') + ' unknown troop power. Team balance is provisional.'});
  if (m.split) lines.push({kind: 'preferred', count: m.split, text: m.split + (m.split === 1 ? ' works-well-with pair is' : ' works-well-with pairs are') + ' on different teams.'});
  if (m.isolated) lines.push({kind: 'language', count: m.isolated, text: m.isolated + (m.isolated === 1 ? ' player shares' : ' players share') + ' no recorded language with a teammate.'});
  return lines;
}

// Up to three feasible alternatives with their actual differences (no fabricated scores).
export function alternatives(input, presets = ['balanced', 'communication', 'building']) {
  const seen = new Set(), out = [];
  for (const objective of presets) {
    const r = allocate({...input, objective, timeLimitMs: Math.min(input.timeLimitMs || 600, 600)});
    if (r.status !== 'ok') return r.status === 'infeasible' ? [r] : out;
    const key = JSON.stringify(Object.entries(r.teams).sort());
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({objective, label: OBJECTIVES[objective].label, result: r,
      facts: {spread: r.explanation[0].spread, splitPreferred: r.metrics.split, languageIsolated: r.metrics.isolated, moved: r.metrics.moved}});
  }
  return out;
}
