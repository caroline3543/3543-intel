import test from 'node:test'
import assert from 'node:assert/strict'
import {allocate,problem,totals,powerText,roleOf} from './allocation21.js'
const p=Array.from({length:18},(_,i)=>({id:String(i),name:'P'+i,power:i===17?null:3456+i,languages:i===1?['English','Korean']:i===2?[]:['English']}))
const c={count:4,sizes:{Pink:4},weights:{Blue:50,Green:150},mode:'Custom strength',language:true,preferred:true,gather:true}
const r=[['0','1','must'],['1','2','must'],['0','3','apart'],['3','4','prefer']]
for(let count=3;count<=6;count++)test('Allocation '+count,()=>{
 const cfg={...c,count,loot:true},a=allocate(p,cfg,r,{0:'Blue'})
 assert.equal(a.issue,'');assert.equal(a.map[2],'Blue');assert.notEqual(a.map[3],'Blue')
 assert.deepEqual(a,allocate(p,cfg,r,{0:'Blue'}));assert.equal(roleOf(cfg,count-1),'Looting team')
 if(count>=4)assert.equal(Object.values(a.map).filter(x=>x==='Pink').length,4)
 assert.ok(problem(p,cfg,{...a.map,3:'Blue'},r,true))
})
test('Contradictions, pins and search limit',()=>{
 assert.match(allocate(p,c,[...r,['0','2','apart']]).issue,/separate/)
 assert.match(allocate(p,c,r,{0:'Blue',2:'Pink'}).issue,/together/)
 assert.match(allocate(p,c,r,{},0).issue,/limit/)
})
test('Sizes and coverage',()=>{
 for(const sizes of [{Blue:0},{Blue:18},{Blue:1,Green:1,Yellow:1,Pink:1}])assert.ok(allocate(p,{...c,sizes},[]).issue)
 const a=allocate(p,{...c,sizes:{Blue:4,Yellow:5,Green:5,Pink:4}},[])
 assert.equal(a.issue,'');const t=totals(p,c,a.map);assert.equal(t.reduce((n,x)=>n+x.known,0),17)
 assert.ok(Math.abs(t[2].target-3*t[0].target)<=2);assert.equal(powerText(3456),'3,456')
})
test('Manual and swap checks keep requirements active with preferences off',()=>{
 const cfg={...c,mode:'Manual allocation',preferred:false,language:false}
 const {map}=allocate(p,cfg,r,{0:'Blue',3:'Yellow'})
 assert.equal(map[0],'Blue')
 assert.match(problem(p,cfg,{...map,0:map[3],3:map[0]},r,true),/together|separate/)
 assert.match(problem(p,cfg,{...map,3:'Blue'},r,true),/separate/)
})
test('Group pins and missing power',()=>{
 const a=allocate(p,c,r,{2:'Blue',3:'Yellow'})
 assert.equal(a.map[0],'Blue')
 assert.ok(allocate(p,c,[],{0:'Pink',1:'Pink',2:'Pink',3:'Pink',4:'Pink'}).issue)
 assert.ok(totals(p.map(x=>({...x,power:null})),c,a.map).every(x=>x.value===null&&x.target===null))
})
test('Optional language and preferred pair costs influence equal-power choices',()=>{
 const cfg={...c,count:3,mode:'Equal strength',sizes:{Blue:2,Yellow:2,Green:2}}
 const people=p.slice(0,6).map((x,i)=>({...x,power:100,languages:[['English'],['Spanish'],['Korean'],['Korean','English'],['English'],['Spanish']][i]}))
 const pins={0:'Blue',1:'Yellow',2:'Green'}
 assert.equal(allocate(people,cfg,[['1','3','prefer']],pins).map[3],'Yellow')
 assert.equal(allocate(people,cfg,[],pins).map[5],'Yellow')
})
