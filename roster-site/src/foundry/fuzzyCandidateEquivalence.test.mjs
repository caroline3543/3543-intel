import test from 'node:test';
import assert from 'node:assert/strict';
import {createBulkCandidateSearch,normaliseBulkName} from '../components/bulkImportModel.js';

function distance(a,b){
 let row=Array.from({length:b.length+1},(_,i)=>i);
 for(let i=1;i<=a.length;i++){
  const next=[i];
  for(let j=1;j<=b.length;j++)next[j]=Math.min(next[j-1]+1,row[j]+1,row[j-1]+Number(a[i-1]!==b[j-1]));
  row=next;
 }
 return row[b.length];
}
test('candidate ranking agrees with independent full edit distance across Unicode and length boundaries',()=>{
 const names=['雪山勇士','雪山勇者','Élodie','Elodie','Игрок123','Игрок124','😀Alice','Alice','A'.repeat(29)+'x','A'.repeat(30)+'x','A'.repeat(31)+'x',...Array.from({length:100},(_,i)=>'Player'+i.toString(3))];
 const players=names.map((name,i)=>({name,id:'record'+i,alliance:i%2?'ARC':'HOT',searchFields:['Alias'+i]}));
 const search=createBulkCandidateSearch(players,'ARC');
 for(const raw of [...names,...names.map(n=>n.slice(0,-1)+'z'),'Playre12','Alias22']){
  const key=normaliseBulkName(raw),limit=key.length>=8?2:1;
  const expected=players.map(p=>{
   const fields=[p.name,p.id,...p.searchFields].map(normaliseBulkName);
   const score=p.name===raw?100:key.length>=3&&fields.includes(key)?90:key.length>=4&&fields.some(f=>f.length>=4&&(f.includes(key)||key.includes(f)||distance(f,key)<=limit))?60:0;
   return {...p,score};
  }).filter(p=>p.score).sort((a,b)=>b.score-a.score||Number(b.alliance==='ARC')-Number(a.alliance==='ARC')||a.name.localeCompare(b.name));
  assert.deepEqual(search(raw,true),expected,raw);
  assert.deepEqual(search(raw),expected.slice(0,8),raw);
 }
});
