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
export function actionFor(readiness, currentStage, plan = {}) {
  const {next, stages, combatants} = readiness;
  const strategyReady = stages.strategy.state !== 'todo';
  if (currentStage === 'players' && next.go === 'strategy' && next.label === 'Set building priorities') return {...next, label:'Continue to strategy'};
  if (currentStage === 'review') return {label:'Save & next', go:'review', hint:'Optional performance and coordination review.', local:true};
  if (currentStage === 'teams' && combatants > 0 && stages.teams.state !== 'done')
    return {label:'Generate teams', go:'teams', hint:strategyReady ? 'Allocate players to your teams, then check the preview.' : 'Priorities are not set yet, so teams will be balanced by power.', generate:true};
  if (currentStage === 'plan' && stages.teams.state !== 'todo') {
    const battle = plan.v4?.battle || {};
    return !battle.reviewedAt || next.label === 'Review battle plan'
      ? {label:'Review battle plan', go:'plan', hint:'Check the messages, then mark the plan reviewed.'}
      : !battle.sharedAt ? {label:'Share battle plan', go:'plan', hint:'Copies every player message.'} : next;
  }
  return next;
}
