import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {attendanceCompletion, attendanceCounts, attendanceProgress, attendanceStatus, pendingCombatant, attendanceReliability, applyAttendanceOperation} from '../src/services/eventAttendance.js';
import {plannerKey, plannerSlot, recentNoShow, updateEventPlanner} from '../src/services/eventPlanner.js';
import {attendanceHistory, attendanceSummary} from '../src/services/attendanceHistory.js';
import {commitAttendance} from '../roster-site/server/attendanceOperation.js';

const kind='foundry', alliance='ARC', legion=1;
const occurrenceId=plannerKey(kind,alliance,legion);
const context={kind,alliance,legion,occurrenceId};
const startAt='2020-11-20T00:00:00.000Z';
const opens=Date.parse(startAt)+3600000;
const action=(type,fields={})=>({...context,type,operationId:randomUUID(),...fields});
function fixture(){
 const players=Array.from({length:40},(_,i)=>({
   id:String(i),username:'Player '+i,
   plannerAttendance:{[occurrenceId]:{kind,alliance,legion,startAt,role:i<30?'join':'sub'}}
 }));
 const plan={...plannerSlot(null,kind,alliance,legion),date:'2020-11-20',time:'00:00',
   registrations:Object.fromEntries(players.map(p=>[p.id,p.plannerAttendance[occurrenceId].role]))};
 return {players,foundry:{eventPlans:{[occurrenceId]:plan}}};
}
const rows=workspace=>workspace.players.map(p=>p.plannerAttendance[occurrenceId]);
const apply=(workspace,command,actor='organiser')=>applyAttendanceOperation(workspace,command,actor,opens);
const bulkFor=(workspace)=>action('bulk',{playerIds:workspace.players.map(p=>p.id)});
const edit=(workspace,index,result)=>action('individual',{playerId:String(index),expectedEdit:rows(workspace)[index].attendanceEdit||'',result});

test('bulk marks exactly 28 of 30 combatants with two no-shows and skips unused substitutes',()=>{
 let workspace=fixture();
 for(const i of [0,1])workspace=apply(workspace,edit(workspace,i,'no-show')).workspace;
 const bulk=bulkFor(workspace);
 const saved=apply(workspace,bulk);
 assert.equal(saved.changed,28);
 assert.deepEqual(rows(saved.workspace).slice(0,2).map(row=>row.result),['no-show','no-show']);
 assert.deepEqual(rows(saved.workspace).slice(30),rows(workspace).slice(30));
 assert.strictEqual(apply(saved.workspace,bulk).workspace,saved.workspace);
 assert.equal(attendanceCompletion(saved.workspace.players,context,plannerSlot(workspace.foundry,kind,alliance,legion),opens),'Attendance complete');
});

test('bulk preserves exceptions and all substitute records, including legacy call-ups',()=>{
 let workspace=fixture();
 workspace=apply(workspace,edit(workspace,0,'excused')).workspace;
 workspace=apply(workspace,edit(workspace,1,'attended')).workspace;
 assert.throws(()=>apply(workspace,edit(workspace,30,'no-show')),/Call up/);
 workspace=apply(workspace,action('individual',{playerId:'30',expectedEdit:'',calledUp:true})).workspace;
 const saved=apply(workspace,bulkFor(workspace));
 assert.equal(saved.changed,28);
 assert.deepEqual(rows(saved.workspace).slice(0,2),rows(workspace).slice(0,2));
 assert.deepEqual(rows(saved.workspace).slice(30),rows(workspace).slice(30));
 assert.equal(attendanceProgress(rows(saved.workspace).map(record=>({record}))).label,'Attendance complete');
});

