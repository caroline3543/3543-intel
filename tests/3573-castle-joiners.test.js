import test from 'node:test';
import assert from 'node:assert/strict';
import {applyCastleOperation,commitCastleOperation,validCastleOperation} from '../roster-site/server/castleOperation.js';
import handler from '../roster-site/api/castle-availability.js';
import {sessionToken} from '../roster-site/server/access.js';
import {castleBoard,castleCopy,castleMatches,castlePool,castleRecords,nextCastleStatus} from '../src/services/castleJoiners.js';

const uid = n => 'aaaaaaaa-aaaa-aaaa-aaaa-'+String(n).padStart(12,'0');
const mark = (player,status,n,expected=null,battle='initial')=>({type:'set',player,status,battle,expected,operation:uid(n)});
const sample = {settings:{stateId:'3573'},players:[
  {id:'a',username:'Rally A',allianceTag:'HOT',troops:{infantry:'Helios FC8',marksman:'Helios FC5'},joinerHeroes:[{hero:'Norah',skillLevel:5}]},
  {id:'b',username:'Rally B',allianceTag:'HOT',troops:{infantry:'Helios FC7',lancer:'T10 FC8'}},
  {id:'c',username:'Rally C',allianceTag:'hot',troops:{infantry:'Helios',lancer:'Helios FC7',marksman:'Helios FC7'},joinerHeroes:[{hero:'Norah',skillLevel:4}]},
  {id:'d',username:'Departed',allianceTag:'HOT',membershipStatus:'transferred_out',troops:{infantry:'Helios FC8'}},
  {id:'e',username:'Unverified',allianceTag:'HOT',membershipStatus:'unverified',troops:{infantry:'Helios FC8'}},
  {id:'absent',username:'Former member',allianceTag:'HOT',membershipStatus:'not_in_roster',troops:{infantry:'Helios FC8'}},
  {id:'f',username:'None',allianceTag:'HOT',furnaceLevel:'FC8',troops:{infantry:'Not Helios',marksman:'Unknown'}},
]};
const result = (entries,required=[],norah=false,filter='all',records={},optimistic={},order={})=>
  castleMatches(entries,required,norah,filter,records,optimistic,order);

test('alliance identity stays case-sensitive and Helios and Norah filters are literal',()=>{
  const hot=castlePool(sample.players,'HOT'), all=castlePool(sample.players,'');
  assert.deepEqual(hot.counts,[2,0,1]);
  assert.deepEqual(all.counts,[3,1,2]);
  assert.deepEqual(result(hot.entries,['infantry']).map(x=>x.player.id),['a','b']);
  assert.deepEqual(result(hot.entries,['infantry','marksman']).map(x=>x.player.id),['a']);
  assert.deepEqual(result(all.entries,['infantry','marksman','lancer']).map(x=>x.player.id),['c']);
  assert.deepEqual(result(all.entries,[],true).map(x=>x.player.id),['a']);
  assert.equal(castleCopy(result(all.entries),''),'Rally A [HOT]\nRally B [HOT]\nRally C [hot]');
});

test('unknown is separate and optimistic status changes the filter before ordering settles',()=>{
  const {entries}=castlePool(sample.players,'HOT');
  assert.equal(result(entries,[],false,'available').length,0);
  assert.equal(result(entries,[],false,'unavailable').length,0);
  const active={b:{status:'available'}};
  assert.deepEqual(result(entries,[],false,'all',active).map(x=>x.player.id),['b','a']);
  assert.deepEqual(result(entries,[],false,'all',active,{}, {b:'unknown'}).map(x=>x.player.id),['a','b']);
  assert.deepEqual(result(entries,[],false,'unavailable',active,{b:{status:'unavailable'}}).map(x=>x.player.id),['b']);
  assert.deepEqual(['unknown','available','unavailable'].map(nextCastleStatus),['available','unavailable','available']);
});

test('retry, undo and new occurrences preserve historical records and reject stale changes',()=>{
  const at='2026-12-01T00:00:00.000Z';
  const run=(data,input)=>applyCastleOperation(data,input,'organiser-test',at);
  const save=(data,board)=>({...data,settings:{...data.settings,castleAvailability:board}});
  const first=mark('a','available',1), initial=save(sample,run(sample,first).board);
  assert.deepEqual(castleRecords(castleBoard(initial)).a,{status:'available',operation:uid(1),updatedAt:at,updatedBy:'organiser-test'});
  assert.equal(run(initial,first).unchanged,true);
  assert.match(run(initial,mark('a','unavailable',2)).error,/another device/);
  const reset=save(initial,run(initial,mark('a','unknown',3,uid(1))).board);
  assert.equal(castleRecords(castleBoard(reset)).a.status,'unknown');
  assert.match(run(reset,mark('f','available',4)).error,/eligible/);
  const occurrence={type:'start',battle:'initial',operation:uid(5)};
  const next=save(reset,run(reset,occurrence).board);
  assert.deepEqual(castleRecords(castleBoard(next)),{});
  assert.equal(castleBoard(next).battles.initial.records.a.status,'unknown');
  assert.match(run(next,mark('a','available',6)).error,/new Castle Battle/);
  assert.equal(run(next,occurrence).unchanged,true);
  assert.ok(!validCastleOperation({...first,actor:'another organiser'}));
});

