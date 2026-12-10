import test from 'node:test';
import assert from 'node:assert/strict';
import {preparePriorityRefresh} from '../roster-site/server/priorityRosterRefresh.js';
import {updateEventPlanner,plannerSlot} from '../src/services/eventPlanner.js';
import {PRIORITY_ALLIANCES} from '../src/services/state3573Alliances.js';
test('fresh player can be registered in isolated Foundry and Canyon plans without changing saved workspace',()=>{
 const now=Date.now(),tag=PRIORITY_ALLIANCES[0],at=new Date(now).toISOString();
 const saved={players:[{id:'manual',username:'Manual',notes:'keep'}],foundry:{},settings:{}};
 const before=structuredClone(saved);
 const snapshots=new Map([[tag,{data:{ok:true,fresh:true,kid:3573,tag,cached_at:at,alliance:{kid:3573,abbr:tag,count:1},members:[{chief_id:'12345678',kid:3573,nick_name:'Fresh Player',power:123456789}]}}]]);
 const result=preparePriorityRefresh(saved,snapshots,now);
 assert.deepEqual(result.succeeded,[tag]);
 const fresh=result.workspace.players.find(p=>p.fid==='12345678');
 assert.ok(fresh);
 assert.equal(fresh.username,'Fresh Player');
 assert.equal(fresh.allianceTag,tag);
 let draft=structuredClone(result.workspace);
 for(const kind of ['foundry','canyon']){
  const plan=plannerSlot(draft.foundry,kind,tag,1);
  draft=updateEventPlanner(draft,{kind,alliance:tag,legion:1,expectedOccurrenceId:plan.occurrenceId,plan:{...plan,registrations:{...plan.registrations,[fresh.id]:'combatant'}}},now);
  assert.equal(plannerSlot(draft.foundry,kind,tag,1).registrations[fresh.id],'combatant');
 }
 assert.deepEqual(saved,before);
 assert.deepEqual(result.workspace.foundry,{});
 assert.equal(draft.players.find(p=>p.id==='manual').notes,'keep');
});
