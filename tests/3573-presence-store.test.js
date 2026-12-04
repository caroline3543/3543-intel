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
 assert.equal(calls[0][2][4],'1000');
 assert.equal(calls[0][0],PRESENCE_SCRIPT);
 await exchangePresence(evaluate,record,now+86400000);
 assert.notEqual(calls[0][1][1],calls[2][1][1]);
});
test('provider rejection does not fabricate live activity',async()=>{
 await assert.rejects(exchangePresence(async()=>{throw Error('quota');},record,now),/quota/);
 await assert.rejects(exchangePresence(async()=>null,record,now),/unavailable/);
});
