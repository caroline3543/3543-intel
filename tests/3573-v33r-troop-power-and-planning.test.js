// Reusable Event Planners V3.3 refinement: exact Foundry troop power, comparison, language chips, save status, stages.
import test from 'node:test';
import assert from 'node:assert/strict';
import {plannerKey,plannerSlot,updateEventPlanner,formatPlannerPower} from '../src/services/eventPlanner.js';
import {plannerSlotWithPower,sharedPower} from '../src/services/eventPower.js';
import {teamTotals,teamDefs,projectAssignments,previewImpact,balancePreview,announcement,planFingerprint,applyTeamOp,combatantFingerprint} from '../src/services/teamPlanning.js';
import {formatTroopPower,formatPowerDifference,formatPercentage,compareTeams,languageChips,languageText,saveStatus,planStage} from '../src/services/troopPower.js';
import {displayedPlanAttribution} from '../roster-site/src/confirmedPlanAttribution.js';
import {fixture,BLUE,YELLOW,sum} from './helpers/v33rFixture.mjs';

const entries=(workspace,legion=2)=>{
  const slot=plannerSlotWithPower(workspace.foundry,'foundry','ARC',legion,workspace.players);
  return {slot,joined:workspace.players.map(p=>{const value=slot.powerByPlayer?.[p.id];return {id:p.id,name:p.username,power:value??null,hasPower:value!=null,languages:p.languages}}).filter(p=>slot.registrations[p.id]==='join')};
};
let n=0;const id=()=>'op-'+String(++n).padStart(8,'0');

test('Foundry power is exact, comma separated and never abbreviated; Canyon keeps millions and billions', () => {
  assert.equal(formatTroopPower(35421,'foundry'),'35,421');
  assert.equal(formatTroopPower(13467,'foundry'),'13,467');
  assert.equal(formatTroopPower(35306,'foundry'),'35,306');
  assert.equal(formatTroopPower(946105130,'foundry'),'946,105,130');
  assert.doesNotMatch(formatTroopPower(35421,'foundry'),/[KMB]/);
  assert.equal(formatTroopPower(946105130,'canyon'),'946.11M');
  assert.equal(formatTroopPower(1251234567,'canyon'),'1.25B');
  assert.equal(formatTroopPower(35421,'canyon'),formatPlannerPower(35421,'canyon'),'Canyon formatting is the existing one');
  assert.equal(formatPowerDifference(-115,'foundry'),'115');
});
test('missing power is unrecorded, not zero; an explicit zero is a reading', () => {
  for(const value of [null,undefined,'',NaN])assert.equal(formatTroopPower(value,'foundry'),'Not recorded');
  assert.equal(formatTroopPower(0,'foundry'),'0');
});

