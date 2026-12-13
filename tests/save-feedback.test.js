import test from 'node:test';
import assert from 'node:assert/strict';
import {createSharedWorkspace} from '../roster-site/src/sharedWorkspace.js';
import {sharedData,validateWorkspace} from '../roster-site/shared/workspace.js';
import {blankDraft,transferredRow,transferLabel,fromRecord,toRecord,summary} from '../roster-site/src/events/recorder.js';
import {applyPast,summaries} from '../roster-site/src/events/history.js';

test('Transferred names survive corrections without a profile or alias',()=>{
 const d=blankDraft('3573','HOT','2025-01-01','foundry',1,()=>true);
 const index={byId:new Map(),byName:new Map()};
 const p=transferredRow('雪 • Alice');
 d.transferred=[p];d.text.cb=transferLabel(p);
 d.totals={ca:0,sa:0,cb:1,ce:0,sn:0};
 assert.equal(summary(d,index).errors,0);
 const event={...toRecord(d,index),version:'1'};
 const w=applyPast(sharedData({}),event);
 validateWorkspace(w);
 assert.deepEqual(w.players,[]);
 assert.equal(w.foundry.attendanceAliases,undefined);
 assert.equal(summaries([event]).size,0);
 assert.deepEqual(toRecord(fromRecord(event,index),index).rows,event.rows);
 assert.deepEqual(event.rows,[{...p,role:'join',status:'no-show',confirmed:true}]);
 d.text.ca=d.text.cb;
 assert.ok(summary(d,index).errors);
 d.text.ca='';d.text.cb+='\n'+transferLabel(p);
 assert.ok(summary(d,index).errors);
});
for(const mode of ['success','device','network','mismatch','overlap']){
 test('Operation confirmation · '+mode,async t=>{
  const initial=sharedData({});let broken=false,post=0,rev=1,retry,gate;
  const phases=[];
  const begin=()=>({change:(name,action)=>{phases.push(name);retry=action},close(){}});
  const client=createSharedWorkspace({initial,cache:{read:async()=>null,write:async()=>{if(broken&&mode==='device')throw Error('full')}},
    request:async(method,q)=>{
      if(method==='GET')return q?.revision===rev?{unchanged:true,revision:rev}:{data:initial,revision:rev};
      post++;
      if(broken&&mode==='network')throw Error('unreachable');
      if(mode==='overlap'&&post===1)await new Promise(resolve=>{gate=resolve});
      return {revision:++rev,data:broken&&mode==='mismatch'?initial:q.data};
    }});
  t.after(()=>client.dispose());
  await client.initialize();broken=true;
  const change=n=>client.update(w=>({...w,settings:{...w.settings,n}}),begin);
  await change(1);
  if(mode==='overlap'){
   const saving=client.sync();
   await new Promise(resolve=>setImmediate(resolve));
   await change(2);gate();await saving;
   assert.ok(!phases.includes('synced'));
   await client.sync();
  }else if(mode!=='device')await client.sync();
  if(['device','network','mismatch'].includes(mode)){
    assert.equal(phases.at(-1),mode==='device'?'failed':'offline');
    assert.ok(!phases.includes('synced'));
    broken=false;await retry();
  }
  assert.equal(phases.filter(s=>s==='synced').length,1);
  assert.equal(post,['network','mismatch','overlap'].includes(mode)?2:1);
 });
}
