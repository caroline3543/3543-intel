// Foundry V4: readiness is derived from plan data, never from which screens were visited.
// Pure and deterministic. `plan` is one planner slot (see eventPlanner.plannerSlot) and may carry `plan.v4`.
import {EVENT_LIMITS} from '../eventPlanner.js';
import {staleCount, basisOf} from './battlePlan.js';
import {strategySteps, STRATEGY_STEPS} from './strategy.js';

export const STAGES = Object.freeze([['players','Players'],['strategy','Strategy'],['teams','Teams'],['plan','Plan'],['review','Review']]);
export const stageLabel = id => STAGES.find(([key]) => key === id)?.[1] || id;

const rankedOf = (strategy, phase) => strategy?.phases?.[phase]?.ranked || [];

const STEP_LABEL = {teams:'Confirm teams', rank:'Rank buildings', assign:'Assign teams', main:'Plan main battle'};
const STEP_HINT = {teams:'Next: choose how many teams and check their colours.', rank:'Next: put the buildings in order of importance.', assign:'Next: give each building a team.', main:'Next: set what changes after 15 minutes.'};
const strategyTask = steps => ({label:STEP_LABEL[steps.current], go:'strategy', hint:STEP_HINT[steps.current], step:steps.current});
const STEP_DETAIL = {teams:() => 'Teams not confirmed', rank:() => 'Priorities not saved', assign:steps => steps.openingMissing + ' buildings without a team', main:steps => steps.mainMissing ? steps.mainMissing + ' main battle buildings without a team' : 'Main battle not confirmed'};

