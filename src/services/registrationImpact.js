// Targeted impact of a registration change on prepared teams. Pure: compares the plan before and after.
// Nothing is rebuilt or rebalanced. "kept" is only true when the data shows every other combatant's team,
// building, lock and manual placement is identical, so the message can never over-promise.
const plural = (count, one, many = one + 's') => count + ' ' + (count === 1 ? one : many);
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const isJoin = (plan, id) => plan?.registrations?.[id] === 'join';

export function registrationImpact(before = {}, after = {}) {
  const ids = [...new Set([...Object.keys(before.registrations || {}), ...Object.keys(after.registrations || {})])];
  const withdrawn = ids.filter(id => isJoin(before, id) && !isJoin(after, id)).map(id => ({id, team:before.teams?.[id] || null}));
  const added = ids.filter(id => !isJoin(before, id) && isJoin(after, id));
  const untouched = ids.filter(id => isJoin(before, id) && isJoin(after, id));
  const kept = before.teamCount === after.teamCount && untouched.every(id =>
    same(before.teams?.[id], after.teams?.[id]) && same(before.assignments?.[id], after.assignments?.[id]) &&
    same(before.teamLocks?.[id], after.teamLocks?.[id]) && same(before.manualTeams?.[id], after.manualTeams?.[id]));
  const teams = [...new Set(withdrawn.map(item => item.team).filter(Boolean))];
  const prepared = Object.keys(before.teams || {}).length > 0;
  return {withdrawn, added, teams, kept, relevant:prepared && (withdrawn.some(item => item.team) || added.length > 0)};
}

export function impactMessage(impact, teamTitle = name => name) {
  const parts = [];
  const placed = impact.withdrawn.filter(item => item.team);
  if (placed.length === 1) parts.push((placed[0] && 'One combatant withdrew from ' + teamTitle(placed[0].team) + ' team.'));
  else if (placed.length > 1) parts.push(plural(placed.length, 'combatant') + ' withdrew: ' +
    impact.teams.map(team => placed.filter(item => item.team === team).length + ' from ' + teamTitle(team) + ' team').join(', ') + '.');
  if (impact.added.length) parts.push(plural(impact.added.length, 'combatant') + ' added without a team.');
  return parts.join(' ');
}
