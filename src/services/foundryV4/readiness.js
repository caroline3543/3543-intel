// Foundry V4: readiness is derived from plan data, never from which screens were visited.
// Pure and deterministic. `plan` is one planner slot (see eventPlanner.plannerSlot) and may carry `plan.v4`.
import {EVENT_LIMITS} from '../eventPlanner.js';
import {staleCount, basisOf} from './battlePlan.js';

export const STAGES = Object.freeze([['players','Players'],['strategy','Strategy'],['teams','Teams'],['plan','Plan'],['review','Review']]);
export const stageLabel = id => STAGES.find(([key]) => key === id)?.[1] || id;

const rankedOf = (strategy, phase) => strategy?.phases?.[phase]?.ranked || [];

export function foundryReadiness(plan = {}, {power = plan.powerByPlayer || {}} = {}) {
  const v4 = plan.v4 || {};
  const registrations = plan.registrations || {}, teams = plan.teams || {};
  const combatants = Object.keys(registrations).filter(id => registrations[id] === 'join');
  const subs = Object.keys(registrations).filter(id => registrations[id] === 'sub');
  const missingPower = combatants.filter(id => power[id] == null).length;
  const allocated = combatants.filter(id => teams[id]).length;
  const accepted = v4.accepted || {};
  const strategy = v4.strategy;
  const openingSet = rankedOf(strategy, 'opening').length > 0;
  const mainConfirmed = Boolean(strategy?.mainConfirmed || strategy?.phases?.main?.customised);
  const battle = v4.battle || {};
  const stale = Object.values(battle.messages || {}).filter(message => message.stale).length + staleCount(plan) + (battle.reviewedBasis && battle.reviewedBasis !== basisOf(plan) ? 1 : 0);
  const unallocated = combatants.length - allocated;
  const limits = EVENT_LIMITS.foundry;

  const stages = {
    players: combatants.length === 0 ? {state:'todo', detail:'No combatants yet'}
      : combatants.length < limits.join && !accepted.players ? {state:'partial', detail:combatants.length + '/' + limits.join + ' combatants'}
      : {state:'done', detail:combatants.length + '/' + limits.join + ' combatants' + (combatants.length < limits.join ? ' · accepted' : '')},
    strategy: !openingSet ? {state:'todo', detail:'No building priorities'}
      : !mainConfirmed ? {state:'partial', detail:'Main battle not reviewed'}
      : {state:'done', detail:'Opening and main battle set'},
    teams: combatants.length === 0 ? {state:'todo', detail:'Needs players'}
      : allocated === 0 ? {state:'todo', detail:'No teams yet'}
      : unallocated > 0 && !accepted.teams ? {state:'partial', detail:unallocated + ' not on a team'}
      : {state:'done', detail:allocated + ' on teams' + (unallocated ? ' · ' + unallocated + ' left out on purpose' : '')},
    plan: !battle.reviewedAt ? {state:'todo', detail:'Plan not reviewed'}
      : stale ? {state:'partial', detail:stale + ' message' + (stale === 1 ? '' : 's') + ' out of date'}
      : !battle.sharedAt ? {state:'partial', detail:'Not shared yet'}
      : {state:'done', detail:'Shared'},
    review: {state:Object.keys(v4.review?.performance || {}).length ? 'partial' : 'todo', detail:'After the battle'},
  };

  // One dominant next action. The first unfinished pre-battle task wins; labels say what will happen.
  const task = (label, go, hint, extra = {}) => ({label, go, hint, ...extra});
  let next;
  if (combatants.length === 0) next = task('Add players', 'players', 'Up next: register combatants and substitutes.');
  else if (!openingSet) next = task('Set building priorities', 'strategy', 'Up next: rank buildings and give each one a team.');
  else if (!mainConfirmed) next = task('Plan main battle', 'strategy', 'Up next: confirm what changes after 15 minutes.', {phase:'main'});
  else if (allocated === 0 || (unallocated > 0 && !accepted.teams)) next = task('Generate teams', 'teams', 'Up next: allocate players to your teams.');
  else if (!battle.reviewedAt || stale) next = task('Review battle plan', 'plan', stale ? 'Some instructions changed with the plan.' : 'Up next: check assignments and instructions.');
  else if (!battle.sharedAt) next = task('Share battle plan', 'plan', 'Ready to share with players.');
  else next = task('Review the battle', 'review', 'Optional: record what happened for next time.');

  const order = STAGES.map(([id]) => id);
  const currentIndex = order.indexOf(next.go);
  const done = order.slice(0, 4).filter(id => stages[id].state === 'done').length;
  return {stages, next, combatants:combatants.length, subs:subs.length, missingPower, unallocated, ready:done === 4, doneCount:done, nextStageIndex:currentIndex};
}

// The action follows the workspace the organiser is in, as long as that workspace's own task can be done now. Otherwise
// it falls back to the earliest unfinished task and says why.
export function actionFor(readiness, currentStage, plan = {}, ctx = {}) {
  const {next, stages, combatants} = readiness;
  const strategyReady = stages.strategy.state !== 'todo';
  const battle = plan.v4?.battle || {};
  if (currentStage === 'players') {
    if (combatants === 0) return {label:'Add players', go:'players', hint:'Register combatants to start.', focus:true};
    if (next.go === 'strategy') return {label:'Continue to strategy', go:'strategy', hint:'Next: choose which buildings matter most.'};
    return {label:'Continue to teams', go:'teams', hint:'Players are in. Strategy is already set.'};
  }
  if (currentStage === 'strategy') {
    if (!plan.v4?.strategy) return {label:'Save priorities', click:'[data-fv4-use-recommended]', go:'strategy', hint:'The recommended order is shown but not saved yet.'};
    if (stages.strategy.state !== 'done') return ctx.phase === 'main'
      ? {label:'Confirm main battle', click:'[data-fv4-confirm-main]', go:'strategy', hint:'Confirms this order for after 15 minutes.'}
      : {label:'Next: after 15 minutes', go:'strategy', phase:'main', hint:'Opening is set. Check what changes at 15 minutes.'};
    return stages.teams.state === 'done' ? next : {label:'Continue to teams', go:'teams', hint:'Strategy is set. Next: put players on teams.'};
  }
  if (currentStage === 'teams') {
    if (combatants === 0) return {label:'Add players', go:'players', hint:'Teams need players first.'};
    if (stages.teams.state !== 'done') return {label:'Generate teams', go:'teams', hint:strategyReady ? 'Fills teams using your building priorities. You can check it before applying.' : 'No priorities yet, so teams will be balanced by power.', generate:true};
    return {label:'Continue to battle plan', go:'plan', hint:stages.strategy.state === 'done' ? 'Teams are ready.' : 'Main battle strategy is not confirmed yet.'};
  }
  if (currentStage === 'plan') {
    if (stages.teams.state === 'todo') return {label:'Generate teams', go:'teams', hint:'The plan needs teams first.'};
    if (!battle.reviewedAt || next.label === 'Review battle plan') return {label:'Mark plan reviewed', go:'plan', hint:'Read the messages first. Nothing is shared yet.'};
    return !battle.sharedAt ? {label:'Share battle plan', go:'plan', hint:'Copies every player message.'} : {label:'Go to review', go:'review', hint:'Shared. After the battle, record what happened.'};
  }
  if (currentStage === 'review') return {label:'Save review', go:'review', hint:'Optional. Notes stay private to organisers.', local:true};
  return next;
}