test('revision conflict is recomputed against fresh exceptions, and undo preserves later edits',async()=>{
 let workspace=fixture(),revision=4,calls=0;
 const bulk=bulkFor(workspace);
 const read=async()=>({data:workspace,revision});
 const commit=async patch=>{
   if(++calls===1){
     workspace=apply(workspace,edit(workspace,0,'no-show'),'other').workspace;
     revision++;
   }
   if(patch.revision!==revision)return {conflict:true};
   assert.equal(Object.keys(patch.records).length,29);
   assert.equal(patch.records['0'],undefined);
   assert.equal(patch.data,undefined);
   workspace=apply(workspace,bulk).workspace;
   return {revision:++revision,receipt:patch.receipt};
 };
 const {patch,...result}=await commitAttendance(bulk,'organiser',read,commit);
 assert.deepEqual(result,{changed:29,revision:6});
 assert.equal(patch.operationId,bulk.operationId);
 assert.equal(Object.keys(patch.records).length,29);
 assert.equal(rows(workspace)[0].result,'no-show');
 workspace=apply(workspace,edit(workspace,1,'excused'),'other').workspace;
 const undo=action('undo',{bulkId:bulk.operationId});
 assert.throws(()=>apply(workspace,undo,'other'),/cannot be undone/);
 const undone=apply(workspace,undo);
 assert.equal(undone.changed,28);
 assert.deepEqual(rows(undone.workspace).slice(0,3).map(row=>row.result),['no-show','excused','']);
 assert.strictEqual(apply(undone.workspace,bulk).workspace,undone.workspace);
 assert.strictEqual(apply(undone.workspace,undo).workspace,undone.workspace);
});

test('a stale summary cannot confirm a newly eligible player and failures reject the save',async()=>{
 const workspace=fixture();
 const outdated=action('bulk',{playerIds:['0']});
 assert.throws(()=>apply(workspace,outdated),/pending roster changed/);
 let writes=0;
 await assert.rejects(commitAttendance(bulkFor(workspace),'organiser',async()=>({data:workspace,revision:4}),async()=>{
   writes++;
   throw Error('Offline');
 }),/Offline/);
 assert.equal(writes,1);
 assert.equal(rows(workspace).some(row=>row.result),false);
});

test('attendance opens after one hour, survives resets and keeps stable event and player context',()=>{
 const workspace=fixture();
 const bulk=bulkFor(workspace);
 assert.throws(()=>applyAttendanceOperation(workspace,bulk,'organiser',opens-1),/locked/);
 const otherKey=plannerKey('canyon',alliance,2);
 workspace.players[0].plannerAttendance[otherKey]={kind:'canyon',alliance,legion:2,startAt,role:'join'};
 const otherLegion=plannerKey(kind,alliance,2);
 workspace.players[0].plannerAttendance[otherLegion]={kind,alliance,legion:2,startAt,role:'join'};
 const saved=apply(workspace,bulk).workspace;
 const nextId=occurrenceId+':'+randomUUID();
 const next=updateEventPlanner(saved,{...context,expectedOccurrenceId:occurrenceId,resetPlanner:{slots:[{legion,expectedOccurrenceId:occurrenceId,occurrenceId:nextId}]}},opens);
 assert.equal(rows(next)[0].role,'join');
 assert.equal(rows(next)[0].result,'attended');
 assert.equal(next.players[0].plannerAttendance[otherKey].result,undefined);
 assert.equal(next.players[0].plannerAttendance[otherLegion].result,undefined);
 const later=updateEventPlanner(next,{...context,expectedOccurrenceId:nextId,plan:{...plannerSlot(next.foundry,kind,alliance,legion),date:'2020-11-27',time:'00:00'}},opens);
 later.players[0]={...later.players[0],username:'Renamed',allianceTag:'WAR'};
 assert.equal(later.players[0].id,'0');
 assert.equal(rows(later)[0].result,'attended');
});

const historyRow=(day,result,fields={})=>({
 kind,alliance,legion,role:'join',startAt:'2020-11-'+day+'T00:00:00Z',result,...fields
});

test('reliability uses only resolved outcomes and weights combined event samples by size',()=>{
 const row=historyRow;
 const stats=records=>attendanceSummary(attendanceHistory(records));
 for(const records of [{},{x:row(11,'excused')},{x:row(12,'')},{x:row(13,'attended',{role:'sub'})}]){
  assert.equal(stats(records).overall.rate,null);
 }
 assert.equal(stats({x:row(11,'attended')}).overall.rate,100);
 assert.equal(stats({x:row(11,'no-show')}).overall.rate,0);
 const records={
  a:row(11,'attended'),b:row(12,'attended'),c:row(13,'excused'),d:row(14,''),
  e:row(15,'attended',{role:'sub'}),f:row(16,'no-show',{role:'sub',calledUp:true,kind:'canyon'}),
  g:row(17,'no-show',{role:'out'}), h:row(18,'no-show',{kind:'canyon'}),
  i:row(19,'attended',{role:'sub',calledUp:true})
 };
 assert.deepEqual(stats(records).overall,{rate:67,attended:2,noShows:1,excused:1,participated:1,sample:3});
 assert.equal(stats(records).foundry.rate,100);
 assert.equal(stats(records).canyon.rate,0);
});

