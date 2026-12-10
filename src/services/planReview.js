// Derived "Review plan" model. Pure and read-only: it looks at the plan as it is now and reports which
// requirements are met. Nothing is stored, so there is no confirmation state to merge or to go stale.
//
// Roster capacity is deliberately not a criterion: an incomplete roster can still be ready for battle.
// Criteria match slotReadiness in eventOverview.js (start time, combatants, teams, players to review).
const plural = (count, one, many = one + 's') => count + ' ' + (count === 1 ? one : many);

export function reviewPlan({plan = {}, start = null, kind = 'canyon', crossLegionConflicts = 0} = {}) {
  const registrations = plan.registrations || {};
  const combatants = Object.keys(registrations).filter(id => registrations[id] === 'join');
  const substitutes = Object.values(registrations).filter(role => role === 'sub').length;
  const teamOf = id => plan.teams?.[id];
  const withoutTeam = combatants.filter(id => !teamOf(id)).length;
  const teamsUsed = new Set(combatants.map(teamOf).filter(Boolean)).size;
  const toReview = Object.keys(plan.review || {}).length;
  const items = [
    {id:'time', met:start !== null && start !== undefined, label:'Battle time', open:'Set the battle time', view:'players'},
    {id:'players', met:combatants.length > 0, label:'Players',
      detail:plural(combatants.length, 'combatant') + ', ' + plural(substitutes, 'substitute'), open:'Add combatants', view:'players'},
    {id:'teams', met:combatants.length > 0 && withoutTeam === 0, label:'Teams',
      detail:plural(teamsUsed, 'team') + ' prepared', open:combatants.length ? plural(withoutTeam, 'combatant') + ' without a team' : 'Prepare teams', view:'teams'}
  ];
  // Foundry buildings follow the team, so they are in order whenever every combatant has a team.
  if (kind === 'foundry') items.push({id:'buildings', met:combatants.length > 0 && withoutTeam === 0, label:'Buildings',
    detail:'Assigned from teams', open:'Teams must be prepared first', view:'teams'});
  if (toReview) items.push({id:'review', met:false, label:'Players to review', open:plural(toReview, 'player') + ' to review', view:'players'});
  if (crossLegionConflicts) items.push({id:'conflicts', met:false, label:'Registrations', open:plural(crossLegionConflicts, 'player') + ' registered in two legions', view:'players'});
  const ready = items.every(item => item.met);
  return {ready, headline:ready ? 'Ready for battle' : 'Review plan', items,
    open:items.filter(item => !item.met), capacity:{combatants:combatants.length, substitutes}};
}

// Plain text for alliance chat. Uses only recorded plan data; never states anything unconfirmed.
export function battleInstructions({title, alliance, legion, startLabel, teams = []}) {
  const head = [title, [alliance, 'Legion ' + legion, startLabel].filter(Boolean).join(' · ')].filter(Boolean).join('\n');
  return [head, ...teams.map(team => team.name.toUpperCase() + ' TEAM\n' + team.players.join(', '))].join('\n\n');
}
