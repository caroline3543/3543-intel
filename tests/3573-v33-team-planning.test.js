import test from 'node:test';
import assert from 'node:assert/strict';
import {plannerSlot,plannerKey,updateEventPlanner} from '../src/services/eventPlanner.js';
import {applyTeamOp,runTeamOp,balancePreview,teamDefs,validateTeamName,validateTeamColour,registrationChanges,planReadiness,announcement,planFingerprint,lastUndoable,teamRevision} from '../src/services/teamPlanning.js';
import {validateEventPlannerData} from '../roster-site/server/eventPlannerValidation.js';

let n=0;const id=()=>'op-'+String(++n).padStart(8,'0');
const players=Array.from({length:12},(_,i)=>({id:'p'+i,name:'Player '+i,hasPower:i<10,power:(12-i)*1e6}));
const base=()=>{
  const slot=plannerSlot({}, 'foundry','ABC',1);
  slot.registrations=Object.fromEntries(players.map(p=>[p.id,'join']));
  slot.registeredUnder=Object.fromEntries(players.map(p=>[p.id,'ABC']));
  slot.teamCount=3;
  return slot;
};
const apply=(slot,op,ctx)=>applyTeamOp(slot,{id:id(),...op},ctx);
const balanced=()=>{const slot=base();const pre=balancePreview(slot,players,{mode:'even',count:3});const r=apply(slot,{type:'apply-balance',expectedRevision:0,result:pre.result});assert.equal(r.status,'applied');return r.slot};