test('corrections and duplicate keys count a scheduled occurrence once',()=>{
 const base=historyRow(11,'no-show',{markedAt:'2020-11-11T01:00:00Z'});
 const corrected={...base,result:'attended',markedAt:'2020-11-11T02:00:00Z'};
 const records={corrected,base,duplicate:{...base},later:historyRow(12,'attended')};
 assert.deepEqual(attendanceReliability(records),{rate:100,attended:2,noShows:0,sample:2});
 assert.equal(attendanceHistory(records).length,2);
 assert.equal(attendanceReliability({...records,reset:{...base,result:'',markedAt:'2020-11-11T03:00:00Z'}}).sample,1);
});

test('latest resolved attendance controls the warning independently of historical totals',()=>{
 const prior=historyRow(11,'no-show');
 for(const [latest,warning] of [
  [historyRow(12,'no-show'),true],[historyRow(12,'attended'),false],[historyRow(12,'excused'),false],
  [historyRow(12,''),true],[historyRow(12,'attended',{role:'sub'}),true],
  [historyRow(12,'attended',{kind:'canyon'}),true],
 ]){
  assert.equal(recentNoShow({prior,latest},null,kind),warning);
  assert.ok(attendanceReliability({prior,latest},kind).noShows>=1);
 }
 assert.equal(recentNoShow({prior},prior.startAt,kind),false);
});

test('bulk confirmation cannot change a historical occurrence',()=>{
 const workspace=fixture();
 const nextId=occurrenceId+':'+randomUUID();
 workspace.foundry.eventPlans[occurrenceId].occurrenceId=nextId;
 assert.throws(()=>apply(workspace,bulkFor(workspace)),/only available for the current event/);
 assert.ok(rows(workspace).every(row=>!row.result));
 // Finishing attendance that was never recorded on a previous event is still allowed.
 assert.equal(rows(apply(workspace,edit(workspace,0,'excused')).workspace)[0].result,'excused');
});

for (const eventKind of ['foundry','canyon']) {
 test(eventKind+' bulk changes only combatants even when the request includes every substitute',()=>{
  const slotId=plannerKey(eventKind,alliance,legion);
  const entries=[
   {role:'join'},{role:'sub',calledUp:true},{role:'sub',calledUp:false},
   {role:'sub',calledUp:true,result:'not-called'},{role:'join',result:'excused'},
  ];
  const workspace={players:entries.map((entry,index)=>({id:String(index),plannerAttendance:{
   [slotId]:{kind:eventKind,alliance,legion,startAt,...entry},
  }})),foundry:{eventPlans:{[slotId]:{...plannerSlot(null,eventKind,alliance,legion),date:'2020-11-20',time:'00:00'}}}};
  const getRows=state=>state.players.map(player=>({record:player.plannerAttendance[slotId]}));
  assert.equal(attendanceCounts(getRows(workspace))[''],1);
  const confirmed=workspace.players.filter(player=>pendingCombatant(player.plannerAttendance[slotId]));
  assert.deepEqual(confirmed.map(player=>player.id),['0']);
  const staleRequest=action('bulk',{kind:eventKind,occurrenceId:slotId,playerIds:['0','1','2','3','4']});
  const outcome=apply(workspace,staleRequest);
  assert.equal(outcome.changed,1);
  const saved=JSON.parse(JSON.stringify(outcome.workspace));
  assert.deepEqual(getRows(saved).map(({record})=>record.result),['attended',undefined,undefined,'not-called','excused']);
  assert.deepEqual(attendanceCounts(getRows(saved)),{attended:1,'no-show':0,excused:1,'':0});
  assert.equal(attendanceReliability(saved.players[2].plannerAttendance).sample,0);
  assert.equal(attendanceStatus(getRows(saved)[1].record),'not-called');
  assert.equal(attendanceReliability(saved.players[1].plannerAttendance).sample,0);
  assert.equal(attendanceCompletion(saved.players,{...context,kind:eventKind},
   plannerSlot(saved.foundry,eventKind,alliance,legion),opens),'Attendance complete');
  assert.equal(attendanceCompletion([saved.players[2]],{...context,kind:eventKind},
   plannerSlot(saved.foundry,eventKind,alliance,legion),opens),'No eligible players');
 });
}

