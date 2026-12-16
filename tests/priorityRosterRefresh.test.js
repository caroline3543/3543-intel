import test from 'node:test';
import assert from 'node:assert/strict';
import {commitPriorityRefresh,preparePriorityRefresh} from '../roster-site/server/priorityRosterRefresh.js';
import {PRIORITY_ALLIANCES} from '../src/services/state3573Alliances.js';

const now = Date.parse('2026-11-22T20:00:00Z');
const asOf = new Date(now - 1000).toISOString();
const roster = (tag, ids) => ({data:{
  ok:true, fresh:true, kid:3573, tag, cached_at:asOf,
  alliance:{kid:3573,abbr:tag,count:ids.length},
  members:ids.map(fid => ({chief_id:fid,kid:3573,nick_name:'Player '+fid}))
}});
const player = (fid, allianceTag, extra={}) => ({id:fid,fid,allianceTag,notes:'Preserve',...extra});

test('priority refresh follows confirmed roster sightings and queues only unmatched absences', () => {
  const players=[
    player('1001','ARC'),player('1002','ARC'),player('1003','WAR'),
    player('1004','FARM'),player('1005',''),player('1006','HOT',{membershipStatus:'transferred_out'}),
    player('1007','LUN',{manualMembershipAt:new Date(now).toISOString()})
  ];
  const responses=new Map([
    ['ARC',roster('ARC',[])],['HOT',roster('HOT',['1001','1006','1008'])],
    ['BAD',roster('BAD',[])],['LUN',roster('LUN',[])],['FTW',roster('FTW',[])],['FARM',roster('FARM',['1002'])]
  ]);
  const result=preparePriorityRefresh({players,settings:{}},responses,now);
  assert.deepEqual(result.succeeded,['ARC','HOT','BAD','LUN','FTW']);
  assert.deepEqual(result.unavailable,['WAR']);
  assert.deepEqual(result.missing,['1002']);
  assert.equal(result.workspace.players[0].allianceTag,'HOT');
  assert.equal(result.workspace.players[0].membershipLastSuccessfulAt,asOf);
  assert.equal(result.workspace.players[0].notes,'Preserve');
  assert.equal(result.workspace.players[5].membershipStatus,'transferred_out');
  assert.ok(result.workspace.players.some(p=>p.fid==='1008'));
});

test('missing, stale, partial or duplicate evidence cannot justify an unverified roster change', () => {
  const players=[player('1001','ARC'),player('1002','BAD'),player('1003','WAR')];
  const responses=new Map(PRIORITY_ALLIANCES.map(tag=>[tag,roster(tag,[])]));
  responses.get('ARC').data.fresh=false;
  responses.get('BAD').data.alliance.count=1;
  responses.set('HOT',roster('HOT',['1003']));
  responses.set('LUN',roster('LUN',['1003']));
  const result=preparePriorityRefresh({players},responses,now);
  assert.deepEqual(result.unavailable,['ARC','BAD']);
  assert.deepEqual(result.missing,[]);
  assert.deepEqual(result.workspace.players,players);
});