test('the brief: Blue 35,421, Yellow 35,306, difference 115, read through the shared Legion 1 record', () => {
  const workspace=fixture();
  const {slot,joined}=entries(workspace);
  assert.equal(slot.powerByPlayer.p0,13467,'values recorded through Legion 1 appear in Legion 2 unchanged (no scaling)');
  const totals=teamTotals(slot,joined);
  assert.equal(totals.Blue.power,35421);assert.equal(totals.Yellow.power,35306);
  assert.equal(totals.Blue.count,6);assert.equal(totals.Yellow.count,6);
  assert.equal(sum(BLUE),35421);assert.equal(sum(YELLOW),35306);
  const compare=compareTeams(teamDefs(slot),totals);
  assert.equal(compare.difference,115);
  assert.equal(compare.strongest.id,'Blue');assert.equal(compare.weakest.id,'Yellow');
  assert.equal(formatTroopPower(compare.rows[0].power,'foundry'),'35,421');
  assert.equal(formatPercentage(compare.fraction),'0.3%','defined as difference ÷ strongest team');
  assert.ok(Math.abs(compare.fraction-115/35421)<1e-12);
});
test('players are never double counted, and a legion only counts its own combatants', () => {
  const workspace=fixture();
  const {slot,joined}=entries(workspace);
  const doubled=[...joined,...joined];
  const totals=teamTotals(slot,doubled);
  assert.equal(totals.Blue.power,35421);assert.equal(totals.Blue.count,6);
  // Legion 1 registers the spare players; Legion 2's totals do not change even though the power record is shared.
  const first=workspace.foundry.eventPlans[plannerKey('foundry','ARC',1)];
  first.registrations={p12:'join',p13:'join'};first.registeredUnder={p12:'ARC',p13:'ARC'};first.teams={p12:'Blue',p13:'Yellow'};
  const again=entries(workspace);
  assert.deepEqual(teamTotals(again.slot,again.joined).Blue,{count:6,power:35421,missing:0});
});
test('editing power in either legion updates the one record; blank values never erase it; teams stay put', () => {
  const workspace=fixture();
  const teams=JSON.stringify(workspace.foundry.eventPlans[plannerKey('foundry','ARC',2)].teams);
  const occ2=workspace.foundry.eventPlans[plannerKey('foundry','ARC',2)].occurrenceId;
  const occ1=workspace.foundry.eventPlans[plannerKey('foundry','ARC',1)].occurrenceId;
  let next=updateEventPlanner(workspace,{kind:'foundry',alliance:'ARC',legion:2,expectedOccurrenceId:occ2,powers:[{id:'p0',value:13500}]});
  assert.equal(plannerSlotWithPower(next.foundry,'foundry','ARC',1,workspace.players).powerByPlayer.p0,13500,'edited in Legion 2, visible in Legion 1');
  next=updateEventPlanner(next,{kind:'foundry',alliance:'ARC',legion:1,expectedOccurrenceId:occ1,powers:[{id:'p1',value:6400}]});
  const l2=entries(next);
  assert.equal(teamTotals(l2.slot,l2.joined).Blue.power,35421+33+36,'team totals recalculate immediately from exact values');
  assert.equal(JSON.stringify(next.foundry.eventPlans[plannerKey('foundry','ARC',2)].teams),teams,'allocations unchanged');
  const blank=updateEventPlanner(next,{kind:'foundry',alliance:'ARC',legion:2,expectedOccurrenceId:occ2,powers:[]});
  assert.equal(plannerSlotWithPower(blank.foundry,'foundry','ARC',2,workspace.players).powerByPlayer.p0,13500);
});
test('registration statuses stay independent between legions', () => {
  const workspace=fixture();
  const a=workspace.foundry.eventPlans[plannerKey('foundry','ARC',1)],b=workspace.foundry.eventPlans[plannerKey('foundry','ARC',2)];
  assert.deepEqual(a.registrations,{});assert.equal(b.registrations.p0,'join');
  const slot1=plannerSlotWithPower(workspace.foundry,'foundry','ARC',1,workspace.players);
  assert.equal(slot1.registrations.p0,undefined);assert.equal(slot1.powerByPlayer.p0,13467,'power is shared, registration is not');
});
test('a new event for the same alliance starts blank', () => {
  const workspace=fixture();
  const other=plannerSlot(workspace.foundry,'foundry','ARC',2);
  const dated={...workspace.foundry,eventPlans:{...workspace.foundry.eventPlans,[plannerKey('foundry','ARC',2)]:{...workspace.foundry.eventPlans[plannerKey('foundry','ARC',2)],date:'2099-02-01'}}};
  assert.ok(other);
  assert.deepEqual(sharedPower(dated,'foundry','ARC',2,workspace.players).values,{},'a different date is a different event with no carried power');
});
test('unrecorded players are listed, not zero-filled, and a team with none recorded stays out of the comparison', () => {
  const workspace=fixture({withoutPower:6});
  const {slot,joined}=entries(workspace);
  const totals=teamTotals(slot,joined);
  assert.equal(totals.Yellow.missing,6);
  const compare=compareTeams(teamDefs(slot),totals);
  assert.equal(compare.rows[1].power,null);
  assert.equal(compare.comparable,false);
  assert.equal(compare.difference,null);
  assert.equal(compare.missing,6);
  assert.equal(compare.rows[1].recorded,0);
});
test('custom targets are reported against the actual share', () => {
  const {slot,joined}=entries(fixture());
  const compare=compareTeams(teamDefs(slot),teamTotals(slot,joined),{Blue:2,Yellow:1});
  assert.ok(Math.abs(compare.target.Blue.share-2/3)<1e-9);
  assert.ok(Math.abs(compare.target.Blue.actual-35421/70727)<1e-9);
  assert.equal(compareTeams(teamDefs(slot),teamTotals(slot,joined),{Blue:1,Yellow:1}).target,null,'equal weights are the even default, not a custom target');
});

