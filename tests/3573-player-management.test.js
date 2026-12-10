import test from 'node:test';
import assert from 'node:assert/strict';
import {searchPlayers} from '../src/services/authorisedPlayerSearch.js';
import {matchesRosterFilters} from '../src/services/rosterViewService.js';
import {readRosterViews,writeRosterViews} from '../src/services/rosterViews.js';
import {plannerKey,updateEventPlanner} from '../src/services/eventPlanner.js';
import {prepareQuickRegistration,registrationDestinations} from '../roster-site/src/components/globalPlayerSearch.js';

const player={id:'stable-1',fid:'123456789',username:'새봄',alias:'North Star',pastUsernames:['Old Name'],allianceTag:'ARC',
  troops:{infantry:'Helios FC6',lancer:'T10'},joinerHeroes:[{hero:'Norah',skillLevel:5}]};

test('global player search keeps stable IDs, exact numeric matches and existing alias history',()=>{
  const other={id:'stable-2',fid:'123456788',username:'123456789',alias:'North Star'};
  assert.deepEqual(searchPlayers([other,player],' 123456789 '),[player]);
  assert.deepEqual(searchPlayers([player],'12345678'),[]);
  assert.deepEqual(searchPlayers([other,player],'old name'),[player]);
  assert.deepEqual(searchPlayers([player],'north'),[player]);
  assert.equal(searchPlayers([player],'새봄')[0].id,'stable-1');
});

test('selected troop and Norah rules intersect and unknown Castle availability stays separate',()=>{
  assert.equal(matchesRosterFilters(player,'',{infantry:'Helios',lancer:'T10',norah:true,castleAvailability:'unknown'}),true);
  assert.equal(matchesRosterFilters(player,'',{infantry:'Helios',lancer:'T11'}),false);
  assert.equal(matchesRosterFilters(player,'',{infantry:'FC8',lancer:'T10'}),true);
  assert.equal(matchesRosterFilters(player,'',{castleAvailability:'unavailable'}),false);
  assert.equal(matchesRosterFilters(player,'',{castleAvailability:'available'},{[player.id]:{status:'available'}}),true);
  assert.equal(matchesRosterFilters({...player,joinerHeroes:[{hero:'Norah',skillLevel:4}]},'',{norah:true}),false);
});

test('views only retain filter definitions and read current roster and event state',()=>{
  const values=new Map();
  globalThis.localStorage={getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value)};
  try{
    const view={id:'view-id',name:'ARC Unknown',filters:{alliance:'ARC',castleAvailability:'unknown'},sort:'name',trackingView:'review'};
    assert.equal(writeRosterViews('leader-a',[view],view),true);
    assert.deepEqual(readRosterViews('leader-b').views,[]);
    const {views:[saved],last}=readRosterViews('leader-a');
    assert.equal(saved.trackingView,'review');
    assert.equal(last.filters.alliance,'ARC');
    assert.equal(Object.hasOwn(saved,'players'),false);
    assert.equal(matchesRosterFilters(player,'',saved.filters),true);
    assert.equal(matchesRosterFilters({...player,allianceTag:'HOT'},'',saved.filters),false);
    assert.equal(matchesRosterFilters(player,'',saved.filters,{[player.id]:{status:'unavailable'}}),false);
    values.set('malformed','{');
    assert.deepEqual(readRosterViews('malformed'),{views:[],last:null});
  }finally{delete globalThis.localStorage;}
});

test('quick registration validates the confirmed occurrence, eligibility and existing registration limits',()=>{
  const now=Date.parse('2026-12-05T00:00:00Z');
  const key=plannerKey('foundry','ARC',1);
  const slot={date:'2026-12-07',time:'12:00',occurrenceId:key+':current',registrations:{},registeredUnder:{},teams:{},assignments:{}};
  const workspace={players:[player],foundry:{eventPlans:{[key]:slot}}};
  const [destination]=registrationDestinations(workspace.foundry,player,now);
  assert.match(destination.label,/Foundry · ARC · Legion 1/);
  assert.equal(registrationDestinations(workspace.foundry,{...player,blacklisted:true},now).length,0);
  assert.equal(registrationDestinations(workspace.foundry,player,Date.parse('2026-12-08')).length,0);
  const valid=prepareQuickRegistration(workspace,player.id,destination,'join',now);
  assert.equal(valid.action.expectedOccurrenceId,slot.occurrenceId);
  const next=updateEventPlanner(workspace,valid.action,now);
  assert.equal(next.foundry.eventPlans[key].registrations[player.id],'join');
  assert.ok(prepareQuickRegistration(next,player.id,destination,'sub',now).error);
  assert.ok(prepareQuickRegistration(workspace,player.id,{...destination,occurrenceId:'stale'},'join',now).error);
  const otherKey=plannerKey('foundry','ARC',2);
  const moved={...workspace,foundry:{eventPlans:{[key]:slot,[otherKey]:{...slot,occurrenceId:otherKey,registrations:{[player.id]:'join'},registeredUnder:{[player.id]:'ARC'}}}}};
  assert.match(prepareQuickRegistration(moved,player.id,destination,'sub',now).error,/assigned elsewhere/);
});