export function foundryReadiness(plan = {}, {power = plan.powerByPlayer || {}} = {}) {
  const v4 = plan.v4 || {};
  const registrations = plan.registrations || {}, teams = plan.teams || {};
  const combatants = Object.keys(registrations).filter(id => registrations[id] === 'join');
  const subs = Object.keys(registrations).filter(id => registrations[id] === 'sub');
  const missingPower = combatants.filter(id => power[id] == null).length;
  const allocated = combatants.filter(id => teams[id]).length;
  const accepted = v4.accepted || {};
  const strategy = v4.strategy;
  const steps = strategySteps(strategy, plan.teamCount);
  const openingSet = steps.done.assign, mainConfirmed = steps.done.main;
  const battle = v4.battle || {};
  const stale = Object.values(battle.messages || {}).filter(message => message.stale).length + staleCount(plan) + (battle.reviewedBasis && battle.reviewedBasis !== basisOf(plan) ? 1 : 0);
  const unallocated = combatants.length - allocated;
  const limits = EVENT_LIMITS.foundry;

  const stages = {
    players: combatants.length === 0 ? {state:'todo', detail:'No combatants yet'}
      : combatants.length < limits.join && !accepted.players ? {state:'partial', detail:combatants.length + '/' + limits.join + ' combatants'}
      : {state:'done', detail:combatants.length + '/' + limits.join + ' combatants' + (combatants.length < limits.join ? ' · accepted' : '')},
    strategy: steps.complete ? {state:'done', detail:'Teams, priorities and assignments confirmed'}
      : !steps.done.teams && !strategy?.phases?.opening?.ranked?.length ? {state:'todo', detail:'Teams not confirmed'}
      : {state:'partial', detail:STEP_DETAIL[steps.current](steps)},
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
  else if (!steps.complete) next = strategyTask(steps);
  else if (allocated === 0 || (unallocated > 0 && !accepted.teams)) next = task('Generate teams', 'teams', 'Up next: allocate players to your teams.');
  else if (!battle.reviewedAt || stale) next = task('Review battle plan', 'plan', stale ? 'Some instructions changed with the plan.' : 'Up next: check assignments and instructions.');
  else if (!battle.sharedAt) next = task('Share battle plan', 'plan', 'Ready to share with players.');
  else next = task('Review the battle', 'review', 'Optional: record what happened for next time.');

  const order = STAGES.map(([id]) => id);
  const currentIndex = order.indexOf(next.go);
  const done = order.slice(0, 4).filter(id => stages[id].state === 'done').length;
  return {stages, steps, next, combatants:combatants.length, subs:subs.length, missingPower, unallocated, ready:done === 4, doneCount:done, nextStageIndex:currentIndex};
}

// The action follows the workspace the organiser is in, as long as that workspace's own task can be done now. Otherwise
// it falls back to the earliest unfinished task and says why.
const order = STRATEGY_STEPS.map(([id]) => id);
const NEXT_STEP = {teams:'Next: confirm teams', rank:'Next: rank buildings', assign:'Next: assign teams', main:'Next: main battle'};

// Strategy actions follow the step being viewed. A step that is not finished offers its own decision; a finished one offers
// the first unfinished step. Nothing is offered as done because a default exists.
function strategyAction(readiness, ctx) {
  const {steps} = readiness;
  const view = order.indexOf(ctx.step) < 0 || order.indexOf(ctx.step) > order.indexOf(steps.current === 'done' ? 'main' : steps.current) ? (steps.current === 'done' ? 'main' : steps.current) : ctx.step;
  if (!steps.done[view]) {
    if (view === 'teams') return {label:'Confirm teams', click:'[data-fv4-confirm-teams]', go:'strategy', disabled:!ctx.countChosen, hint:ctx.countChosen ? 'Suggested colours are not saved until you confirm.' : 'Choose how many teams first.'};
    if (view === 'rank') return {label:'Save this order', click:'[data-fv4-save-order]', go:'strategy', hint:'This order is only a suggestion until you save it.'};
    if (view === 'assign') return {label:'Apply suggested teams', click:'[data-fv4-apply-suggested]', go:'strategy', hint:steps.openingMissing + ' building' + (steps.openingMissing === 1 ? ' has' : 's have') + ' no team yet. You can still change each one.'};
    if (steps.mainMissing) return {label:'Apply suggested teams', click:'[data-fv4-apply-suggested]', go:'strategy', hint:steps.mainMissing + ' building' + (steps.mainMissing === 1 ? ' has' : 's have') + ' no team after 15 minutes.'};
    return {label:'Confirm main battle', click:'[data-fv4-confirm-main]', go:'strategy', hint:'Confirms the order, handover and looting for after 15 minutes.'};
  }
  if (!steps.complete) return {label:NEXT_STEP[steps.current], go:'strategy', step:steps.current, hint:STEP_HINT[steps.current]};
  return {label:'Continue to teams', go:'teams', hint:'Strategy is confirmed. Next: put players on teams.'};
}

export function actionFor(readiness, currentStage, plan = {}, ctx = {}) {
  const {next, stages, combatants, steps} = readiness;
  const battle = plan.v4?.battle || {};
  if (currentStage === 'players') {
    if (combatants === 0) return {label:'Add players', go:'players', hint:'Register combatants to start.', focus:true};
    if (!steps.complete) return {label:'Continue to strategy', go:'strategy', hint:'Next: ' + STEP_HINT[steps.current].replace('Next: ', '')};
    return {label:'Continue to teams', go:'teams', hint:'Players are in. Strategy is confirmed.'};
  }
  if (currentStage === 'strategy') return strategyAction(readiness, ctx);
  if (currentStage === 'teams') {
    if (combatants === 0) return {label:'Add players', go:'players', hint:'Teams need players first.'};
    if (!steps.done.teams) return {label:'Confirm teams', go:'strategy', step:'teams', hint:'Choose the number of teams first.'};
    if (stages.teams.state !== 'done') return {label:'Generate teams', go:'teams', generate:true,
      hint:steps.complete ? 'Fills teams using your building priorities. You can check it before applying.' : 'Strategy is not finished, so teams can only be balanced by power.'};
    return {label:'Continue to battle plan', go:'plan', hint:steps.complete ? 'Teams are ready.' : 'Strategy is not finished yet.'};
  }
  if (currentStage === 'plan') {
    if (!steps.complete) return {...strategyTask(steps), hint:'The plan needs a confirmed strategy first.'};
    if (stages.teams.state === 'todo') return {label:'Generate teams', go:'teams', hint:'The plan needs teams first.'};
    if (!battle.reviewedAt || next.label === 'Review battle plan') return {label:'Mark plan reviewed', go:'plan', hint:'Read the messages first. Nothing is shared yet.'};
    return !battle.sharedAt ? {label:'Share battle plan', go:'plan', hint:'Copies every player message.'} : {label:'Go to review', go:'review', hint:'Shared. After the battle, record what happened.'};
  }
  if (currentStage === 'review') return {label:'Save review', go:'review', hint:'Optional. Notes stay private to organisers.', local:true};
  return next;
}
