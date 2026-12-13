import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createSharedWorkspace} from '../roster-site/src/sharedWorkspace.js';
import {sharedData,mergeWorkspace,resolveConflicts,validateWorkspace,sameWorkspaceValue} from '../roster-site/shared/workspace.js';
const player=(id,extra={})=>({id,fid:id==='a'?'12345':'23456',username:id,notes:'',...extra});
const initial=()=>sharedData({players:[player('a'),player('b')],events:[],customRoles:[],settings:{stateId:'3573'},talPlan:{records:{},teams:[]}});
function server(){let data=null,revision=0;return {get data(){return data;},get revision(){return revision;},async request(method,input){if(method==='GET')return {data:structuredClone(data),revision,updatedAt:'2026-11-07T00:00:00Z'};if(input.revision!==revision)return {conflict:true,data:structuredClone(data),revision};data=JSON.parse(JSON.stringify(input.data,Object.keys(input.data).sort()));data=structuredClone(input.data);revision++;return {data:structuredClone(data),revision,updatedAt:'2026-11-07T00:00:00Z'};}};}
function client(remote,seed=initial(),saved){let cache=saved;const c=createSharedWorkspace({initial:seed,cache:{read:async()=>cache,write:async v=>{cache=structuredClone(v)}},request:(...args)=>remote.request(...args)});return {c,get cache(){return cache}};}
const edit=(c,id,patch)=>c.update(data=>({...data,players:data.players.map(p=>p.id===id?{...p,...patch}:p)}));
test('shared values compare independently of JSONB object key order',()=>{assert.equal(sameWorkspaceValue({b:2,a:1},{a:1,b:2}),true);assert.equal(sameWorkspaceValue([1,2],[2,1]),false);});
test('first publish is explicit; another device loads the same shared roster',async()=>{
 const s=server(),a=client(s);await a.c.initialize();assert.equal(s.revision,0);assert.equal(a.c.getState().mode,'unpublished');await a.c.publish();assert.equal(s.revision,1);
 const b=client(s,sharedData({players:[],events:[],customRoles:[],settings:{stateId:'3573'}}));await b.c.initialize();assert.equal(b.c.getState().joined,true);assert.equal(b.c.getState().local.players.length,2);a.c.dispose();b.c.dispose();
});
test('existing device data requires joining and is retained as a device backup',async()=>{
 const s=server(),a=client(s);await a.c.initialize();await a.c.publish();const seed=initial();seed.players[0].notes='Device only';const b=client(s,seed);await b.c.initialize();assert.equal(b.c.getState().mode,'join');assert.equal(s.data.players[0].notes,'');await b.c.join();assert.equal(b.cache.deviceBackup.players[0].notes,'Device only');assert.equal(b.c.getState().local.players[0].notes,'');a.c.dispose();b.c.dispose();
});
test('two leaders merge edits to different players and fields without loss',async()=>{
 const s=server(),a=client(s);await a.c.initialize();await a.c.publish();const b=client(s,initial(),{...a.cache});await b.c.initialize();edit(a.c,'a',{notes:'Leader A'});edit(b.c,'b',{username:'New B'});await a.c.sync();await b.c.sync();await a.c.sync();assert.equal(s.data.players[0].notes,'Leader A');assert.equal(s.data.players[1].username,'New B');assert.equal(a.c.getState().local.players[1].username,'New B');a.c.dispose();b.c.dispose();
});
test('same-field conflicts wait for a deliberate choice while other edits merge',async()=>{
 const s=server(),a=client(s);await a.c.initialize();await a.c.publish();const b=client(s,initial(),{...a.cache});await b.c.initialize();edit(a.c,'a',{notes:'A'});edit(b.c,'a',{notes:'B'});edit(b.c,'b',{notes:'Independent'});await a.c.sync();await b.c.sync();assert.equal(b.c.getState().conflicts.length,1);assert.equal(s.data.players[0].notes,'A');await b.c.resolve('shared');await b.c.sync();assert.equal(s.data.players[0].notes,'A');assert.equal(s.data.players[1].notes,'Independent');a.c.dispose();b.c.dispose();
});
test('network loss after commit preserves pending edits and retry does not create another revision',async()=>{
 const s=server();let lost=false;const remote={async request(method,input){const result=await s.request(method,input);if(method==='POST'&&!lost){lost=true;throw Error('Offline');}return result;}};const a=client(remote);await a.c.initialize();await a.c.publish();assert.equal(s.revision,1);assert.equal(a.cache.local.players.length,2);await a.c.sync();assert.equal(s.revision,1);assert.equal(a.c.getState().joined,true);a.c.dispose();
});
test('offline edits survive reload and a failed authorization leaves the durable copy intact',async()=>{
 const s=server(),a=client(s);await a.c.initialize();await a.c.publish();edit(a.c,'a',{notes:'Waiting'});const denial={request:async()=>{throw Object.assign(Error('Sign in again'),{status:401})}};const b=client(denial,initial(),a.c.getState());await b.c.initialize();assert.equal(b.cache.local.players[0].notes,'Waiting');assert.ok(b.c.getState().status.includes('Sign in'));a.c.dispose();b.c.dispose();
});
test('concurrent cross-legion moves and deletion-versus-edit produce resolvable conflicts',()=>{
 const base=initial();base.talPlan.teams=['HOT','ARC','BAD'].map((host,i)=>({id:host,host,slots:[],members:i===0?[{id:'a',role:'combatant'}]:[]}));const mine=structuredClone(base),shared=structuredClone(base);mine.talPlan.teams[0].members=[];mine.talPlan.teams[1].members=[{id:'a',role:'combatant'}];shared.talPlan.teams[0].members=[];shared.talPlan.teams[2].members=[{id:'a',role:'combatant'}];const merged=mergeWorkspace(base,mine,shared);assert.ok(merged.conflicts.length);validateWorkspace(resolveConflicts(merged.data,merged.conflicts,'shared'));
 const deleted=structuredClone(base);deleted.players=deleted.players.filter(p=>p.id!=='a');const edited=structuredClone(base);edited.players[0].notes='Keep';const deletion=mergeWorkspace(base,deleted,edited);assert.ok(deletion.conflicts.length);assert.equal(resolveConflicts(deletion.data,deletion.conflicts,'shared').players.find(p=>p.id==='a').notes,'Keep');
});
test('workspace validation rejects permissions, prototype fields, cross-state data and duplicate assignments',()=>{
 for(const bad of [{...initial(),role:'player'},{...initial(),settings:{stateId:'3543'}},{...initial(),players:[player('a'),player('a')]}])assert.throws(()=>validateWorkspace(bad));
 const bad=initial();bad.players[0].providerDetails={stateId:'3543'};assert.throws(()=>validateWorkspace(bad));assert.throws(()=>validateWorkspace(JSON.parse('{"players":[],"events":[],"customRoles":[],"settings":{"stateId":"3573"},"talPlan":{"constructor":{}}}')));
});
test('two initial publishers cannot overwrite one another',async()=>{
 const s=server(),a=client(s),b=client(s);await Promise.all([a.c.initialize(),b.c.initialize()]);edit(b.c,'a',{username:'Other seed'});await Promise.all([a.c.publish(),b.c.publish()]);assert.equal(s.revision,1);assert.equal(b.c.getState().mode,'join');assert.equal(s.data.players[0].username,'a');a.c.dispose();b.c.dispose();
});
test('same-player edits to different fields merge, and different registration checks remain checked',()=>{
 const base=initial();base.talPlan.teams=[{id:'HOT',host:'HOT',slots:[],members:[{id:'a',role:'combatant',registered:false},{id:'b',role:'combatant',registered:false}]}];
 const mine=structuredClone(base),shared=structuredClone(base);mine.players[0].notes='Mine';shared.players[0].alias='Other';mine.talPlan.teams[0].members[0].registered=true;shared.talPlan.teams[0].members[1].registered=true;
 const merged=mergeWorkspace(base,mine,shared);assert.equal(merged.conflicts.length,0);assert.equal(merged.data.players[0].notes,'Mine');assert.equal(merged.data.players[0].alias,'Other');assert.ok(merged.data.talPlan.teams[0].members.every(m=>m.registered));
});
test('site and Edge Function validate with the same shared module',async()=>{
 const {readFile}=await import('node:fs/promises');const [site,edge]=await Promise.all([readFile(new URL('../roster-site/shared/workspace.js',import.meta.url),'utf8'),readFile(new URL('../supabase/functions/caroline3573-workspace/workspace.js',import.meta.url),'utf8')]);assert.equal(edge,site);
});
test('sync failures expose an actionable issue which clears only after verified recovery',async()=>{
 const s=server(),a=client(s);await a.c.initialize();await a.c.publish();const saved=a.c.getState();a.c.dispose();let online=false;
 const remote={request:(...args)=>online?s.request(...args):Promise.reject(Error('Network unavailable'))};const b=client(remote,initial(),saved);await b.c.initialize();assert.equal(b.c.getState().issueKind,'offline');edit(b.c,'a',{notes:'Queued'});assert.equal(b.c.getState().issueKind,'offline');online=true;await b.c.sync();assert.equal(b.c.getState().issue,null);assert.equal(s.data.players[0].notes,'Queued');b.c.dispose();
});
test('manual sync reports start and checked time even with no changes',async()=>{
 const s=server(),a=client(s);await a.c.initialize();await a.c.publish();let release;const gate=new Promise(resolve=>{release=resolve});let blocked=false;
 const states=[];const b=createSharedWorkspace({initial:initial(),cache:{read:async()=>a.cache,write:async()=>{}},onStatus:v=>states.push(v),request:async(...args)=>{if(blocked)await gate;return s.request(...args);}});await b.initialize();blocked=true;const pending=b.sync();assert.equal(b.getState().syncing,true);release();await pending;assert.equal(b.getState().syncing,false);assert.ok(b.getState().checkedAt);assert.ok(states.some(v=>v.status==='Syncing…'));a.c.dispose();b.dispose();
});
test('API refresh from one leader reaches another while manual notes and battle plans merge',async()=>{
 const s=server(),a=client(s);await a.c.initialize();await a.c.publish();const b=client(s,initial(),a.cache);await b.c.initialize();edit(b.c,'a',{notes:'Keep availability constraint'});a.c.update(d=>({...d,players:d.players.map(p=>p.id==='a'?{...p,username:'API new name',providerStats:{stateId:'3573',power:999}}:p),settings:{...d.settings,lastApiRefresh:{at:'2026-11-07T12:00:00Z',scope:'HOT'}}}));b.c.update(d=>({...d,events:[{id:'battle',kind:'battle-plan',participants:[{id:'a',power:'1234'}]}]}));await a.c.sync();await b.c.sync();await a.c.sync();assert.equal(b.c.getState().local.players[0].username,'API new name');assert.equal(a.c.getState().local.players[0].notes,'Keep availability constraint');assert.equal(a.c.getState().local.events[0].participants[0].power,'1234');assert.equal(b.c.getState().local.settings.lastApiRefresh.scope,'HOT');a.c.dispose();b.c.dispose();
});

