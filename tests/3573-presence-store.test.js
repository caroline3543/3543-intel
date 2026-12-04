import test from 'node:test';
import assert from 'node:assert/strict';
import {exchangePresence,PRESENCE_SCRIPT} from '../roster-site/server/presenceStore.js';
const now=Date.parse('2026-12-04T12:00:00Z');
const record={actor:'a',kind:'foundry',name:'Organiser',mode:'viewing',expiresAt:now+120000};
test('all planners share a bounded daily presence allowance keyed to UTC day and the weighted budget',async()=>{
 const calls=[];
 const evaluate=async(...args)=>{calls.push(args);return [];};
 await exchangePresence(evaluate,record,now);
 await exchangePresence(evaluate,{...record,kind:'tal'},now);
 assert.equal(calls[0][1][1],calls[1][1][1]);
 assert.equal(calls[0][1][1],'3573:presence:daily:2026-12-04');
 assert.notEqual(calls[0][1][0],calls[1][1][0]);
 assert.equal(calls[0][2][4],'3000');
 assert.equal(calls[0][0],PRESENCE_SCRIPT);
 await exchangePresence(evaluate,record,now+86400000);
 assert.notEqual(calls[0][1][1],calls[2][1][1]);
 assert.equal(calls[2][1][1],'3573:presence:daily:2026-12-05');
});
test('provider rejection does not fabricate live activity',async()=>{
 await assert.rejects(exchangePresence(async()=>{throw Error('quota');},record,now),/quota/);
 await assert.rejects(exchangePresence(async()=>null,record,now),/unavailable/);
});

import {execFileSync,spawn} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {promisify} from 'node:util';
import {execFile} from 'node:child_process';
const run=promisify(execFile);

async function withRealRedis(t,fn){
 try{execFileSync('redis-server',['--version']);execFileSync('redis-cli',['--version']);}
 catch{if(process.env.CI)throw Error('Redis required in CI');t.skip('Redis unavailable locally');return;}
 const dir=mkdtempSync(join(tmpdir(),'3573-presence-'));
 const socket=join(dir,'redis.sock');
 const server=spawn('redis-server',['--port','0','--unixsocket',socket,'--save','','--appendonly','no'],{stdio:'ignore'});
 const cli=async(...args)=>(await run('redis-cli',['-s',socket,'--raw',...args])).stdout.trim();
 try{
  let ready=false;
  for(let i=0;i<100;i++){try{if(await cli('PING')==='PONG'){ready=true;break;}}catch{}await new Promise(r=>setTimeout(r,30));}
  assert.ok(ready);
  await fn(cli);
 }finally{try{await cli('SHUTDOWN','NOSAVE');}catch{}server.kill();rmSync(dir,{recursive:true,force:true});}
}

test('real Redis serializes concurrent presence and charges the weighted cost even on a rejected reservation',async t=>{
 await withRealRedis(t,async cli=>{
  const keys=['presence:test','presence:budget'];
  // Base cost is 10 (worst case: EVAL + GET + HGETALL + INCRBY + EXPIRE(budget, first-of-day) + HEXISTS + HLEN + HSET + EXPIRE(key) + HVALS),
  // plus one per currently-present entry (pruning/HVALS scale with hash size). Limit 25 allows two concurrent joins (cost 10 + 11 = 21) but not a third (cost 12 => 33).
  const send=async actor=>cli('EVAL',PRESENCE_SCRIPT,'2',...keys,String(now),actor,JSON.stringify({...record,actor}),'120','25');
  await Promise.all([send('a'),send('b')]);
  assert.equal(await cli('HLEN',keys[0]),'2');
  assert.equal(await cli('GET',keys[1]),'21');
  assert.match(await send('c'),/allowance reached/);
  assert.equal(await cli('HEXISTS',keys[0],'c'),'0');
  // The rejected call must still have been charged its full reserved cost (21 + 12 = 33) -- otherwise a
  // retrying client could burn real Redis commands (EVAL+GET+HGETALL) on every attempt for free.
  const afterFirstRejection=await cli('GET',keys[1]);
  assert.equal(afterFirstRejection,'33');
  assert.ok(Number(afterFirstRejection)>25,'budget must be left over the limit so further retries short-circuit cheaply');
  // Further retries now fail the cheap first-line check (count>=limit) before ever reaching HGETALL/INCRBY,
  // so the tracked budget must stop moving -- bounding real command consumption under a retry storm.
  assert.match(await send('d'),/allowance reached/);
  assert.equal(await cli('GET',keys[1]),afterFirstRejection);
  assert.match(await send('d'),/allowance reached/);
  assert.equal(await cli('GET',keys[1]),afterFirstRejection);
 });
});

test('real Redis prunes expired and malformed presence entries and enforces the 100-entry cap',async t=>{
 await withRealRedis(t,async cli=>{
  const keys=['presence:cap','presence:capbudget'];
  const send=async(actor,recordOverrides={},nowOverride=now)=>cli('EVAL',PRESENCE_SCRIPT,'2',...keys,String(nowOverride),actor,JSON.stringify({...record,actor,...recordOverrides}),'120','100000');
  // A stale (already-expired) entry is pruned on the next call rather than lingering.
  await send('stale',{expiresAt:now-1000});
  assert.equal(await cli('HLEN',keys[0]),'1');
  await send('fresh');
  assert.equal(await cli('HEXISTS',keys[0],'stale'),'0');
  assert.equal(await cli('HEXISTS',keys[0],'fresh'),'1');
  // A malformed (non-JSON) hash value never crashes the script -- it is treated as stale and dropped.
  await cli('HSET',keys[0],'corrupt','not-json');
  await send('another');
  assert.equal(await cli('HEXISTS',keys[0],'corrupt'),'0');
  // Capacity: once 100 distinct actors are present, a new actor is rejected, but an existing
  // actor refreshing their own entry is still allowed through.
  await cli('DEL',keys[0]);
  for(let i=0;i<100;i++)await send('actor'+i);
  assert.equal(await cli('HLEN',keys[0]),'100');
  assert.match(await send('actor100'),/capacity reached/);
  assert.equal(await cli('HLEN',keys[0]),'100');
  await send('actor0',{mode:'editing'});
  assert.equal(await cli('HLEN',keys[0]),'100');
 });
});
