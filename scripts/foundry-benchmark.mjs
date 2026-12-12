// Foundry programme benchmark: existing greedy balancer, deployed relationship solver and the proposed constraint-first solver
// (balanceEventSquads) on identical deterministic fixtures. Run: node scripts/foundry-benchmark.mjs
import {balanceEventSquads, legacyBalanceEventSquads} from '../roster-site/src/foundry/balanceEventSquads.js';
import {constraintContext, violations} from '../src/services/foundry/constraints.js';
import {setGroup, setRelationship, separate} from '../src/services/foundry/relationships.js';
import {rng} from '../src/services/foundry/solver.js';
import {solve} from '../src/services/relationships.js';
// Deployed constrained solver from production commit d8c6543 (relationships.solve), called as balancePreview called it.
const deployedSolve = ({players, count, preferences}) => {
  const ids = ['Blue', 'Yellow', 'Green', 'Pink', 'Purple', 'Teal'].slice(0, count);
  const r = solve({players, prefs: preferences, ids, fixed: {}, leaderIds: [], caps: null, shares: Object.fromEntries(ids.map(id => [id, 1 / count]))});
  return r.error ? {error: r.error} : {teams: r.teams};
};

const LANGS = ['English', 'Korean', 'Turkish', 'Arabic', 'Russian', 'Spanish'];
function fixture(seed, {n = 30, groups = 2, apart = 3, preferred = 4, unknown = 2} = {}) {
  const r = rng(seed);
  const players = Array.from({length: n}, (_, i) => {
    const power = Math.round(6000 + r() * 12000);
    const langs = r() < .7 ? ['English'] : [];
    if (r() < .45) langs.push(LANGS[1 + Math.floor(r() * 5)]);
    return {id: 'p' + i, name: 'P' + i, power: i < unknown ? null : power, hasPower: i >= unknown, languages: [...new Set(langs)]};
  });
  let prefs = {players: {}, pairs: []};
  const pick = () => 'p' + Math.floor(r() * n);
  for (let g = 0; g < groups; g++) { const a = pick(), b = pick(), c = pick(); prefs = setGroup(prefs, [a, b, c], 'together'); }
  for (let k = 0; k < apart; k++) { const a = pick(), b = pick(); if (a !== b && prefs.relationships?.find(x => (x.a === a && x.b === b) || (x.a === b && x.b === a))?.type !== 'together') prefs = separate(prefs, a, [b]); }
  for (let k = 0; k < preferred; k++) { const a = pick(), b = pick(); if (a !== b) prefs = setRelationship(prefs, a, b, 'preferred'); }
  return {players, prefs};
}
function measure(result, players, prefs, count) {
  if (result.error) return {failed: true, reason: result.error};
  const ctx = constraintContext(prefs, players.map(p => p.id));
  const totals = {}, sizes = {};
  for (const p of players) { const t = result.teams[p.id]; sizes[t] = (sizes[t] || 0) + 1; totals[t] = (totals[t] || 0) + (p.hasPower ? p.power : 0); }
  const v = Object.values(totals), s = Object.values(sizes);
  let unshared = 0;
  for (const a of players) for (const b of players) if (a.id < b.id && result.teams[a.id] === result.teams[b.id] && a.languages.length && b.languages.length && !a.languages.some(l => b.languages.includes(l))) unshared++;
  const splitPreferred = ctx.preferred.filter(([a, b]) => result.teams[a] !== result.teams[b]).length;
  return {failed: false, hard: violations(ctx, result.teams).length, spreadPct: (Math.max(...v) - Math.min(...v)) / Math.max(...v) * 100,
    sizeGap: Math.max(...s) - Math.min(...s), teams: Object.keys(sizes).length === count, unshared, splitPreferred};
}
const rows = [];
for (const [label, opts] of [['standard', {}], ['heavy constraints', {groups: 4, apart: 8}], ['no relationships', {groups: 0, apart: 0, preferred: 0}]])
  for (const count of [3, 4, 5]) for (let seed = 1; seed <= 20; seed++) {
    const {players, prefs} = fixture(seed * 101 + count, opts);
    for (const [name, fn] of [['existing greedy', legacyBalanceEventSquads], ['deployed solve', deployedSolve], ['proposed', balanceEventSquads]]) {
      const t = performance.now();
      let result; try { result = fn({players, count, leaderIds: [], plan: {}, preferences: prefs, seed}); } catch (e) { result = {error: String(e)}; }
      rows.push({label, count, seed, name, ms: performance.now() - t, ...measure(result, players, prefs, count)});
    }
  }
const summary = {};
for (const r of rows) {
  const k = r.label + ' · ' + r.name, s = summary[k] ??= {runs: 0, failures: 0, hardViolationRuns: 0, hardViolations: 0, spread: [], sizeGap: 0, unshared: 0, splitPreferred: 0, ms: []};
  s.runs++; if (r.failed) { s.failures++; continue; }
  s.hardViolations += r.hard; if (r.hard) s.hardViolationRuns++; s.spread.push(r.spreadPct); s.sizeGap = Math.max(s.sizeGap, r.sizeGap); s.unshared += r.unshared; s.splitPreferred += r.splitPreferred; s.ms.push(r.ms);
}
const med = a => { const b = [...a].sort((x, y) => x - y); return b.length ? b[Math.floor(b.length / 2)] : null; };
const table = Object.entries(summary).map(([k, s]) => ({fixture: k, runs: s.runs, failures: s.failures, runsWithHardViolations: s.hardViolationRuns, hardViolations: s.hardViolations,
  medianSpreadPct: +med(s.spread)?.toFixed(2), worstSpreadPct: +Math.max(...s.spread).toFixed(2), maxSizeGap: s.sizeGap,
  meanUnsharedLanguagePairs: +(s.unshared / (s.runs - s.failures)).toFixed(1), meanSplitPreferred: +(s.splitPreferred / (s.runs - s.failures)).toFixed(2),
  medianMs: +med(s.ms).toFixed(1), maxMs: +Math.max(...s.ms).toFixed(1)}));
console.log(JSON.stringify({node: process.version, generated: new Date().toISOString(), table}, null, 1));