test('reusable teamwork defaults synchronize between leaders and leave match overrides independent',async()=>{
 const s=server(),a=client(s);await a.c.initialize();await a.c.publish();
 const b=client(s,initial(),{...a.cache});await b.c.initialize();
 a.c.update(data=>({...data,talTeamPreferences:{players:{a:{priority:true,reliable:true}},pairs:[['a','b']]} }));
 await a.c.sync();await b.c.sync();
 assert.equal(b.c.getState().local.talTeamPreferences.players.a.priority,true);
 assert.deepEqual(s.data.talTeamPreferences.pairs,[['a','b']]);
 assert.equal(b.c.getState().local.events.length,0);
 a.c.dispose();b.c.dispose();
});
test('invalid teamwork fields and self relationships are rejected by workspace validation',()=>{
 const base=initial();
 assert.throws(()=>validateWorkspace({...base,talTeamPreferences:{players:{a:{reliable:'yes'}},pairs:[]}}),/Invalid TAL teamwork player preference/);
 assert.throws(()=>validateWorkspace({...base,talTeamPreferences:{players:{},pairs:[['a','a']]}}),/Invalid TAL teamwork pairing/);
 assert.doesNotThrow(()=>validateWorkspace({...base,talTeamPreferences:{players:{a:{reliable:false,voice:true}},pairs:[['a','b']]}}));
});

