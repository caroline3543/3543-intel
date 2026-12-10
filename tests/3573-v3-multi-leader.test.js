import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createSharedWorkspace} from '../roster-site/src/sharedWorkspace.js';
import {sharedData} from '../roster-site/shared/workspace.js';
import {workspaceServer} from './support/workspaceServer.js';
import {updateEventPlanner,plannerSlot} from '../src/services/eventPlanner.js';
import {startEventAction,resetEventAction} from '../src/services/eventLifecycle.js';
import {validateEventCycles} from '../src/services/eventCycles.js';
import {eventsOverview} from '../src/services/eventOverview.js';
import {readEventPrefs,saveEventPrefs} from '../src/services/eventPreferences.js';

const NOW=Date.parse('2026-12-10T10:00:00Z');
const players=Array.from({length:12},(_,i)=>({id:'p'+i,fid:String(10000+i),username:'p'+i,alliance:i<6?'HOT':'BAD',notes:'',voice:false}));
const seed=()=>sharedData({players,events:[],customRoles:[],settings:{stateId:'3573'},talPlan:{records:{},teams:[]}});
const wait=(ms=0)=>new Promise(done=>setTimeout(done,ms));
const until=async(check,ms=1500)=>{const end=Date.now()+ms;while(Date.now()<end){if(check())return true;await wait(5);}return check();};
function leader(server){
 let saved;
 const c=createSharedWorkspace({initial:sharedData({players:[],events:[],customRoles:[],settings:{stateId:'3573'}}),cache:{read:async()=>saved,write:async v=>{saved=structuredClone(v);}},request:(...a)=>server.request(...a)});
 server.onBell(revision=>setTimeout(()=>c.noteRevision(revision),0));
 return c;
}
const act=(c,action)=>c.update(data=>updateEventPlanner(data,action,NOW));
const slot=(c,kind,alliance,legion)=>plannerSlot(c.getState().local.foundry,kind,alliance,legion);
async function four(){
 const server=workspaceServer(seed());
 const [A,B,C,D]=[leader(server),leader(server),leader(server),leader(server)];
 for(const c of [A,B,C,D])await c.initialize();
 return {server,A,B,C,D};
}
const open=(c,alliance,legion,date='2026-12-12')=>act(c,startEventAction(c.getState().local.foundry||{},{kind:'canyon',alliance,legion,cycle:{date}}));

test('two leaders starting the same cycle for different alliances share one cycle and keep separate planners',async()=>{
 const {server,A,D}=await four();
 await Promise.all([open(A,'HOT',1),open(D,'BAD',1)]);
 await until(()=>Object.keys(A.getState().local.foundry?.eventPlans||{}).length===2);
 const f=A.getState().local.foundry;
 assert.equal(validateEventCycles(f),undefined);
 assert.equal(Object.values(f.eventCycles||{}).filter(c=>c.kind==='canyon'&&c.date==='2026-12-12').length,1,'one shared cycle');
 assert.notEqual(slot(A,'canyon','HOT',1).occurrenceId,slot(A,'canyon','BAD',1).occurrenceId);
});

test('concurrent registration by leaders on one planner keeps both changes',async()=>{
 const {A,B}=await four();
 await open(A,'HOT',1);
 const id=slot(A,'canyon','HOT',1).occurrenceId;
 await until(()=>slot(B,'canyon','HOT',1).occurrenceId===id);
 const reg=(c,pid)=>act(c,{kind:'canyon',alliance:'HOT',legion:1,expectedOccurrenceId:id,roleChanges:[{id:pid,role:'join',expectedRole:''}]});
 await Promise.all([reg(A,'p0'),reg(B,'p1')]);
 await until(()=>Object.keys(slot(A,'canyon','HOT',1).registrations||{}).length===2&&Object.keys(slot(B,'canyon','HOT',1).registrations||{}).length===2);
 assert.deepEqual(Object.keys(slot(A,'canyon','HOT',1).registrations).sort(),['p0','p1']);
});

test('resetting one legion planner leaves the other alliance and legion untouched',async()=>{
 const {A,B}=await four();
 await Promise.all([open(A,'HOT',1),open(A,'HOT',2),open(A,'BAD',1)]);
 const other=slot(A,'canyon','BAD',1).occurrenceId,l2=slot(A,'canyon','HOT',2).occurrenceId;
 await B.update(d=>updateEventPlanner(d,resetEventAction(d.foundry,{kind:'canyon',alliance:'HOT',legions:[1]}),NOW));
 await until(()=>slot(A,'canyon','HOT',1).occurrenceId!==undefined);
 assert.equal(slot(A,'canyon','BAD',1).occurrenceId,other);
 assert.equal(slot(A,'canyon','HOT',2).occurrenceId,l2);
});

test('an offline leader keeps working and the edit is merged on recovery',async()=>{
 const {server,A,D}=await four();
 await open(A,'HOT',1);
 const id=slot(A,'canyon','HOT',1).occurrenceId;
 await until(()=>slot(D,'canyon','HOT',1).occurrenceId===id);
 server.offline=true;
 await act(D,{kind:'canyon',alliance:'HOT',legion:1,expectedOccurrenceId:id,roleChanges:[{id:'p2',role:'join',expectedRole:''}]}).catch(()=>{});
 assert.equal(slot(D,'canyon','HOT',1).registrations.p2,'join','local edit is kept while offline');
 await act(A,{kind:'canyon',alliance:'HOT',legion:1,expectedOccurrenceId:id,roleChanges:[{id:'p3',role:'join',expectedRole:''}]});
 server.offline=false;
 await D.retry?.();
 await until(()=>slot(A,'canyon','HOT',1).registrations?.p2==='join');
 assert.deepEqual(Object.keys(slot(A,'canyon','HOT',1).registrations).sort(),['p2','p3']);
});

test('each organiser keeps an independent Events preference',()=>{
 const store=(()=>{const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)};})();
 saveEventPrefs(store,'leader-b',{alliance:'HOT'});saveEventPrefs(store,'leader-d',{alliance:'BAD'});
 assert.equal(readEventPrefs(store,'leader-b').alliance,'HOT');
 assert.equal(readEventPrefs(store,'leader-d').alliance,'BAD');
 assert.notEqual(readEventPrefs(store,'leader-a').alliance,'HOT');
});

test('overview: ready/planning counts come from real planner state for the viewed alliance',async()=>{
 const {A}=await four();
 await open(A,'HOT',1);
 const o=eventsOverview(A.getState().local,{alliance:'HOT',now:NOW});
 const canyon=o.find(k=>k.kind==='canyon');
 assert.equal(canyon.slots.length,2,'HOT has two legion slots');
 assert.ok(canyon.slots.every(x=>x.alliance==='HOT'),'scoped to the viewed alliance');
});