test('language chips count players per language without inflating team membership', () => {
  const members=[{languages:['English']},{languages:['English','Spanish']},{languages:[]},{languages:['Traditional Chinese']}];
  const summary=languageChips(members);
  assert.equal(summary.players,4);
  assert.equal(languageText(summary),'EN 2 · ES 1 · ZH-TW 1 · ? 1');
  assert.equal(summary.chips.find(chip=>chip.code==='es').name,'Spanish');
  assert.equal(summary.chips.find(chip=>chip.code==='unknown').name,'Language not recorded');
  assert.ok(summary.chips.reduce((a,c)=>a+c.count,0)>summary.players-summary.unknown,'language counts can exceed players; players stay 4');
});

test('save status uses one vocabulary and only claims Synced after confirmation', () => {
  assert.equal(saveStatus({local:'saving'}).label,'Saving…');
  assert.equal(saveStatus({local:'failed'}).label,'Couldn’t save');
  assert.equal(saveStatus({local:'failed'}).detail,'Changes couldn’t be saved. Try again before leaving.');
  assert.equal(saveStatus({shared:'syncing'}).label,'Syncing…');
  assert.equal(saveStatus({shared:'synced'}).label,'Synced');
  assert.equal(saveStatus({shared:'pending'}).label,'Saved on this device');
  assert.equal(saveStatus({}).label,'Saved on this device','without a shared workspace nothing is claimed as synced');
  const failed=saveStatus({shared:'failed'});
  assert.equal(failed.label,'Sync failed');assert.equal(failed.retry,true);
  assert.equal(failed.detail,'Saved on this device. Other organisers haven’t received your changes.');
  assert.equal(saveStatus({shared:'conflict'}).detail,'Another organiser updated this plan. Review the changes before continuing.');
  assert.equal(saveStatus({local:'saving',shared:'synced'}).label,'Saving…','a local save in flight outranks an older sync result');
});
test('planning stage never says ready while an earlier step is open', () => {
  assert.equal(planStage({hasTeams:false}).label,'Create teams');
  assert.equal(planStage({hasTeams:false,previewReady:true}).label,'Apply teams');
  assert.equal(planStage({hasTeams:true,changes:2}).label,'Review changes');
  assert.equal(planStage({hasTeams:true,foundry:true,unplacedBuildings:3}).label,'Assign buildings');
  assert.equal(planStage({hasTeams:true,foundry:true,unplacedBuildings:0}).label,'Review plan');
  assert.equal(planStage({hasTeams:true,foundry:true,reviewed:true}).label,'Share plan');
  assert.equal(planStage({hasTeams:true,foundry:false,unplacedBuildings:9}).label,'Review plan','Canyon has no buildings step');
  assert.equal(planStage({hasTeams:true,changes:1,foundry:true,unplacedBuildings:3}).label,'Review changes','registration changes come before buildings');
});

