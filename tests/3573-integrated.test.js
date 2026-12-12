import test from 'node:test'
import assert from 'node:assert/strict'
import {change,links,solve,conflicts} from '../src/services/relationships.js'
import {applyTeamOp,teamDefs,balancePreview,TEAM_PALETTE,contrastRatio} from '../src/services/teamPlanning.js'
import {startEventAction} from '../src/services/eventLifecycle.js'
import {updateEventPlanner,plannerSlot} from '../src/services/eventPlanner.js'
import {sharedPower} from '../src/services/eventPower.js'
import {mergeWorkspace,sharedData} from '../roster-site/shared/workspace.js'
import {validateEventPlannerData} from '../roster-site/server/eventPlannerValidation.js'
const players='abcdef'.split('').map((id,i)=>({id,power:i+1,hasPower:true}))
const slot={teamCount:3,teams:{a:'Blue',b:'Blue',c:'Blue',d:'Yellow',e:'Green',f:'Green'},registrations:Object.fromEntries(players.map(p=>[p.id,'join']))}
const prefs=change(change(change({},'a',['b'],'together'),'b',['c'],'together'),'d',['b'],'apart')
const run=(op,s=slot)=>applyTeamOp(s,{id:'action-00001',...op},{prefs})
test('legacy reciprocal preferences and inverse edits',()=>{
 let p={pairs:[['a','b'],['b','a']]}
 assert.equal(links(p).length,1)
 p=change(p,'b',['a'],'apart')
 assert.deepEqual(links(p),[['a','b','apart']])
 assert.deepEqual(links(change(p,'a',['b'],null)),[])
 assert.equal(change(prefs,'a',['c'],'apart'),null)
})
test('component moves and undo',()=>{
 const moved=run({type:'move',playerId:'a',to:'Green'})
 assert.equal(moved.status,'applied')
 assert.equal(moved.slot.teams.c,'Green')
 const undo=run({type:'undo',id:'action-00002',target:'action-00001'},moved.slot)
 assert.deepEqual(undo.slot.teams,slot.teams)
})
test('apart, cap, locks, absent and swap',()=>{
 for(const [to,extra] of [['Yellow',{}],['Green',{teamLocks:{b:true}}],['Green',{teamCaps:{Green:4}}]]){
 const s={...slot,...extra}
 assert.equal(run({type:'bulk-move',playerIds:['a'],to},s).slot,s)
 }
 assert.equal(run({type:'swap',a:'b',b:'d'}).slot.teams.a,'Yellow')
 assert.equal(conflicts({...slot,teams:{a:'Yellow',c:'Blue'},registrations:{a:'join',b:'sub',c:'join'}},prefs).length,0)
})
test('bounded search, impossible caps and contradictory locks',()=>{
 const base={players,prefs,ids:['Blue','Yellow','Green'],shares:{Blue:.34,Yellow:.33,Green:.33}}
 assert.match(solve({...base,budget:0}).error,/limit/)
 assert.ok(solve({...base,caps:{Blue:2,Yellow:2,Green:2}}).error)
 assert.ok(solve({...base,fixed:{a:'Blue',b:'Yellow'}}).error)
 const preview=balancePreview(slot,players,{prefs,count:3})
 assert.ok(preview.result)
 assert.equal(conflicts(preview.result?{...slot,...preview.result}:slot,prefs).length,0)
})
test('bulk appearance leaves assignments alone and snapshots identity',()=>{
 const items=teamDefs(slot);items[0].name='Gatherers'
 const updated=run({type:'setup',items}).slot
 items[0].name='Changed'
 assert.equal(teamDefs(updated)[0].name,'Gatherers')
 assert.deepEqual(updated.teams,slot.teams)
 assert.equal(teamDefs(slot)[0].name,'Blue')
 assert.ok(TEAM_PALETTE.every(c=>contrastRatio(c,'#19232E')>=3))
})
test('both undated drafts share integer power and repeated entry preserves them',()=>{
 let w={players,foundry:{}}
 const ctx={kind:'foundry',alliance:'HOT',legion:1}
 function enter(){w=updateEventPlanner(w,{...ctx,lifecycle:{type:'register',slots:[1,2].map(legion=>startEventAction(w.foundry,{...ctx,legion}).lifecycle)}})}
 enter();const before=w;enter();assert.equal(w,before)
 assert.equal(Object.keys(w.foundry.eventPlans).length,2)
 assert.ok(!plannerSlot(w.foundry,'foundry','HOT',1).date)
 w=updateEventPlanner(w,{...ctx,powers:[{id:'a',value:13467}]})
 assert.equal(sharedPower(w.foundry,'foundry','HOT',2).values.a,13467)
 validateEventPlannerData(w)
})
test('concurrent organisers merge separate changes and flag opposing edits',()=>{
 const base=sharedData({players,talTeamPreferences:{pairs:[],rules:{}}})
 const edit=(id,t)=>({...base,talTeamPreferences:change(base.talTeamPreferences,'a',[id],t)})
 assert.equal(mergeWorkspace(base,edit('b','apart'),edit('b','together')).conflicts.length,1)
 assert.equal(links(mergeWorkspace(base,edit('b','apart'),edit('c','together')).data.talTeamPreferences).length,2)
})
test('concurrent soft and mandatory edits or contradictory chains require review',()=>{
 const base=sharedData({players,talTeamPreferences:{pairs:[],rules:{}}})
 const edit=t=>({...base,talTeamPreferences:change(base.talTeamPreferences,'a',['b'],t)})
 assert.ok(mergeWorkspace(base,edit('preferred'),edit('apart')).conflicts.length)
 const left={...base,talTeamPreferences:change(edit('together').talTeamPreferences,'b',['c'],'together')}
 const right={...base,talTeamPreferences:change({},'a',['c'],'apart')}
 assert.ok(mergeWorkspace(base,left,right).conflicts.length)
})
test('two organisers can add separate setups without copying player data',()=>{
 const base=sharedData({players,talTeamPreferences:{libraries:{}}})
 const edit=id=>({...base,talTeamPreferences:{libraries:{'foundry:HOT':{setups:{[id]:{name:id,items:teamDefs(slot).map(d=>({...d,role:'standard'}))}}}}}})
 const result=mergeWorkspace(base,edit('One'),edit('Two'))
 assert.equal(result.conflicts.length,0)
 assert.equal(Object.keys(result.data.talTeamPreferences.libraries['foundry:HOT'].setups).length,2)
})
