import test from 'node:test';
import assert from 'node:assert/strict';
import {buildingSlots,exchangeBuildings} from './buildingSlots.js';
const names=['Blue','Yellow','Green','Pink','Purple','Teal'];
for(let count=2;count<=6;count++)test('Swap building sets with '+count+' teams',()=>{
 const colours=names.slice(0,count);
 const {buildings}=buildingSlots(colours);
 const plan={teams:{a:'Yellow',b:'Blue'},assignments:{a:buildings.Yellow[1],b:buildings.Blue[0]},teamLocks:{b:true}};
 const next={...plan,...exchangeBuildings(plan,colours,'Yellow','Blue')};
 assert.deepEqual(next.assignments,{a:buildings.Blue[1],b:buildings.Yellow[0]});
 assert.equal(next.teams,plan.teams);
 assert.equal(next.teamLocks,plan.teamLocks);
 assert.deepEqual(buildingSlots(colours,next.buildingOrder).buildings.Yellow,buildings.Blue);
 assert.deepEqual(exchangeBuildings(next,colours,'Blue','Yellow').assignments,plan.assignments);
 assert.equal(exchangeBuildings(next,colours,'Blue','Blue'),null);
 assert.equal(exchangeBuildings({},colours,'Blue','Yellow').buildingOrder[0],'Yellow');
});