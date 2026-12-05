import test from 'node:test';
import assert from 'node:assert/strict';
import {applyCastleOperation,validCastleOperation} from '../roster-site/server/castleOperation.js';
import {allocateRallies,copyRallyTeam,moveRallyPlayer,rallyPlan,rallyReserves} from '../src/services/castleRally.js';

const players=['a','b','c','d','e'].map((id,index)=>({id,username:id==='b'?'Ƶora ✦':id,allianceTag:index?'HOT':'ARC'}));
const reads={b:{status:'available',voice:'confirmed'},c:{status:'available'},d:{status:'unavailable'},e:{status:'unknown'}};
const team=(id,fields={})=>({id,name:id,color:'Blue',alliance:'ARC',leader:'',backup:'',locked:false,leaderLocked:false,objective:'',notes:'',slots:2,joiners:[],...fields});
const plan={teams:[team('Alpha',{leader:'a',joiners:[{id:'b',locked:false}]}),team('Bravo',{alliance:'HOT'})],excluded:[]};
const uid=n=>'bbbbbbbb-bbbb-bbbb-bbbb-'+String(n).padStart(12,'0');
const input=(plan,n,expected=null,battle='initial')=>({type:'rally',plan,operation:uid(n),expected,battle});
const data={players,settings:{castleAvailability:{active:'initial',battles:{initial:{records:reads}}}}};
const apply=(operation,source=data)=>applyCastleOperation(source,operation,'fixture','2026-12-05T12:00:00Z');
const saved=board=>({...data,settings:{castleAvailability:board}});

test('battle plan keeps roster memberships and readiness, rejects duplicate primary assignments and revision conflicts',()=>{
  assert.ok(validCastleOperation(input(plan,1)));
  const {board}=apply(input(plan,1));
  assert.deepEqual(rallyPlan(board),plan);
  assert.strictEqual(board.battles.initial.records,reads);
  assert.equal(players[1].allianceTag,'HOT');
  assert.ok(apply(input(plan,1),saved(board)).unchanged);
  assert.match(apply(input(plan,2),saved(board)).error,/another device/);
  const conflicting={...plan,teams:[plan.teams[0],{...plan.teams[1],leader:'b'}]};
  assert.match(apply(input(conflicting,2,uid(1)),saved(board)).error,/conflicting/);
  const next=apply(input(moveRallyPlayer(plan,'b','Bravo','joiner'),3,uid(1)),saved(board)).board;
  assert.equal(rallyPlan(next).teams[1].joiners[0].id,'b');
  const reset=apply({type:'start',battle:'initial',operation:uid(4)},saved(next)).board;
  assert.deepEqual(rallyPlan(reset).teams,[]);
  assert.equal(reset.battles.initial.rallyPlan.teams[1].joiners[0].id,'b');
  assert.match(copyRallyTeam(plan.teams[0],new Map(players.map(player=>[player.id,player]))),/Ƶora ✦ \[HOT → ARC\]/);
});

test('allocation preserves locks, vacancies and reserve exclusions without ranking missing reliability as zero',()=>{
  const locked={...plan,teams:[{...plan.teams[0],joiners:[{id:'b',locked:true}],leaderLocked:true},plan.teams[1]]};
  assert.strictEqual(moveRallyPlayer(locked,'b','Bravo','joiner'),locked);
  assert.deepEqual(rallyReserves(locked,players,reads).map(player=>player.id),['c']);
  assert.deepEqual(rallyReserves({...locked,excluded:['c']},players,reads),[]);
  const next=allocateRallies(locked,players,reads,'Reliability first',true,new Map([['c',1]]));
  assert.deepEqual(next.teams[0].joiners,[{id:'b',locked:true},{id:'c',locked:false}]);
  const {board}=apply(input(locked,1));
  assert.match(apply(input({...locked,teams:[locked.teams[1]]},2,uid(1)),saved(board)).error,/Unlock/);
});

test('rally writes require the matching signed session and a same-origin request',async t=>{
  const {default:handler}=await import('../roster-site/api/castle-availability.js');
  const {accessContext,sessionToken}=await import('../roster-site/server/access.js');
  const env={SESSION_SECRET:'local-rally-test-secret-over-32-characters',ACCESS_PASSWORD_HASH:'test:salt'};
  const old=Object.fromEntries(Object.keys(env).map(key=>[key,process.env[key]]));
  Object.assign(process.env,env);
  t.after(()=>{for(const [key,value] of Object.entries(old)){
    if(value===undefined)delete process.env[key];else process.env[key]=value;
  }});
  const response={setHeader(){},status(status){this.code=status;return this;},json(body){return {code:this.code,body};}};
  const request={method:'POST',headers:{host:'fixture.example',origin:'https://fixture.example'},body:input(plan,1)};
  assert.equal((await handler(request,response)).code,401);
  request.headers.cookie='__Host-caroline_access='+sessionToken();
  assert.equal((await handler(request,response)).body.code,'draft_session_changed');
  request.headers['x-caroline-draft-scope']=accessContext(request).actor;
  request.headers.origin='https://other.example';
  assert.equal((await handler(request,response)).code,403);
});
