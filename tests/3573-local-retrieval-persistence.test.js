import test from 'node:test';
import assert from 'node:assert/strict';
import {createSharedWorkspace} from '../roster-site/src/sharedWorkspace.js';
import {preparePriorityRefresh} from '../roster-site/server/priorityRosterRefresh.js';
import {validateWorkspace,sharedData} from '../roster-site/shared/workspace.js';
import {createPortableBackup,readPortableBackup,playerCategories} from '../roster-site/shared/leadershipBackup.js';
import {membershipScheduleSummary} from '../src/services/membershipSummary.js';
import {describeOutcome,describeFailure,readRefreshTimes,recordRefreshTimes,refreshHistory,saveRefreshHistory,historyEntry,MAX_HISTORY}
  from '../roster-site/src/playerRefreshReceipt.js';
import {PRIORITY_ALLIANCES} from '../src/services/state3573Alliances.js';

const NOW=Date.now();
const iso=ms=>new Date(ms).toISOString();
const OLD=iso(NOW-10*86400000);          // verified 10 days ago: beyond the 72-hour policy
const player=(fid,allianceTag,extra={})=>({id:'p'+fid,fid:String(fid),username:'Player '+fid,allianceTag,
  membershipStatus:'confirmed',membershipLastSuccessfulAt:OLD,membershipObservedAt:OLD,membershipCheckedAt:OLD,...extra});
const rosterOf=(tag,fids)=>({data:{ok:true,fresh:true,kid:3573,tag,cached_at:iso(NOW-1000),alliance:{kid:3573,abbr:tag,count:fids.length},
  members:fids.map(fid=>({chief_id:String(fid),kid:3573,nick_name:'Player '+fid}))},retrieved_at:iso(NOW)});

// Organiser-entered data that no retrieval may ever touch.
const organiserWork=()=>({
  players:[
    player(1001,'ARC',{notes:'Rally leader, keep',plannerAttendance:{'occ-1':{status:'attending'}},alias:'Boss'}),
    player(1002,'ARC'),player(1003,'ARC'),
    player(2001,'WAR',{notes:'Manual note',manualMembershipAt:iso(NOW-86400000)}),player(2002,'WAR'),
  ],
  events:[{id:'e1',name:'Bear',registrations:['p1001','p2001']}],
  customRoles:[{id:'r1',label:'Scout'}],
  settings:{stateId:'3573',custom:'keep-me'},
  foundry:{eventPlans:{plan1:{legions:{1:{rally:['p1001','p1002']}}}}},
});

function deviceCache({failWrites=false}={}){
  const store={value:undefined,writes:0};
  return {store,read:async()=>store.value,write:async(value)=>{if(failWrites)throw Error('quota');store.writes++;store.value=structuredClone(value);}};
}
const unreachable=async()=>{throw new TypeError('shared workspace unreachable');};
function open(cache,initial=organiserWork()){
  let latest;
  const client=createSharedWorkspace({initial,cache,request:unreachable,onChange:value=>{latest=value;},onStatus:()=>{}});
  return {client,get data(){return latest;}};
}

test('13/15. a retrieval merged while shared storage is down survives a reload and keeps organiser data',async()=>{
  const cache=deviceCache();
  const first=open(cache);
  let reloaded;
  try{
  await first.client.initialize();
  const snapshots=new Map([['ARC',rosterOf('ARC',[1001,1002,1004])]]);
  const before=structuredClone(first.data);
  const outcome=await first.client.update(prev=>preparePriorityRefresh(prev,snapshots,NOW).workspace);
  assert.equal(outcome.error,undefined,'saved to the device');
  assert.ok(cache.store.writes>0);

  // "Reload": a brand-new client opening the same device cache, shared storage still down.
  reloaded=open(cache,{players:[],events:[],customRoles:[],settings:{stateId:'3573'}});
  await reloaded.client.initialize();
  const after=reloaded.data;
  assert.ok(after.players.some(p=>p.fid==='1004'),'the newly retrieved member is present after reload');
  const kept=after.players.find(p=>p.fid==='1001');
  assert.equal(kept.notes,'Rally leader, keep');
  assert.equal(kept.alias,'Boss');
  assert.deepEqual(kept.plannerAttendance,{'occ-1':{status:'attending'}});
  assert.equal(kept.membershipLastSuccessfulAt,iso(NOW-1000),'a verified sighting refreshes the timestamp');
  assert.deepEqual(after.events,before.events,'event registrations preserved');
  assert.deepEqual(after.foundry,before.foundry,'rally assignments preserved');
  assert.deepEqual(after.customRoles,before.customRoles);
  assert.equal(after.settings.custom,'keep-me');
  assert.doesNotThrow(()=>validateWorkspace(sharedData(after)));
  }finally{first.client.dispose();reloaded?.client.dispose();}
});