test('TAL registration and availability edits persist through a device reload',async()=>{
 const s=server(),a=client(s);await a.c.initialize();await a.c.publish();
 a.c.update(data=>({...data,talPlan:{...data.talPlan,availability:{a:['12:00','19:00']},teams:[{id:'HOT:1',host:'HOT',number:1,slots:['02:00','12:00','19:00'],members:[{id:'a',role:'combatant',registered:true}],candidates:[]}]} }));
 await a.c.sync();
 assert.equal(s.data.talPlan.teams[0].members[0].registered,true);
 assert.deepEqual(s.data.talPlan.availability.a,['12:00','19:00']);
 const b=client(s,initial(),a.cache);await b.c.initialize();
 assert.equal(b.c.getState().local.talPlan.teams[0].members[0].registered,true);
 assert.deepEqual(b.c.getState().local.talPlan.availability.a,['12:00','19:00']);
 a.c.dispose();b.c.dispose();
});
test('simultaneous TAL edits to different players merge without losing registration',async()=>{
 const s=server(),a=client(s);await a.c.initialize();await a.c.publish();
 a.c.update(data=>({...data,talPlan:{...data.talPlan,teams:[{id:'HOT:1',host:'HOT',number:1,slots:['02:00','12:00','19:00'],members:[{id:'a',role:'combatant',registered:false},{id:'b',role:'substitute',registered:false}],candidates:[]}],availability:{a:['12:00'],b:['19:00']}}}));
 await a.c.sync();
 const b=client(s,initial(),a.cache);await b.c.initialize();
 a.c.update(data=>({...data,talPlan:{...data.talPlan,teams:data.talPlan.teams.map(t=>({...t,members:t.members.map(m=>m.id==='a'?{...m,registered:true}:m)}))}}));
 b.c.update(data=>({...data,talPlan:{...data.talPlan,availability:{...data.talPlan.availability,b:['12:00','19:00']},teams:data.talPlan.teams.map(t=>({...t,members:t.members.map(m=>m.id==='b'?{...m,registered:true}:m)}))}}));
 await a.c.sync();await b.c.sync();await a.c.sync();
 assert.equal(s.data.talPlan.teams[0].members.find(m=>m.id==='a').registered,true);
 assert.equal(s.data.talPlan.teams[0].members.find(m=>m.id==='b').registered,true);
 assert.deepEqual(s.data.talPlan.availability.b,['12:00','19:00']);
 assert.equal(a.c.getState().conflicts.length,0);
 a.c.dispose();b.c.dispose();
});