for(const compact of [false,true])test(`quick button waits for all five lists and saves through the ${compact?'compact':'legacy'} path`, async () => {
  const {default:handle}=await import('../roster-site/api/priority-roster-refresh.js');
  const {sessionToken}=await import('../roster-site/server/access.js');
  const host='fixture.example';
  const config={SESSION_SECRET:'isolated-roster-refresh-test-secret-long-enough',ACCESS_PASSWORD_HASH:'fixture:hash',
    GAME_API_URL:'https://isolated-fixture.invalid',GAME_API_PUBLIC_KEY:'fixture',
    GAME_SITE_TOKEN:'fixture',VERCEL_ENV:'preview',STATE_3573_PREVIEW_API_ORIGIN:'https://isolated-fixture.invalid'};
  const originals=Object.fromEntries(Object.keys(config).map(key=>[key,process.env[key]]));
  const originalFetch=globalThis.fetch;
  const calls=[];
  let saved;
  Object.assign(process.env,config);
  try {
    globalThis.fetch=async (_url, options)=>{
      const input=JSON.parse(options.body);
      calls.push(input.action==='workspace-operation-lease'?input.operation:input.action==='alliance'?input.tag:input.action);
      if(input.action==='workspace-operation-lease'){
        assert.equal(input.scope,'priority-rosters');
        return Response.json({acquired:true});
      }
      if(input.action==='read'){
        assert.equal(input.priorityMode,1);
        return compact?Response.json({priorityApply:true}):Response.json({revision:2,data:{players:[
          player('1001','ARC'),player('1002','ARC'),player('1003','FARM')
        ]}});
      }
      if(input.action==='priority-roster-apply'){
        assert.ok(compact);
        assert.equal(Object.hasOwn(input,'data'),false);
        assert.deepEqual(Object.keys(input.snapshots),PRIORITY_ALLIANCES);
        return Response.json({succeeded:PRIORITY_ALLIANCES,unavailable:[],found:1,missing:1,queued:1});
      }
      if(input.action==='priority-roster-refresh'){
        saved=input;
        return Response.json({queued:input.missing.length});
      }
      assert.equal(input.wait,input.tag==='HOT' && calls.filter(tag=>tag==='HOT').length===2 ? 10 : 25);
      if(input.tag==='HOT' && input.wait===25){
        return Response.json({data:{fresh:false,refresh:'queued',retry_after:0}});
      }
      // A priority alliance never has zero members; an empty roster is not authoritative
      // at the route (see 3573-player-retrieval-reliability.test.js), so give each a member.
      const body=roster(input.tag,input.tag==='HOT'?['1002']:['9'+(1000+PRIORITY_ALLIANCES.indexOf(input.tag))]);
      body.data.cached_at=new Date(Date.now()-1000).toISOString();
      return Response.json(body);
    };
    const res={status(code){this.code=code;return this;},setHeader(){},json(body){return {status:this.code,body};}};
    const result=await handle({method:'POST',headers:{host,origin:'https://'+host,cookie:'__Host-caroline_access='+sessionToken(config)}},res);
    assert.deepEqual(calls,['acquire','read',...PRIORITY_ALLIANCES,'HOT',compact?'priority-roster-apply':'priority-roster-refresh','release']);
    if(!compact){
      assert.deepEqual(saved.missing,['1001']);
      assert.equal(saved.data.players[1].allianceTag,'HOT');
    }
    const {retrieval,...receipt}=result.body;
    assert.equal(retrieval.results.length,PRIORITY_ALLIANCES.length);
    assert.ok(retrieval.results.every(item=>item.category===null));
    assert.deepEqual({status:result.status,body:receipt},{status:200,body:{succeeded:PRIORITY_ALLIANCES,unavailable:[],found:compact?1:PRIORITY_ALLIANCES.length,missing:1,queued:1}});
  } finally {
    globalThis.fetch=originalFetch;
    for(const [key,value] of Object.entries(originals)){
      if(value===undefined)delete process.env[key];else process.env[key]=value;
    }
  }
});

test('a concurrent edit survives priority refresh without sending a conflict workspace to the browser',async()=>{
  const snapshots=new Map([['HOT',roster('HOT',['1001'])]]);
  snapshots.get('HOT').data.cached_at=new Date(Date.now()-1000).toISOString();
  const previous={revision:2,data:{players:[player('1001','ARC')]}};
  const latest={revision:3,data:{players:[player('1001','ARC',{notes:'Concurrent edit'})]}};
  const result=await commitPriorityRefresh(previous,snapshots,async()=>latest,async(revision,workspace)=>{
    if(revision===2)return {conflict:true};
    assert.equal(revision,3);
    assert.equal(workspace.players[0].notes,'Concurrent edit');
    assert.equal(workspace.players[0].allianceTag,'HOT');
    return {queued:0};
  });
  assert.equal(result.status,200);
  assert.equal(Object.hasOwn(result,'workspace'),false);
  assert.deepEqual(result.succeeded,['HOT']);
});
