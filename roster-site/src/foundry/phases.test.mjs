import test from 'node:test'
import assert from 'node:assert/strict'
import {owner,sites,points,assess,strategyCopy} from './phases.js'
test('opening windows, inheritance and explicit omissions',()=>{
 const p={orders:{'0-boiler':'Blue','15-boiler':'leave','30-boiler':'defer'}}
 assert.deepEqual([0,15,30].map(t=>sites.filter(s=>owner(p,s,t)!=='closed').length),[8,11,11])
 assert.equal(owner(p,sites[0],0),'Blue')
 assert.equal(owner(p,sites[0],15),'leave')
 assert.equal(owner(p,sites[0],30),'defer')
 assert.equal(points(sites[5],90,true),90000)
 assert.equal(points(sites[0],-5),0)
})
test('reuse excludes player state, handover supersedes inheritance',()=>{
 const p={gather:true,handover:'Yellow',orders:{'0-boiler':'Blue','0-iv':'Blue'},teams:{private:'Blue'},powerByPlayer:{private:1}}
 const copy=strategyCopy(p)
 p.orders['0-boiler']='leave'
 assert.equal(owner(copy,sites[0],15),'Blue')
 assert.equal(owner(copy,sites[0],30),'Yellow')
 assert.deepEqual(assess(copy,['Blue','Yellow']).spread,['Blue'])
 assert.ok(!JSON.stringify(copy).includes('private'))
})