test('12. a device-save failure is reported, never hidden',async()=>{
  const cache=deviceCache({failWrites:true});
  const session=open(cache);
  try{
  await session.client.initialize();
  const outcome=await session.client.update(prev=>preparePriorityRefresh(prev,new Map([['ARC',rosterOf('ARC',[1001,1002,1003])]]),NOW).workspace);
  assert.match(outcome.error,/storage|backup/i);
  const {summary,tone}=describeOutcome({requested:['ARC'],succeeded:['ARC'],local:'not_saved',remote:'unavailable',found:3});
  assert.match(summary,/could not be saved on this device/);
  assert.equal(tone,'action');
  }finally{session.client.dispose();}
});

test('17. a failed alliance keeps its players, timestamps and membership untouched; absence only queues a check',async()=>{
  const workspace=organiserWork();
  const result=preparePriorityRefresh(workspace,new Map([['ARC',rosterOf('ARC',[1001,1002])]]),NOW);  // WAR fails; 1003 absent from ARC
  assert.deepEqual(result.succeeded,['ARC']);
  assert.ok(result.unavailable.includes('WAR'));
  for(const fid of ['2001','2002']){
    assert.deepEqual(result.workspace.players.find(p=>p.fid===fid),workspace.players.find(p=>p.fid===fid),'failed alliance untouched: '+fid);
  }
  assert.deepEqual(result.missing,['1003'],'absence is only queued for individual verification');
  const missing=result.workspace.players.find(p=>p.fid==='1003');
  assert.equal(missing.membershipStatus,'confirmed');
  assert.equal(missing.membershipLastSuccessfulAt,OLD,'the absent player keeps their old verification time');
  assert.ok(result.workspace.players.every(p=>p.membershipStatus!=='transferred_out'),'nobody is marked transferred');
  // No successful alliance at all: nothing changes, nothing is queued.
  const none=preparePriorityRefresh(workspace,new Map(),NOW);
  assert.deepEqual(none.succeeded,[]);assert.deepEqual(none.missing,[]);assert.equal(none.workspace,undefined);
  // A malformed response is the same as no response.
  const bad=rosterOf('ARC',[1001]);bad.data.alliance.count=5;
  assert.deepEqual(preparePriorityRefresh(workspace,new Map([['ARC',bad]]),NOW).succeeded,[]);
});

test('16. verification counters count each population separately and move only for verified players',()=>{
  const players=Array.from({length:659},(_,i)=>player(3000+i,i%2?'HOT':'BAD'));
  assert.equal(membershipScheduleSummary(players,NOW).stale,659,'659 active players beyond 72 hours');
  const fids=players.filter(p=>p.allianceTag==='HOT').slice(0,100).map(p=>p.fid);
  const result=preparePriorityRefresh({players,settings:{stateId:'3573'}},new Map([['HOT',rosterOf('HOT',fids)]]),NOW);
  assert.equal(membershipScheduleSummary(result.workspace.players,NOW).stale,559,'exactly the 100 verified players leave the stale count');
  assert.equal(result.found,100);
  // The latest verification batch (queue job) is a different number and never feeds the 72-hour count.
  assert.equal(membershipScheduleSummary(players.slice(0,1),NOW).stale,1);
});