test('revision conflict preserves other players and unrelated workspace fields',async()=>{
  let snapshot={revision:7,data:sample};
  let first=true;
  const result=await commitCastleOperation(mark('a','available',1),'a',async()=>snapshot,async(revision,data)=>{
    assert.equal(revision,snapshot.revision);
    if (first) {
      first=false;
      const other=applyCastleOperation(snapshot.data,mark('b','unavailable',2),'b',new Date().toISOString());
      snapshot={revision:8,data:{...snapshot.data,settings:{...snapshot.data.settings,castleAvailability:other.board,otherEdit:true}}};
      return {conflict:true,...snapshot};
    }
    snapshot={revision:9,data};
    return snapshot;
  });
  assert.equal(result.status,200);
  assert.equal(snapshot.data.settings.otherEdit,true);
  assert.equal(castleRecords(result.board).a.status,'available');
  assert.equal(castleRecords(result.board).b.status,'unavailable');
  assert.strictEqual(snapshot.data.players,sample.players);
});

test('endpoint rejects unauthenticated and off-origin availability changes',async()=>{
  const res=()=>({setHeader(){},status(code){this.code=code;return this;},json(data){return {status:this.code,data};}});
  const request={method:'POST',headers:{host:'preview.example',origin:'https://other.example'},body:mark('a','available',1)};
  assert.equal((await handler(request,res())).status,401);
  const keys=['SESSION_SECRET','ACCESS_PASSWORD_HASH'];
  const original=keys.map(key=>process.env[key]);
  try {
    process.env.SESSION_SECRET='test-only-secret-that-is-long-enough';
    process.env.ACCESS_PASSWORD_HASH='test:salt';
    request.headers.cookie='__Host-caroline_access='+sessionToken();
    assert.equal((await handler(request,res())).status,403);
  } finally {
    keys.forEach((key,index)=>{if(original[index]===undefined)delete process.env[key];else process.env[key]=original[index];});
  }
});

test('production availability sends one small authenticated operation and preserves conflict details',async t=>{
  const config={SESSION_SECRET:'test-only-secret-that-is-long-enough',ACCESS_PASSWORD_HASH:'test:salt',
    GAME_API_URL:'https://isolated-fixture.invalid',GAME_API_PUBLIC_KEY:'fixture',GAME_SITE_TOKEN:'fixture',
    VERCEL_ENV:'production'};
  const original=Object.fromEntries(Object.keys(config).map(key=>[key,process.env[key]]));
  Object.assign(process.env,config);
  t.after(()=>{for(const [key,value] of Object.entries(original)){
    if(value===undefined)delete process.env[key];else process.env[key]=value;
  }});
  const operation=mark('a','available',1);
  const request={method:'POST',headers:{host:'fixture.example',origin:'https://fixture.example',
    cookie:'__Host-caroline_access='+sessionToken()},body:operation};
  const reply={revision:9,board:{active:'initial',battles:{}},error:'Availability changed on another device.'};
  let restricted=false;
  const upstream=t.mock.method(globalThis,'fetch',async(url,options)=>{
    assert.equal(url,'https://isolated-fixture.invalid/functions/v1/caroline3573-workspace');
    const requestBody=JSON.parse(options.body);
    assert.equal(requestBody.action,'castle-availability');
    assert.deepEqual(requestBody.operation,operation);
    assert.equal(Object.hasOwn(requestBody,'data'),false);
    return restricted ? Response.json({message:'Quota exceeded'},{status:402}) : Response.json(reply,{status:409});
  });
  const res={setHeader(){},status(code){this.code=code;return this;},json(data){return {status:this.code,data};}};
  assert.deepEqual(await handler(request,res),{status:409,data:reply});
  assert.equal(upstream.mock.callCount(),1);
  restricted=true;
  const blocked=await handler(request,res);
  assert.equal(blocked.status,503);
  assert.equal(blocked.data.code,'storage_restricted');
  assert.equal(upstream.mock.callCount(),2);
});
