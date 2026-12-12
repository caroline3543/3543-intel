import test from 'node:test'
import assert from 'node:assert/strict'
import {plannerKey,updateEventPlanner} from '../../../src/services/eventPlanner.js'
import {sharedPower} from '../../../src/services/eventPower.js'
import {createSharedWorkspace,mergeEventWorkspace} from '../sharedWorkspace.js'
import {foundryShareMessages} from './foundryShare.js'
import {openingSlots} from './buildingSlots.js'
import {validateEventPlannerData} from '../../server/eventPlannerValidation.js'
const key=plannerKey('foundry','HOT',1)
const plan={occurrenceId:key,teamCount:4,registeredUnder:{a:'HOT',b:'HOT',s:'HOT'},registrations:{a:'join',b:'join',s:'sub'},teams:{a:'Blue',b:'Yellow'},assignments:{},powerByPlayer:{a:3456}}
const w={settings:{stateId:'3573'},players:['a','b','s'].map(id=>({id,username:id})),customRoles:[],events:[],foundry:{builderPreferences:{rules:[['a','b','apart'],['a','s','must']]},eventPlans:{[key]:plan}}}
const action={kind:'foundry',alliance:'HOT',legion:1,expectedOccurrenceId:key}
test('Save and reject invalid plans, preserve substitutes',()=>{
 const result=updateEventPlanner(w,{...action,plan:{...plan,teamRevision:1},builderPreferences:w.foundry.builderPreferences})
 assert.equal(result.foundry.eventPlans[key].teamRevision,1)
 validateEventPlannerData(result)
 assert.equal(updateEventPlanner(w,{...action,plan:{...plan,teams:{a:'Blue',b:'Blue'}}}),w)
})
test('Event power has no cross-event carry',()=>{
 assert.equal(sharedPower(w.foundry,'foundry','HOT',1).values.a,3456)
 const next={eventPlans:{[key]:{...plan,occurrenceId:key+':new',powerByPlayer:{}}}}
 assert.equal(sharedPower(next,'foundry','HOT',1).values.a,undefined)
})
test('Independent changes merge and competing edits require review',()=>{
 const a=structuredClone(w),b=structuredClone(w)
 a.foundry.eventPlans[key].teams.a='Green';b.foundry.eventPlans[key].teams.b='Pink'
 const merged=mergeEventWorkspace(w,a,b)
 assert.deepEqual(merged.data.foundry.eventPlans[key].teams,{a:'Green',b:'Pink'})
 b.foundry.eventPlans[key].teams.b='Green'
 assert.ok(mergeEventWorkspace(w,a,b).conflicts.length)
})
test('Offline and failed device storage stay distinct',async()=>{
 for(const fail of [true,false]){
  const instance=createSharedWorkspace({initial:w,cache:{read:async()=>({local:w,base:w,revision:3,joined:true}),write:async()=>{if(fail)throw Error('full')}},request:async()=>{throw Error('offline')}})
  await instance.initialize()
  await instance.update({...w,settings:{...w.settings,changed:true}})
  assert.equal(instance.getState().issueKind,fail?'unsaved':'offline')
  instance.dispose()
 }
})
test('Building swaps and specialist instructions keep relationships private',()=>{
 const slots=openingSlots(['Blue','Yellow','Green','Pink'],['Yellow','Blue','Green','Pink'],{gather:true,loot:true})
 assert.deepEqual(slots.buildings.Green,['Gathering']);assert.deepEqual(slots.buildings.Pink,['Looting'])
 const text=JSON.stringify(foundryShareMessages({...slots,...plan,active:w.players,rules:w.foundry.builderPreferences.rules}))
 assert.ok(text.includes('YELLOW · Top left'));assert.ok(!text.includes('apart'))
})
