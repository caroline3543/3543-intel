import {TEAM_NAMES} from '../../../src/services/eventPlanner.js';
import {constraintContext} from '../../../src/services/foundry/constraints.js';
import {allocate} from '../../../src/services/foundry/solver.js';

// Foundry programme: constraint-first allocation (must stay together, keep apart, locks, capacity, explicit sizes are
// hard; power targets, languages and preferred pairs are soft). Same input and output shape as the earlier balancer,
// which remains below as `legacyBalanceEventSquads` for benchmarks on identical fixtures.
export function balanceEventSquads({players, count, leaderIds, plan, preferences, preserveAll = false, preferencesEnabled = true,
  sizes = {}, weights = {}, objective = 'balanced', seed = 1, timeLimitMs = 1500, capacity = {}}) {
  const colours = TEAM_NAMES.slice(0, count);
  const roster = new Map(players.map(player => [player.id, player]));
  if (![2,3,4,5,6].includes(count) || leaderIds.length > count || new Set(leaderIds).size !== leaderIds.length || leaderIds.some(id => !roster.has(id)))
    return {error:'Choose eligible combatant leaders and a valid team count.'};
  const locks = {}, manual = {}, fixed = {};
  for (const [id, colour] of Object.entries(plan.teams ?? {})) {
    if (!roster.has(id)) continue;
    const locked = plan.teamLocks?.[id], moved = plan.manualTeams?.[id];
    if (!locked && !moved && !preserveAll) continue;
    if (!colours.includes(colour)) return {error:'Move players off removed teams and unlock any locked assignments before reducing team count.'};
    if (locked) locks[id] = true;
    if (moved) manual[id] = true;
    fixed[id] = colour;
  }
  const leaders = {};
  for (const id of leaderIds) if (fixed[id]) {
    if (leaders[fixed[id]]) return {error:'Two selected leaders already have protected assignments on the same team.'};
    leaders[fixed[id]] = id;
  }
  for (const id of leaderIds) if (!fixed[id]) { const colour = colours.find(c => !leaders[c]); leaders[colour] = id; }
  // Hard rules always apply; switching preferences off only removes the soft objectives.
  const ctx = constraintContext(preferences || {}, [...roster.keys()]);
  if (!preferencesEnabled) ctx.preferred = [];
  const result = allocate({players: [...roster.values()].map(p => ({id: p.id, power: p.hasPower === false ? null : (Number.isFinite(p.power) ? p.power : null), languages: preferencesEnabled ? p.languages || [] : []})),
    teamIds: colours, ctx, sizes, weights, capacity, locks: fixed, leaders, objective, seed, timeLimitMs,
    previous: preserveAll ? plan.teams : null});
  if (result.status !== 'ok') return {error: result.status === 'timeout' ? 'Couldn’t find a valid allocation in time. Your current teams are unchanged.'
    : 'No valid allocation found. ' + result.issues.map(i => i.message).join(' '), status: result.status, issues: result.issues};
  const members = Object.fromEntries(colours.map(c => [c, []]));
  for (const [id, colour] of Object.entries(result.teams)) members[colour].push(roster.get(id));
  return {teams: result.teams, members, leaders, locks, manual, explanation: result.explanation, metrics: result.metrics, runtimeMs: result.runtimeMs};
}

