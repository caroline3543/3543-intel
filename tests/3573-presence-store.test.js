import test from 'node:test';
import assert from 'node:assert/strict';
import {exchangePresence,PRESENCE_SCRIPT} from '../roster-site/server/presenceStore.js';
const now=Date.parse('2026-12-04T12:00:00Z');
const record={actor:'a',kind:'foundry',name:'Organiser',mode:'viewing',expiresAt:now+120000};
test('all planners share a bounded daily presence allowance',async()=>{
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
});
test('provider rejection does not fabricate live activity',async()=>{
 await assert.rejects(exchangePresence(async()=>{throw Error('quota');},record,now),/quota/);
 await assert.rejects(exchangePresence(async()=>null,record,now),/unavailable/);
});

import {execFileSync,spawn} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'node:net';
import {once} from 'node:events';
import {promisify} from 'node:util';
import {execFile} from 'node:child_process';
const run=promisify(execFile);
test('real Redis serializes concurrent presence and rejects exhausted daily allowance',async t=>{
 try{execFileSync('redis-server',['--version']);execFileSync('redis-cli',['--version']);}catch{if(process.env.CI)throw Error('Redis required in CI');t.skip('Redis unavailable locally');return;}
 const dir=mkdtempSync(join(tmpdir(),'3573-presence-'));
 const listener=createServer();
 listener.listen(0,'127.0.0.1');
 await once(listener,'listening');
 const port=String(listener.address().port);
 await new Promise((resolve,reject)=>listener.close(error=>error?reject(error):resolve()));
 const server=spawn('redis-server',['--bind','127.0.0.1','--port',port,'--save','','--appendonly','no'],
  {cwd:dir,stdio:'ignore'});
 const cli=async(...args)=>(await run('redis-cli',['-h','127.0.0.1','-p',port,'--raw',...args])).stdout.trim();
 try{
  let ready=false;
  for(let i=0;i<100;i++){try{if(await cli('PING')==='PONG'){ready=true;break;}}catch{}await new Promise(r=>setTimeout(r,30));}
  assert.ok(ready);
  const keys=['presence:test','presence:budget'];
  const send=async actor=>cli('EVAL',PRESENCE_SCRIPT,'2',...keys,String(now),actor,JSON.stringify({...record,actor}),'120','21');
  await Promise.all([send('a'),send('b')]);
  assert.equal(await cli('HLEN',keys[0]),'2');
  assert.equal(await cli('GET',keys[1]),'21');
  assert.match(await send('c'),/allowance reached/);
  assert.equal(await cli('HEXISTS',keys[0],'c'),'0');
 }finally{try{await cli('SHUTDOWN','NOSAVE');}catch{}server.kill();rmSync(dir,{recursive:true,force:true});}
});