test('move and swap projections use exact power and name affected leaders', () => {
  const workspace=fixture();
  const {slot,joined}=entries(workspace);
  slot.teamLeaders={Blue:'p0'};
  const move=projectAssignments(slot,joined,{p0:'Yellow'});
  assert.equal(move.before.Blue.power,35421);assert.equal(move.after.Blue.power,35421-13467);
  assert.equal(move.after.Yellow.power,35306+13467);assert.equal(move.after.Yellow.count,7);
  assert.deepEqual(move.leaders,[{id:'p0',team:'Blue'}]);
  const swap=projectAssignments(slot,joined,{p0:'Yellow',p6:'Blue'});
  assert.equal(swap.after.Blue.power,35421-13467+13000);assert.equal(swap.after.Yellow.power,35306+13467-13000);
  assert.equal(swap.after.Blue.count,6);
});
test('a rebalancing preview reports protected players, building changes and size changes; it goes stale when registration changes', () => {
  const workspace=fixture();
  const {slot,joined}=entries(workspace);
  slot.teamLocks={p1:true};slot.teamLeaders={Yellow:'p6'};slot.assignments={p0:'Prototype Site I',p1:'Boiler Room'};
  const preview=balancePreview(slot,joined,{mode:'even',count:2,leaderIds:['p6']});
  const impact=previewImpact(slot,preview);
  assert.equal(impact.protectedPlayers,1);assert.equal(impact.protectedLeaders,1);
  assert.ok(Array.isArray(impact.teamsAffected));
  assert.ok(preview.changed.every(change=>change.id!=='p1'),'locked player is never moved');
  const before=combatantFingerprint(slot);
  assert.notEqual(combatantFingerprint({...slot,registrations:{...slot.registrations,p12:'join'}}),before);
});
test('an undo does not overwrite a newer edit to the same player, and renaming never moves anyone', () => {
  const workspace=fixture();
  const {slot}=entries(workspace);
  const moved=applyTeamOp(slot,{id:id(),type:'move',playerId:'p2',to:'Yellow'});
  assert.equal(moved.status,'applied');
  const later=applyTeamOp(moved.slot,{id:id(),type:'move',playerId:'p2',to:'Blue'});
  const undo=applyTeamOp(later.slot,{id:id(),type:'undo',target:moved.entry.id});
  assert.equal(undo.status,'rejected','the first move was superseded, so undoing it changes nothing');
  const renamed=applyTeamOp(slot,{id:id(),type:'identity',team:'Blue',name:'Vanguard',colour:'#E26B73'});
  assert.deepEqual(renamed.slot.teams,slot.teams);
});

test('announcements carry the latest names and battle time, and go outdated when the plan changes', () => {
  const workspace=fixture();
  const {slot,joined}=entries(workspace);
  const named=applyTeamOp(slot,{id:id(),type:'identity',team:'Blue',name:'Vanguard',colour:'#E26B73'}).slot;
  const text=announcement(named,joined,{style:'compact',title:'Foundry battle plan',start:'2099-01-01T20:00:00Z'}).text;
  assert.match(text,/^Foundry battle plan\nBattle time: 2099-01-01 20:00 UTC/);
  assert.match(text,/Vanguard \(6\)/);
  assert.doesNotMatch(text,/organiser|synced|revision/i,'no administrative metadata in an alliance-facing message');
  const before=planFingerprint(named);
  assert.notEqual(planFingerprint({...named,time:'21:00'}),before,'a new battle time makes the message outdated');
  assert.notEqual(planFingerprint({...named,assignments:{p0:'Boiler Room'}}),before,'a building change makes the message outdated');
});

test('an organiser who is already assigned still shows when there is no shared copy to compare', () => {
  const attribution={primaryOrganiser:{name:'Leader B',playerId:'x'},supportingOrganisers:[]};
  assert.equal(displayedPlanAttribution({occurrenceId:'o1',attribution},undefined,[],null),attribution);
  assert.equal(displayedPlanAttribution({occurrenceId:'o1',attribution},{occurrenceId:'o2'},[],null),undefined,'a different occurrence never inherits one');
});

test('imports keep Foundry values exactly as written and leave blanks null (so they cannot erase a record)', async () => {
  const {parseRosterPaste}=await import('../roster-site/src/foundry/parseRosterPaste.js');
  const {readScreenshotPower}=await import('../roster-site/src/foundry/rosterScreenshotModel.js');
  const {rows}=parseRosterPaste('Username\tTroop power\tLegion\tRegistration\nKaiba\t13,467\t2\tCombatant\nMike,\t2640\t2\tCombatant\nBlank\t\t2\tCombatant');
  assert.deepEqual(rows.map(row=>row.power),[13467,2640,null],'no scaling into thousands or millions');
  assert.equal(readScreenshotPower('13,467'),13467);
  assert.equal(readScreenshotPower('4483'),4483);
});