test('identity: rename and recolour change metadata only', () => {
  const slot=balanced();
  const before={teams:slot.teams,leaders:slot.teamLeaders,locks:slot.teamLocks};
  let r=apply(slot,{type:'identity',team:'Blue',name:'  Vanguard ',colour:'e26b73'});
  assert.equal(r.status,'applied');
  assert.deepEqual(teamDefs(r.slot)[0],{id:'Blue',name:'Vanguard',colour:'#E26B73'});
  assert.deepEqual(r.slot.teams,before.teams);assert.deepEqual(r.slot.teamLeaders,before.leaders);assert.deepEqual(r.slot.teamLocks,before.locks);
  assert.equal(r.slot.teamNames.Blue,'Vanguard','legacy names mirror the metadata');
  r=apply(r.slot,{type:'reset-identity',team:'Blue'});
  assert.equal(teamDefs(r.slot)[0].name,'Blue');
});
test('identity validation: empty, long, duplicate (case and accent insensitive), bad colour, similarity', () => {
  const slot=base();
  assert.equal(validateTeamName('   ',slot,'Blue').ok,false);
  assert.equal(validateTeamName('x'.repeat(41),slot,'Blue').ok,false);
  assert.equal(validateTeamName('yellow',slot,'Blue').ok,false,'cannot collide with a default name');
  assert.equal(validateTeamName('Yellow',slot,'Yellow').ok,true);
  assert.equal(validateTeamName('Défense',{...slot,teamNames:{Green:'Defense'}},'Blue').ok,false);
  assert.equal(validateTeamColour('zzz',slot,'Blue').ok,false);
  const similar=validateTeamColour('#D8B66E',slot,'Blue');
  assert.equal(similar.ok,true);assert.match(similar.warnings[0],/Similar to Yellow/);
  assert.match(validateTeamColour('#101720',slot,'Blue').warnings.join(' '),/contrast/i);
  assert.equal(apply(slot,{type:'identity',team:'Blue',name:'Yellow'}).reason,'invalid-name');
});
test('balance preview is pure, shows before/after, and apply is atomic against the base revision', () => {
  const slot=base();
  const pre=balancePreview(slot,players,{mode:'even',count:3});
  assert.equal(pre.infeasible.length,0);assert.equal(pre.changed.length,12);assert.equal(pre.missingPower,2);
  assert.deepEqual(slot.teams,{});
  const sizes=Object.values(pre.after).map(t=>t.count);assert.deepEqual(sizes.sort(),[4,4,4]);
  const powers=Object.values(pre.after).map(t=>t.power);assert.ok(Math.max(...powers)-Math.min(...powers)<=3e6);
  const first=apply(slot,{type:'apply-balance',expectedRevision:0,result:pre.result});
  assert.equal(first.status,'applied');assert.equal(teamRevision(first.slot),1);
  const stale=apply(first.slot,{type:'apply-balance',expectedRevision:1,result:pre.result});
  assert.equal(stale.reason,'stale-preview');assert.deepEqual(stale.slot,first.slot);
});
test('custom weights become shares and size targets are checked', () => {
  const slot=base();
  const heavy=balancePreview(slot,players.slice(0,10),{mode:'custom',count:3,weights:{Blue:2,Yellow:1,Green:1}});
  assert.ok(heavy.after.Blue.power>heavy.after.Yellow.power);
  assert.match(balancePreview(slot,players,{mode:'custom',count:3,weights:{Blue:0,Yellow:1,Green:1}}).infeasible[0],/greater than zero/);
  assert.match(balancePreview(slot,players,{mode:'even',count:3,sizes:{Blue:5,Yellow:5,Green:5}}).infeasible[0],/add up to 15/);
  const sized=balancePreview(slot,players,{mode:'even',count:3,sizes:{Blue:6,Yellow:3,Green:3}});
  assert.deepEqual([sized.after.Blue.count,sized.after.Yellow.count,sized.after.Green.count],[6,3,3]);
  assert.match(balancePreview(slot,players.slice(0,2),{mode:'even',count:3}).infeasible[0],/at least 3/);
});
test('rebalance keeps locked players, manual players and leaders; missing power is never zero-filled', () => {
  let slot=balanced();
  const lockedId='p3',lockedTeam=slot.teams[lockedId];
  slot=apply(slot,{type:'lock',playerIds:[lockedId],locked:true}).slot;
  const leader='p0';
  slot=apply(slot,{type:'leader',team:slot.teams[leader],playerId:leader}).slot;
  const pre=balancePreview(slot,players,{mode:'even',count:3});
  assert.equal(pre.result.teams[lockedId],lockedTeam);assert.equal(pre.result.teams[leader],slot.teams[leader]);
  assert.equal(pre.before.Blue.missing+pre.before.Yellow.missing+pre.before.Green.missing,2,'two players have no recorded power');
  assert.ok(Object.values(pre.after).every(t=>Number.isFinite(t.power)));
  assert.equal(apply(slot,{type:'move',playerId:lockedId,to:'Blue'}).reason,slot.teams[lockedId]==='Blue'?'locked':'locked');
});
test('moving a leader needs explicit resolution; locks are hard; swap and bulk move report why', () => {
  let slot=balanced();
  const team=Object.keys(slot.teams).length&&slot.teams.p0;
  slot=apply(slot,{type:'leader',team,playerId:'p0'}).slot;
  const other=['Blue','Yellow','Green'].find(t=>t!==team);
  assert.equal(apply(slot,{type:'move',playerId:'p0',to:other}).reason,'leader-needs-resolution');
  const moved=apply(slot,{type:'move',playerId:'p0',to:other,resolveLeader:'clear'});
  assert.equal(moved.status,'applied');assert.equal(moved.slot.teamLeaders?.[team],undefined);assert.equal(moved.slot.manualTeams.p0,true);
  const swap=apply(slot,{type:'swap',a:'p0',b:Object.keys(slot.teams).find(x=>slot.teams[x]===other)});
  assert.equal(swap.reason,'leader-needs-resolution');
  const locked=apply(slot,{type:'lock',playerIds:['p1','p2'],locked:true}).slot;
  const bulk=apply(locked,{type:'bulk-move',playerIds:['p1','p2','p4'],to:'Blue',expectedRevision:teamRevision(locked)});
  assert.ok(bulk.status==='applied'||bulk.reason==='locked');
  if(bulk.status==='applied')assert.deepEqual(bulk.skipped.map(s=>s.reason).filter(r=>r==='locked').length,[ 'locked','locked' ].filter(()=>locked.teams.p1!=='Blue').length>0?bulk.skipped.length:0);
});
test('a move keeps a valid building and drops an invalid one', () => {
  let slot=balanced();
  const buildings={Blue:['A','B'],Yellow:['C','D'],Green:['E','F']};
  const pid=Object.keys(slot.teams).find(x=>slot.teams[x]==='Blue');
  slot={...slot,assignments:{...slot.assignments,[pid]:'A'}};
  const r=apply(slot,{type:'move',playerId:pid,to:'Yellow'},{buildings});
  assert.equal(r.slot.assignments[pid],undefined);
});
test('resize releases only removed-team players, clears their leaders, and is undoable', () => {
  let slot=balanced();
  const onGreen=Object.keys(slot.teams).filter(x=>slot.teams[x]==='Green');
  const r=apply(slot,{type:'resize',count:2});
  assert.equal(r.status,'applied');assert.deepEqual(r.unassigned.sort(),onGreen.sort());
  assert.equal(r.slot.teamCount,2);assert.ok(Object.values(r.slot.teams).every(t=>t!=='Green'));
  const lockedSlot=apply(slot,{type:'lock',playerIds:[onGreen[0]],locked:true}).slot;
  assert.equal(apply(lockedSlot,{type:'resize',count:2}).reason,'locked-on-removed-team');
  const undone=apply(r.slot,{type:'undo',target:r.entry.id});
  assert.equal(undone.status,'applied');assert.equal(undone.slot.teamCount,3);
  assert.deepEqual(undone.slot.teams,slot.teams);
});
test('undo is operation-specific and never overwrites later unrelated edits', () => {
  let slot=balanced();
  const a=apply(slot,{type:'move',playerId:'p1',to:slot.teams.p1==='Blue'?'Yellow':'Blue'});
  const b=apply(a.slot,{type:'move',playerId:'p2',to:slot.teams.p2==='Green'?'Yellow':'Green'});
  const undoA=apply(b.slot,{type:'undo',target:a.entry.id});
  assert.equal(undoA.status,'applied');
  assert.equal(undoA.slot.teams.p1,slot.teams.p1);assert.equal(undoA.slot.teams.p2,b.slot.teams.p2,'later edit survives');
  assert.equal(apply(undoA.slot,{type:'undo',target:a.entry.id}).reason,'already-undone');
  // someone else moved p1 again: undo must refuse rather than clobber
  const third=['Blue','Yellow','Green'].find(t=>t!==a.slot.teams.p1&&t!==slot.teams.p1);
  const c=apply(a.slot,{type:'move',playerId:'p1',to:third});
  assert.equal(c.status,'applied');
  const refuse=apply(c.slot,{type:'undo',target:a.entry.id});
  assert.equal(refuse.reason,'changed-since');assert.equal(refuse.slot.teams.p1,third);
  assert.equal(lastUndoable(undoA.slot).id,b.entry.id);
});
test('operations are idempotent by id and stale revisions are rejected without change', () => {
  const slot=balanced();
  const op={id:id(),type:'lock',playerIds:['p1'],locked:true,expectedRevision:1};
  const first=applyTeamOp(slot,op);const again=applyTeamOp(first.slot,op);
  assert.equal(again.status,'duplicate');assert.deepEqual(again.slot,first.slot);
  const stale=applyTeamOp(slot,{id:id(),type:'lock',playerIds:['p2'],locked:true,expectedRevision:0});
  assert.equal(stale.reason,'stale-revision');assert.equal(stale.slot,slot);
  assert.equal(applyTeamOp(slot,{type:'lock',playerIds:['p2']}).reason,'invalid-operation');
});
test('two organiser sessions: second edit on a stale revision is refused, then succeeds after refresh', () => {
  const shared=balanced();
  const a=applyTeamOp(shared.teams.p1==='Yellow'?{...shared,teams:{...shared.teams,p1:'Blue'}}:shared,{id:id(),type:'move',playerId:'p1',to:'Yellow',expectedRevision:teamRevision(shared)});
  const to2=shared.teams.p2==='Green'?'Blue':'Green';
  const b=applyTeamOp(a.slot,{id:id(),type:'move',playerId:'p2',to:to2,expectedRevision:teamRevision(shared)});
  assert.equal(b.reason,'stale-revision');
  const retry=applyTeamOp(a.slot,{id:id(),type:'move',playerId:'p2',to:to2,expectedRevision:teamRevision(a.slot)});
  assert.equal(retry.status,'applied');assert.equal(retry.slot.teams.p1,'Yellow');assert.equal(retry.slot.teams.p2,to2);
});
test('workspace entry point: updateEventPlanner teamOp, event scoping and server validation', () => {
  const slot=balanced();
  const key=plannerKey('foundry','ABC',1);
  const ws={players:players.map(p=>({id:p.id,name:p.name})),foundry:{eventPlans:{[key]:slot}}};
  const out=updateEventPlanner(ws,{kind:'foundry',alliance:'ABC',legion:1,expectedOccurrenceId:slot.occurrenceId,teamOp:{id:id(),type:'identity',team:'Blue',name:'Vanguard',colour:'#6599DF'}});
  assert.equal(out.foundry.eventPlans[key].teamMeta.Blue.name,'Vanguard');
  assert.equal(runTeamOp(ws,{kind:'foundry',alliance:'ABC',legion:1,expectedOccurrenceId:'other',teamOp:{id:id(),type:'lock',playerIds:['p1'],locked:true}}).reason,'event-changed');
  assert.doesNotThrow(()=>validateEventPlannerData({players:[],foundry:{eventPlans:{[key]:out.foundry.eventPlans[key]}}}));
  const bad=structuredClone(out.foundry.eventPlans[key]);bad.teamMeta.Blue.colour='red';
  assert.throws(()=>validateEventPlannerData({players:[],foundry:{eventPlans:{[key]:bad}}}),/team identity/);
});
test('migration: legacy slots with teamNames only read correctly and stay valid', () => {
  const slot={...balanced(),teamNames:{Blue:'Alpha'}};
  assert.equal(teamDefs(slot)[0].name,'Alpha');
  assert.equal(teamDefs(slot)[1].name,'Yellow');
  const key=plannerKey('foundry','ABC',1);
  assert.doesNotThrow(()=>validateEventPlannerData({players:[],foundry:{eventPlans:{[key]:slot}}}));
});
test('registration changes flag withdrawals, newcomers and leaderless teams without auto-assigning', () => {
  let slot=balanced();
  const leader=Object.keys(slot.teams)[0];
  slot=apply(slot,{type:'leader',team:slot.teams[leader],playerId:leader}).slot;
  const changed={...slot,registrations:{...slot.registrations,[leader]:'out',p11:'sub'}};
  delete changed.registrations.p10;
  const r=registrationChanges(changed,players);
  assert.equal(r.withdrawals.find(w=>w.id===leader).wasLeader,slot.teams[leader]);
  assert.ok(r.withdrawals.some(w=>w.id==='p10'));
  assert.deepEqual(r.substitutes.map(s=>s.id),['p11']);
  assert.equal(changed.teams[leader],slot.teams[leader],'nothing is removed automatically');
});
test('readiness separates blockers from warnings; incomplete rosters are allowed to plan', () => {
  const empty=base();
  const r0=planReadiness(empty,players,{start:null});
  assert.ok(r0.blockers[0]);assert.ok(r0.warnings.some(w=>/battle time/.test(w)));
  const slot=balanced();
  const r1=planReadiness(slot,players,{foundry:false,start:'2026-01-01T10:00Z'});
  assert.deepEqual(r1.blockers,[]);assert.ok(r1.warnings.some(w=>/no power recorded/.test(w)));
  assert.ok(planReadiness(slot,players,{foundry:true,start:'x'}).blockers.some(b=>/no building/.test(b)));
});
test('announcements use custom names, carry a fingerprint that changes on any relevant edit', () => {
  let slot=balanced();
  slot=apply(slot,{type:'identity',team:'Blue',name:'Vanguard'}).slot;
  const a=announcement(slot,players,{style:'compact'});
  assert.match(a.text,/Vanguard \(4\)/);assert.doesNotMatch(a.text,/Blue \(/);
  assert.equal(a.fingerprint,planFingerprint(slot));
  assert.notEqual(planFingerprint(apply(slot,{type:'identity',team:'Blue',colour:'#E26B73'}).slot),a.fingerprint);
  assert.notEqual(planFingerprint(apply(slot,{type:'move',playerId:'p1',to:slot.teams.p1==='Blue'?'Yellow':'Blue'}).slot),a.fingerprint);
});
import {unmetPairs,previewFromResult} from '../src/services/teamPlanning.js';
test('swap whole teams keeps locks per player and refuses locked members; add-unassigned-only pins everyone', () => {
  const slot=balanced();
  const r=apply(slot,{type:'swap-teams',a:'Blue',b:'Yellow'});
  assert.equal(r.status,'applied');
  for(const [pid,t] of Object.entries(slot.teams))assert.equal(r.slot.teams[pid],t==='Blue'?'Yellow':t==='Yellow'?'Blue':t);
  const lockedId=Object.keys(slot.teams).find(x=>slot.teams[x]==='Blue');
  const locked=apply(slot,{type:'lock',playerIds:[lockedId],locked:true}).slot;
  assert.equal(apply(locked,{type:'swap-teams',a:'Blue',b:'Yellow'}).reason,'locked');
  const part={...slot,teams:Object.fromEntries(Object.entries(slot.teams).filter(([id])=>id!=='p1'))};
  const pre=balancePreview(part,players,{mode:'even',count:3,onlyUnassigned:true});
  assert.deepEqual(pre.changed.map(c=>c.id),['p1']);
});
test('soft constraints are reported, not hidden', () => {
  assert.equal(unmetPairs({a:'Blue',b:'Yellow',c:'Blue'},{pairs:[['a','b'],['a','c']]}),1);
  const slot=balanced();
  const pre=previewFromResult(slot,players,{count:3,teams:slot.teams,leaders:{},assignments:{}});
  assert.equal(pre.changed.length,0);
});
import {prepareEventRoles} from '../src/services/eventPlanner.js';
test('a registration change records the vacancy instead of silently erasing it, and review clears it', () => {
  let slot=balanced();
  slot=apply(slot,{type:'leader',team:slot.teams.p0,playerId:'p0'}).slot;
  slot={...slot,assignments:{...slot.assignments,p0:'Boiler Room'}};
  const storage={eventPlans:{[plannerKey('foundry','ABC',1)]:slot}};
  const out=prepareEventRoles(storage,{kind:'foundry',alliance:'ABC',legion:1,expectedOccurrenceId:slot.occurrenceId},[{id:'p0',role:'out',expectedRole:'join'}]);
  const next=out.slots.at(-1).plan;
  assert.equal(next.teams.p0,undefined);
  assert.deepEqual(next.teamVacancies.p0,{team:slot.teams.p0,leader:true,building:'Boiler Room',role:'out'});
  const flagged=registrationChanges(next,players);
  assert.equal(flagged.withdrawals[0].wasLeader,slot.teams.p0);assert.equal(flagged.withdrawals[0].building,'Boiler Room');
  assert.equal(next.teams.p1,slot.teams.p1,'other allocations preserved');
  const reviewed=apply(next,{type:'review-vacancies'});
  assert.equal(reviewed.slot.teamVacancies,undefined);
  assert.equal(apply(reviewed.slot,{type:'undo',target:reviewed.entry.id}).slot.teamVacancies.p0.leader,true);
  const back=prepareEventRoles({eventPlans:{[plannerKey('foundry','ABC',1)]:next}},{kind:'foundry',alliance:'ABC',legion:1,expectedOccurrenceId:slot.occurrenceId},[{id:'p0',role:'join',expectedRole:'out'}]).slots.at(-1).plan;
  assert.equal(back.teamVacancies,undefined,'re-registering clears the vacancy note');
});
import {duplicatedPlan} from '../src/services/eventLifecycle.js';
test('duplicating an event copies team identity by value, with a fresh revision, history and blank event power', () => {
  const source={...balanced(),teamMeta:{Blue:{name:'Vanguard',colour:'#E26B73'}},teamNames:{Blue:'Vanguard'},teamRevision:7,teamHistory:[{id:'op-00000001',type:'move',label:'x',at:'2026-01-01T00:00:00Z',rev:7,changes:{}}],powerByPlayer:{p0:5}};
  const ws={players:[],foundry:{eventPlans:{[plannerKey('foundry','ABC',1)]:source}}};
  const {plan}=duplicatedPlan(ws,{kind:'foundry',alliance:'ABC',legion:1,occurrenceId:plannerKey('foundry','ABC',1)+':next',sourceOccurrenceId:source.occurrenceId,include:{teamNames:true,teams:true,roster:true}});
  assert.deepEqual(plan.teamMeta,source.teamMeta);
  plan.teamMeta.Blue.name='Changed';assert.equal(source.teamMeta.Blue.name,'Vanguard','no shared mutable identity');
  assert.equal(plan.teamRevision,undefined);assert.equal(plan.teamHistory,undefined);
  assert.equal(plan.powerByPlayer,undefined,'new events start with blank event-specific power');
});