test('two leaders editing different TAL match drafts synchronize without overwriting either',async()=>{
 const serverState=server(),a=client(serverState);await a.c.initialize();await a.c.publish();
 const b=client(serverState,initial(),a.cache);await b.c.initialize();
 const draft=(leader)=>({chosen:[leader],groups:[{key:1,color:'blue',leader,members:[]}],updatedAt:'2026-11-16T01:00:00Z'});
 const keyA='HOT:1:2026-11-16:12:00',keyB='ARC:1:2026-11-16:19:00';
 const put=(c,key,value)=>c.update(data=>({...data,talTeamPreferences:{...(data.talTeamPreferences||{}),drafts:{...(data.talTeamPreferences?.drafts||{}),[key]:value}}}));
 put(a.c,keyA,draft('a'));put(b.c,keyB,draft('b'));
 await a.c.sync();await b.c.sync();await a.c.sync();
 assert.deepEqual(serverState.data.talTeamPreferences.drafts[keyA],draft('a'));
 assert.deepEqual(serverState.data.talTeamPreferences.drafts[keyB],draft('b'));
 assert.deepEqual(a.c.getState().local.talTeamPreferences.drafts[keyB],draft('b'));
 assert.equal(a.c.getState().conflicts.length,0);
 a.c.dispose();b.c.dispose();
});
test('two live workspace clients surface conflicting TAL leader edits and retain unrelated updates',async()=>{
 const remote=server(),first=client(remote);await first.c.initialize();await first.c.publish();
 const second=client(remote,initial(),first.cache);await second.c.initialize();
 const key='HOT:1:2026-11-16:12:00';
 const draft=leader=>({chosen:['a','b'],groups:[{key:1,color:'blue',leader,members:[]}],updatedAt:'2026-11-16T01:00:00Z'});
 const put=(c,leader)=>c.update(data=>({...data,talTeamPreferences:{...(data.talTeamPreferences||{}),drafts:{...(data.talTeamPreferences?.drafts||{}),[key]:draft(leader)}}}));
 put(first.c,'a');await first.c.sync();await second.c.sync();
 put(first.c,'b');put(second.c,'c');
 second.c.update(data=>({...data,players:data.players.map(p=>p.id==='b'?{...p,notes:'Second leader note'}:p)}));
 await first.c.sync();await second.c.sync();
 assert.ok(second.c.getState().conflicts.length,'Same-match leader edits must surface an explicit conflict');
 assert.equal(remote.data.talTeamPreferences.drafts[key].groups[0].leader,'b','Remote leader must not be silently replaced');
 await second.c.resolve('shared');await second.c.sync();
 assert.equal(remote.data.talTeamPreferences.drafts[key].groups[0].leader,'b','Choosing shared must retain the remote team leader');
 assert.equal(remote.data.players.find(p=>p.id==='b').notes,'Second leader note','Unrelated notes must still synchronize');
 first.c.dispose();second.c.dispose();
});
test('simultaneous changes to the same TAL team leader produce an explicit conflict',()=>{
 const base=initial();base.talTeamPreferences={drafts:{'HOT:1:2026-11-16:12:00':{groups:[{key:1,color:'blue',leader:'a',members:[]}]}}};
 const mine=structuredClone(base),shared=structuredClone(base);
 mine.talTeamPreferences.drafts['HOT:1:2026-11-16:12:00'].groups[0].leader='b';
 shared.talTeamPreferences.drafts['HOT:1:2026-11-16:12:00'].groups[0].leader='c';
 const result=mergeWorkspace(base,mine,shared);
 assert.ok(result.conflicts.length,'Conflicting team leaders must not silently overwrite each other');
});