test('24 attended plus six no-shows completes a 30-combatant roster with ten unused or unresolved legacy substitutes',()=>{
 const workspace=fixture();
 for (const [index,record] of rows(workspace).entries()) {
  if (index<30) record.result=index<24?'attended':'no-show';
  else if (index<35) Object.assign(record,{calledUp:true,result:[undefined,null,'','pending',null][index-30]});
 }
 const progress=attendanceProgress(rows(workspace).map(record=>({record})));
 assert.deepEqual(progress,{counts:{attended:24,'no-show':6,excused:0,'':0},resolved:30,total:30,
  label:'Attendance complete',rate:80,participated:0});
 assert.equal(attendanceCompletion(workspace.players,context,plannerSlot(workspace.foundry,kind,alliance,legion),opens),'Attendance complete');
 for (const player of workspace.players.slice(30)) {
  assert.equal(attendanceStatus(player.plannerAttendance[occurrenceId]),'not-called');
  assert.equal(attendanceReliability(player.plannerAttendance).sample,0);
 }
});

test('one participation edit records eligibility and attendance, survives bulk Undo and can be corrected',()=>{
 let workspace=fixture();
 const historic='previous-substitute-event';
 workspace.players[30].plannerAttendance[historic]=historyRow(12,'excused',{role:'sub',calledUp:true});
 Object.assign(rows(workspace)[30],{calledUp:true,result:null});
 const individual=action('individual',{playerId:'30',expectedEdit:'',calledUp:true,result:'attended'});
 workspace=apply(workspace,individual).workspace;
 assert.equal(attendanceReliability(workspace.players[30].plannerAttendance).rate,null);
 assert.equal(attendanceSummary(attendanceHistory(workspace.players[30].plannerAttendance)).overall.participated,1);
 const bulk=bulkFor(workspace);
 workspace=apply(workspace,bulk).workspace;
 assert.equal(attendanceCompletion(workspace.players,context,plannerSlot(workspace.foundry,kind,alliance,legion),opens),'Attendance complete');
 const corrected=apply(workspace,action('individual',{playerId:'30',expectedEdit:individual.operationId,calledUp:false,clearResult:true})).workspace;
 assert.equal(attendanceReliability(corrected.players[30].plannerAttendance).sample,0);
 assert.equal(attendanceCompletion(corrected.players,context,plannerSlot(corrected.foundry,kind,alliance,legion),opens),'Attendance complete');
 const undo=action('undo',{bulkId:bulk.operationId});
 assert.deepEqual(rows(apply(workspace,undo).workspace)[30],rows(workspace)[30]);
 assert.deepEqual(corrected.players[30].plannerAttendance[historic],workspace.players[30].plannerAttendance[historic]);
 rows(workspace)[31].result='attended';
 rows(workspace)[31].calledUp=true;
 rows(workspace)[31].attendanceEdit=bulk.operationId;
 assert.deepEqual(rows(apply(workspace,undo).workspace)[31],rows(workspace)[31]);
});

test('an unresolved duplicate call-up cannot hide a recorded substitute result',()=>{
 const callUp=historyRow(12,null,{role:'sub',calledUp:true});
 const recorded={...callUp,result:'attended'};
 for (const records of [{callUp,recorded},{recorded,callUp}]) {
  assert.equal(attendanceReliability(records).attended,0);
  assert.equal(attendanceSummary(attendanceHistory(records)).overall.participated,1);
  assert.equal(attendanceHistory(records)[0].record.result,'attended');
 }
});
