import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {attendanceCompletion, attendanceReliability, applyAttendanceOperation} from '../src/services/eventAttendance.js';
import {plannerKey, plannerSlot, recentNoShow, updateEventPlanner} from '../src/services/eventPlanner.js';
import {commitAttendance} from '../roster-site/server/attendanceOperation.js';

const kind='foundry', alliance='ARC', legion=1;
const occurrenceId=plannerKey(kind,alliance,legion);
const context={kind,alliance,legion,occurrenceId};
const startAt='2020-11-20T00:00:00.000Z';
const opens=Date.parse(startAt)+3600000;
const action=(type,fields={})=>({...context,type,operationId:randomUUID(),...fields});
function fixture(){
 const players=Array.from({length:32},(_,i)=>({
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
 assert.deepEqual(rows(saved.workspace).slice(30).map(row=>row.result),[undefined,undefined]);
 assert.strictEqual(apply(saved.workspace,bulk).workspace,saved.workspace);
 assert.equal(attendanceCompletion(saved.workspace.players,context,plannerSlot(workspace.foundry,kind,alliance,legion),opens),'Attendance complete');
});

test('bulk preserves excused and attended records and includes only called-up substitutes',()=>{
 let workspace=fixture();
 workspace=apply(workspace,edit(workspace,0,'excused')).workspace;
 workspace=apply(workspace,edit(workspace,1,'attended')).workspace;
 assert.throws(()=>apply(workspace,edit(workspace,30,'no-show')),/Call up/);
 workspace=apply(workspace,action('individual',{playerId:'30',expectedEdit:'',calledUp:true})).workspace;
 const saved=apply(workspace,bulkFor(workspace));
 assert.equal(saved.changed,29);
 assert.deepEqual(rows(saved.workspace).slice(0,2),rows(workspace).slice(0,2));
 assert.equal(rows(saved.workspace)[30].result,'attended');
 assert.throws(()=>apply(saved.workspace,action('individual',{playerId:'30',expectedEdit:rows(saved.workspace)[30].attendanceEdit,calledUp:false})),/Confirm/);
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
 assert.deepEqual(await commitAttendance(bulk,'organiser',read,commit),{changed:29,revision:6});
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

test('reliability uses only attended and no-show outcomes from eligible registrations',()=>{
 const row=(result,role='join',calledUp=false)=>({kind,startAt,role,calledUp,result});
 const records={a:row('attended'),b:row('no-show'),c:row('excused'),d:row(''),e:row('attended','sub'),f:row('no-show','sub',true)};
 assert.deepEqual(attendanceReliability(records,kind),{rate:33,attended:1,noShows:2,sample:3});
 assert.deepEqual(attendanceReliability(records,'canyon'),{rate:null,attended:0,noShows:0,sample:0});
 const prior={...records.b,startAt:'2020-11-19T00:00:00Z'};
 assert.equal(recentNoShow({prior,now:records.c},null,kind),false);
 assert.equal(recentNoShow({prior,now:records.e},null,kind),true);
});