test('consecutive attendance receipts reconcile locally without downloading a roster',async()=>{
 const s=server(),publisher=client(s);
 await publisher.c.initialize();
 await publisher.c.publish();
 let requests=0;
 const b=client({request:(...args)=>{requests++;return s.request(...args);}},initial(),publisher.cache);
 await b.c.initialize();
 const occurrenceId='["foundry","ARC",1]',operationId='attendance-op';
 const receipt={occurrenceId,type:'individual',at:'2026-11-08T01:00:00Z'};
 const result={revision:2,patch:{occurrenceId,operationId,records:{a:{result:'excused'}},receipt}};
 try{
  assert.equal(b.c.receiveAttendance(result),true);
  assert.equal(b.c.getState().local.players[0].plannerAttendance[occurrenceId].result,'excused');
  assert.equal(b.c.getState().local.foundry.attendanceOperations[operationId].type,'individual');
  assert.equal(b.c.receiveAttendance({...result,revision:1}),true);
  assert.equal(b.c.receiveAttendance({...result,revision:4}),false);
  assert.equal(b.c.getState().revision,2);
  assert.equal(requests,1);
 }finally{publisher.c.dispose();b.c.dispose();}
});

test('Foundry registration and exact event power reach a second organiser through shared sync',async t=>{
 const {plannerSlot,updateEventPlanner}=await import('../src/services/eventPlanner.js');
 const {sharedPower}=await import('../src/services/eventPower.js');
 const {inspectImportOperation}=await import('../src/services/importOperations.js');
 const s=server(),a=client(s);
 await a.c.initialize();await a.c.publish();
 const b=client(s,initial(),{...a.cache});
 t.after(()=>{a.c.dispose();b.c.dispose()});
 await b.c.initialize();
 const action={kind:'foundry',alliance:'ARC',legion:1,expectedOccurrenceId:plannerSlot(null,'foundry','ARC',1).occurrenceId,
   expectedRegistrations:{},protectStartedRoster:true,roleChanges:[{id:'a',role:'join',expectedRole:''}],powers:[{id:'a',value:3456}]};
 await a.c.update(data=>updateEventPlanner(data,action));
 await a.c.sync();await b.c.sync();
 const data=b.c.getState().local;
 assert.equal(inspectImportOperation(data,action).state,'applied');
 assert.equal(sharedPower(data.foundry,'foundry','ARC',1,data.players).values.a,3456);
 assert.equal(plannerSlot(data.foundry,'foundry','ARC',1).registrations.a,'join');
});

test('separate leaders receive historical attendance and conflicting corrections stay separate',async()=>{
 const {applyPast,saved}=await import('../roster-site/src/events/history.js');
 const remote=server(),a=client(remote);
 await a.c.initialize();await a.c.publish();
 const b=client(remote,initial(),{...a.cache});
 try{
  await b.c.initialize();
  const e={id:'past',version:'a',state:'3573',kind:'foundry',legion:1,alliance:'ARC',method:'known',date:'2024-01-01',time:'',rows:[{id:'a',role:'join',status:'pending'}]};
  await a.c.update(w=>applyPast(w,e));await a.c.sync();await b.c.sync();
  assert.equal(saved(b.c.getState().local)[0].version,'a');
  const edit=(c,status)=>c.update(w=>applyPast(w,{...e,baseVersion:'a',version:status,rows:[{...e.rows[0],status}]}));
  await edit(a.c,'attended');await edit(b.c,'excused');await a.c.sync();await b.c.sync();
  assert.ok(b.c.getState().conflicts.length);
  assert.equal(saved(remote.data)[0].rows[0].status,'attended');
 }finally{a.c.dispose();b.c.dispose()}
});