test('18. portable JSON export and import are unchanged by a merged retrieval',()=>{
  const merged=preparePriorityRefresh(organiserWork(),new Map([['ARC',rosterOf('ARC',[1001,1002,1004])]]),NOW).workspace;
  assert.deepEqual(JSON.parse(JSON.stringify(merged)),merged,'plain JSON round trip');
  const backup=createPortableBackup(merged,{alliance:'ARC',categories:Object.keys(playerCategories),id:'incident-fixture',exportedAt:iso(NOW),base:null,revision:0});
  const reread=readPortableBackup(JSON.stringify(backup));
  assert.equal(reread.schema,2);
  assert.ok(reread.players.some(row=>row.fid==='1004'));
});

test('failure and outcome wording is plain, specific and never reports sync as retrieval',()=>{
  const partial=describeOutcome({requested:[...PRIORITY_ALLIANCES],succeeded:['ARC','HOT','BAD'],unavailable:['WAR','LUN','FTW'],local:'device',remote:'saved',found:120,failureCategory:'server_error'});
  assert.match(partial.summary,/^3 of 6 alliance lists refreshed/);
  assert.match(partial.summary,/temporarily unavailable/);
  assert.match(partial.summary,/Retry WAR, LUN, FTW/);
  const localOnly=describeOutcome({requested:['ARC'],succeeded:['ARC'],local:'device',remote:'unavailable',found:3});
  assert.match(localOnly.summary,/Player information saved locally\. Cross-device sync is unavailable\./);
  for(const category of ['auth_rejected','rate_limited','server_error','timeout','empty_roster']){
    const text=describeFailure({category});
    assert.doesNotMatch(text,/refreshed|updated successfully/i,category);
    assert.match(text,/Your existing roster is unchanged\./);
  }
  assert.match(describeFailure({category:'auth_rejected'}),/rejected our authentication/);
  assert.match(describeFailure({category:'rate_limited'}),/requested a retry later/);
});

test('three timestamps answer three questions, and history stays bounded',()=>{
  const store=new Map();const storage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)};
  assert.deepEqual([readRefreshTimes(storage).lastAttempt,readRefreshTimes(storage).lastSuccess,readRefreshTimes(storage).lastComplete],[null,null,null]);
  recordRefreshTimes({at:'2026-12-01T00:00:00.000Z',succeeded:['ARC','HOT','BAD']},storage);
  let times=readRefreshTimes(storage);
  assert.equal(times.lastSuccess,'2026-12-01T00:00:00.000Z');
  assert.equal(times.lastComplete,null,'three of six is not a complete refresh');
  recordRefreshTimes({at:'2026-12-02T00:00:00.000Z',succeeded:['WAR','LUN','FTW']},storage);
  times=readRefreshTimes(storage);
  assert.equal(times.lastComplete,'2026-12-01T00:00:00.000Z','complete = the oldest of the six per-alliance successes');
  recordRefreshTimes({at:'2026-12-03T00:00:00.000Z',succeeded:[]},storage);   // a failed attempt
  times=readRefreshTimes(storage);
  assert.equal(times.lastAttempt,'2026-12-03T00:00:00.000Z');
  assert.equal(times.lastSuccess,'2026-12-02T00:00:00.000Z','a failed attempt never moves the success time');
  const many=Array.from({length:MAX_HISTORY+15},(_,i)=>historyEntry({at:iso(NOW+i),summary:'x'+i}));
  saveRefreshHistory(many,storage);
  assert.equal(refreshHistory(storage).length,MAX_HISTORY);
});

test('history entries carry diagnostics but no credentials or player rows',()=>{
  const entry=historyEntry({at:iso(NOW),summary:'s',succeeded:['ARC'],unavailable:['WAR'],local:'device',
    retrieval:{correlationId:'11111111-2222-3333-4444-555555555555',remote:'unavailable',results:[
      {tag:'WAR',category:'auth_rejected',providerStatus:401,attempts:1,durationMs:120,received:null,accepted:0,Authorization:'Bearer wos_secret',members:[{nick_name:'x'}]}]}});
  const text=JSON.stringify(entry);
  assert.doesNotMatch(text,/wos_secret|Bearer|nick_name|members/);
  assert.equal(entry.results[0].category,'auth_rejected');
  assert.equal(entry.correlationId,'11111111-2222-3333-4444-555555555555');
});
