import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createSharedWorkspace} from '../roster-site/src/sharedWorkspace.js';
import {sharedData} from '../roster-site/shared/workspace.js';
import {applyPast} from '../roster-site/src/events/history.js';
const event={id:'evt',version:'v1',state:'3573',kind:'foundry',method:'full',date:'2025-01-01',time:'',alliance:'HOT',legion:1,rows:Array.from({length:40},(_,i)=>({id:String(i+1),name:'Player '+i,role:i<30?'join':'sub',status:i<30?'attended':'participated'}))};
const save=(c,e=event)=>c.stageHistory(prev=>applyPast(prev,e));
const next=()=>new Promise(r=>setImmediate(r));
function setup(t){
 const db={shared:sharedData({}),rev:1,calls:[],writes:0};
 db.open=async()=>{
  const c=createSharedWorkspace({initial:sharedData({}),cache:{read:async()=>structuredClone(db.cache),
   write:async value=>{if(db.full)throw Error('quota');await db.hold;db.writes++;db.cache=structuredClone(value)}},
   request:async(method,q)=>{
    db.calls.push(method);
    if(db.offline)throw Error('offline');
    if(method==='GET')return q?.revision===db.rev?{unchanged:true,revision:db.rev}:{revision:db.rev,data:structuredClone(db.shared)};
    await db.delay;
    if(db.timeout)throw new DOMException('Request timed out','TimeoutError');
    if(q.revision!==db.rev)return {conflict:true,data:db.shared,revision:db.rev};
    db.shared=structuredClone(q.data);db.rev++;
    return {revision:db.rev,data:q.data};
   }});
  t.after(()=>c.dispose());await c.initialize();c.inspect(s=>s.live=true);return c;
 };
 return db;
}
test('40 people · durable first, one commit, repeated taps blocked, echoed revision ignored',async t=>{
 const db=setup(t),c=await db.open();db.writes=0;db.calls=[];
 let unlock,send;db.hold=new Promise(r=>unlock=r);db.delay=new Promise(r=>send=r);
 const job=save(c);await assert.rejects(save(c));await next();
 assert.equal(c.getState().local.foundry,undefined);assert.deepEqual(db.calls,[]);
 unlock();await job;await next();
 assert.equal(db.cache.local.foundry.pastEvents.evt.rows.length,40);
 assert.equal(db.cache.base.foundry,undefined);
 c.noteRevision(2);send();await next();
 assert.equal(c.getState().base.foundry.pastEvents.evt.version,'v1');
 await new Promise(r=>setTimeout(r,300));
 assert.deepEqual(db.calls,['POST']);assert.equal(db.writes,2);
});
test('device error leaves workspace unchanged, retry uses original draft',async t=>{
 const db=setup(t),c=await db.open();db.full=true;await assert.rejects(save(c),{code:'device-write'});
 assert.equal(c.getState().local.foundry,undefined);assert.equal(db.rev,1);
 db.full=false;await save(c);await next();assert.equal(db.rev,2);
});
test('offline save, leave, reopen offline and reconnect',async t=>{
 const db=setup(t),c=await db.open();db.offline=true;
 await save(c);await next();c.dispose();const second=await db.open();
 assert.equal(second.getState().local.foundry.pastEvents.evt.rows.length,40);
 assert.ok(second.getState().issue);db.offline=false;await second.wake();
 assert.equal(db.rev,2);assert.equal(db.shared.foundry.pastEvents.evt.version,'v1');
});
test('timeout retains unsynced version and recovers on retry',async t=>{
 const db=setup(t),c=await db.open();db.timeout=true;await save(c);await next();
 assert.ok(c.getState().issue);assert.equal(db.rev,1);db.timeout=false;await c.sync();
 assert.equal(db.rev,2);assert.equal(c.getState().issue,null);
});
test('two organisers editing the same event require conflict review',async t=>{
 const db=setup(t);db.shared=applyPast(db.shared,event);const a=await db.open(),b=await db.open();
 await save(a,{...event,version:'a',baseVersion:'v1'});await next();
 await save(b,{...event,version:'b',baseVersion:'v1'});await next();
 assert.ok(b.getState().conflicts.length);assert.equal(db.shared.foundry.pastEvents.evt.version,'a');
 assert.equal(b.getState().local.foundry.pastEvents.evt.version,'b');
});
test('different events merge without replacing another organiser’s record',async t=>{
 const db=setup(t),a=await db.open(),b=await db.open();
 await save(a);await next();await save(b,{...event,id:'second',date:'2025-01-02'});await next();await b.sync();
 assert.equal(Object.keys(db.shared.foundry.pastEvents).length,2);
});