export function legacyBalanceEventSquads({players, count, leaderIds, plan, preferences, preserveAll = false, preferencesEnabled = true}) {
  const colours = TEAM_NAMES.slice(0, count);
  const roster = new Map(players.map(player => [player.id, player]));
  const teams = {}, leaders = {}, members = Object.fromEntries(colours.map(colour => [colour, []]));
  const totals = Object.fromEntries(colours.map(colour => [colour, 0]));
  const locks = {}, manual = {};
  if (![2,3,4,5,6].includes(count) || leaderIds.length > count || new Set(leaderIds).size !== leaderIds.length || leaderIds.some(id => !roster.has(id))) {
    return {error:'Choose eligible combatant leaders and a valid team count.'};
  }
  const put = (player, colour) => {
    teams[player.id] = colour;
    members[colour].push(player);
    totals[colour] += player.hasPower ? player.power : 0;
  };
  for (const [id, colour] of Object.entries(plan.teams ?? {})) {
    if (!roster.has(id)) continue;
    const locked = plan.teamLocks?.[id], moved = plan.manualTeams?.[id];
    if (!locked && !moved && !preserveAll) continue;
    if (!colours.includes(colour)) return {error:'Move players off removed teams and unlock any locked assignments before reducing team count.'};
    if (locked) locks[id] = true;
    if (moved) manual[id] = true;
    put(roster.get(id), colour);
  }
  for (const id of leaderIds) {
    if (!teams[id]) continue;
    const colour = teams[id];
    if (leaders[colour]) return {error:'Two selected leaders already have protected assignments on the same team.'};
    leaders[colour] = id;
  }
  for (const id of leaderIds) {
    if (teams[id]) continue;
    const colour = colours.find(candidate => !leaders[candidate]);
    leaders[colour] = id;
    put(roster.get(id), colour);
  }
  const links = [...(preferences.pairs ?? []), ...(preferences.groups ?? []).map(group => group.memberIds)]
    .filter(Array.isArray).map(group => new Set(group.map(String)));
  const affinity = (player, colour) => preferencesEnabled ? members[colour].reduce((score, other) => score
    + (links.some(group => group.has(player.id) && group.has(other.id)) ? 2 : 0)
    + (player.languages?.some(language => other.languages?.includes(language)) ? 1 : 0), 0) : 0;
  const cap = Math.ceil(roster.size / count);
  const ranked = [...roster.values()].sort((a,b) => Number(b.hasPower)-Number(a.hasPower) || b.power-a.power || a.name.localeCompare(b.name));
  for (const player of ranked) {
    if (teams[player.id]) continue;
    const available = colours.filter(colour => members[colour].length < cap);
    const empty = available.filter(colour => !members[colour].length);
    const floor = Math.floor(roster.size / count);
    const remaining = roster.size - Object.keys(teams).length;
    const deficit = colours.reduce((sum, colour) => sum + Math.max(0, floor - members[colour].length), 0);
    const underfilled = available.filter(colour => members[colour].length < floor);
    const choices = remaining <= deficit && underfilled.length ? underfilled : empty.length ? empty : available.length ? available : colours;
    const minimum = Math.min(...choices.map(colour => totals[colour]));
    const viable = choices.filter(colour => totals[colour] <= minimum + Math.max(1, minimum * .05));
    viable.sort((a,b) => affinity(player,b)-affinity(player,a) || totals[a]-totals[b] || members[a].length-members[b].length);
    put(player, viable[0]);
  }
  // Improve power spread through swaps that preserve headcount and protected assignments.
  const protectedIds = new Set([...leaderIds, ...Object.keys(locks), ...Object.keys(manual)]);
  const powerOf = player => player.hasPower ? player.power : 0;
  const score = values => Math.max(...values)-Math.min(...values);
  if (!preserveAll) for (let pass=0; pass<100; pass++) {
    let best=null, bestScore=score(Object.values(totals));
    for (let i=0;i<colours.length;i++) for(let j=i+1;j<colours.length;j++) {
      const a=colours[i], b=colours[j];
      for(const p of members[a]) for(const q of members[b]) {
        if(protectedIds.has(p.id)||protectedIds.has(q.id)) continue;
        const delta=powerOf(q)-powerOf(p);
        const next=score(colours.map(c=>totals[c]+(c===a?delta:c===b?-delta:0)));
        if(next>=bestScore) continue;
        // Do not sacrifice existing language or teammate affinity.
        const relationshipCounts = (player, colour, exclude) => members[colour].reduce((counts, other) => {
          if(other.id===player.id || other.id===exclude) return counts;
          counts[0]+=Number(links.some(group=>group.has(String(player.id))&&group.has(String(other.id))));
          counts[1]+=Number(Boolean(player.languages?.some(l=>other.languages?.includes(l))));
          return counts;
        },[0,0]);
        if(preferencesEnabled) {
          const pa=relationshipCounts(p,a), qb=relationshipCounts(q,b);
          const pb=relationshipCounts(p,b,q.id), qa=relationshipCounts(q,a,p.id);
          if(pb.some((value,k)=>value+qa[k]<pa[k]+qb[k])) continue;
        }
        best={a,b,p,q,delta};bestScore=next;
      }
    }
    if(!best) break;
    const {a,b,p,q,delta}=best;
    members[a][members[a].indexOf(p)]=q;
    members[b][members[b].indexOf(q)]=p;
    teams[p.id]=b;teams[q.id]=a;totals[a]+=delta;totals[b]-=delta;
  }
  return {teams, members, leaders, locks, manual};
}
