import test from 'node:test';
import assert from 'node:assert/strict';
import {plannerKey, updateEventPlanner} from '../src/services/eventPlanner.js';
import {indexLeadershipEvents, eventLeadershipState, groupLeadershipEvents, leadershipPower, leadershipTeams, leadershipWatchlist} from '../src/services/eventLeadership.js';

const startAt = '2026-11-01T10:00:00Z';
const now = Date.parse('2026-11-30T10:00:00Z');
const key = plannerKey('foundry','HOT',1);
const id = key + ':week';
const player = (idValue, role, result, power, fields={}) => ({
  id:idValue, username:'Player '+idValue, allianceTag:'ARC', cityPower:9999,
  plannerAttendance:{[id]:{kind:'foundry',alliance:'HOT',legion:1,role,result,startAt,...fields}},
  plannerPowerReadings:power == null ? {} : {[id]:{kind:'foundry',value:power,at:'2026-10-30T10:00:00Z'}},
});
const fixture = () => ({
  players:[player('a','join','attended',100),player('b','join','no-show',80),player('c','join','excused',20),
    player('d','sub',null,null,{calledUp:true}),player('e','sub','attended',40,{calledUp:true}),player('f','sub',null,null)],
  foundry:{eventPlans:{[key]:{occurrenceId:id,date:'2026-11-01',time:'10:00',registrations:{a:'join',b:'join',c:'join',d:'sub',e:'sub',f:'sub'},
    registeredUnder:{},teams:{a:'Blue',b:'Blue',c:'Pink'},powerByPlayer:{d:200},assignments:{a:'Boiler'}}}},
});

test('combatant completion, eligible sample and substitute participation remain separate', () => {
  const workspace = fixture();
  const [event] = indexLeadershipEvents(workspace);
  assert.deepEqual(event.metrics,{attended:1,noShows:1,excused:1,pending:0,participated:1,sample:2,resolved:3,registered:3,rate:50,completion:100});
  assert.equal(eventLeadershipState(event,now).completion,100);
  assert.equal(eventLeadershipState(event,now).needsAttention,false);
  workspace.players[1].plannerAttendance[id].result = '';
  assert.equal(indexLeadershipEvents(workspace)[0].metrics.completion,67);
  assert.equal(eventLeadershipState(indexLeadershipEvents(workspace)[0],now).needsAttention,true);
});

test('snapshot power follows occurrence, date and event type, and archived teams survive reset', () => {
  const workspace = fixture();
  const reset = updateEventPlanner(workspace,{kind:'foundry',alliance:'HOT',legion:1,resetPlanner:{slots:[{legion:1,expectedOccurrenceId:id,occurrenceId:key+':next'}]}},now);
  const [event] = indexLeadershipEvents(reset);
  const power = leadershipPower(event);
  // Power recorded on the event itself counts when the player has no reading of their own.
  assert.equal(event.rows.find(row=>row.id==='d').power,200);
  assert.equal(power.registered.value,200);
  assert.equal(power.available.value,140);
  assert.equal(power.net,-60);
  assert.equal(power.retained,70);
  assert.equal(leadershipTeams(event)[0].metrics.rate,50);
  assert.deepEqual(leadershipTeams(event)[0].power,{value:80,known:1,total:1});
  workspace.players[1].plannerPowerReadings[id].kind='canyon';
  workspace.players[2].plannerPowerReadings[id].at='2026-11-02T10:00:00Z';
  assert.deepEqual(leadershipPower(indexLeadershipEvents(reset)[0]).registered,{value:100,known:1,total:3});
  assert.equal(leadershipPower(indexLeadershipEvents(reset)[0]).net,null);
});

test('new occurrences archive the prior roster, and missing archives leave completion unavailable', () => {
  const workspace = fixture();
  const next = updateEventPlanner(workspace,{kind:'foundry',alliance:'HOT',legion:1,expectedOccurrenceId:id,
    plan:{occurrenceId:key+':next',registrations:{},teams:{}}},now);
  assert.equal(indexLeadershipEvents(next)[0].rows.length,6);
  delete next.foundry.eventArchives;
  const [history] = indexLeadershipEvents(next);
  assert.equal(history.metrics.rate,50);
  assert.equal(eventLeadershipState(history,now).completion,null);
  assert.equal(leadershipPower(history).net,null);
});

test('group totals weight recorded obligations and use the historical registration alliance', () => {
  const workspace = fixture();
  const [event] = indexLeadershipEvents(workspace);
  const second = {...event,rows:event.rows.slice(0,1)};
  const [group] = groupLeadershipEvents([event,second], item=>item.alliance);
  assert.equal(group.label,'HOT');
  assert.equal(group.metrics.rate,67);
  assert.equal(group.metrics.sample,3);
  assert.equal(event.rows[0].player.allianceTag,'ARC');
});

test('watchlist windows use chronology, expose small samples and keep substitute appearances separate', () => {
  const workspace = fixture();
  const p = workspace.players[0];
  for (let day=2;day<=8;day++) {
    p.plannerAttendance['prior'+day] = {...p.plannerAttendance[id],startAt:'2026-11-0'+day+'T10:00:00Z',
      result:day===4?'excused':day===5?'':day<4?'attended':'no-show'};
  }
  const events = indexLeadershipEvents(workspace);
  const watch = leadershipWatchlist(events,'4',now);
  const a = watch.find(entry=>entry.id==='a');
  assert.equal(a.metrics.sample,4);
  assert.equal(a.metrics.rate,25);
  assert.equal(a.metrics.excused,1);
  assert.equal(a.streak,3);
  const sub = watch.find(entry=>entry.id==='e');
  assert.equal(sub.metrics.participated,1);
  assert.equal(sub.metrics.rate,null);
});

test('post-event power corrections preserve the occurrence reading used by analytics', () => {
  const workspace = fixture();
  const next = updateEventPlanner(workspace,{kind:'foundry',alliance:'HOT',legion:1,expectedOccurrenceId:id,
    powers:[{id:'a',value:300}]},now);
  assert.equal(next.players[0].lastFoundryTroopPower,300);
  assert.equal(indexLeadershipEvents(next)[0].rows.find(row=>row.id==='a').power,100);
  assert.equal(workspace.players[0].plannerPowerReadings[id].value,100);
});

test('power entered for the battle after it started still appears in the troop power impact', () => {
  const workspace = fixture();
  for (const p of workspace.players) p.plannerPowerReadings = {};
  workspace.foundry.eventPlans[key].powerByPlayer = {a:100,b:80,c:20,e:40};
  const power = leadershipPower(indexLeadershipEvents(workspace)[0]);
  assert.equal(power.registered.known,3);
  assert.equal(power.noShows.value,80);
  assert.equal(power.substitutes.value,40);
  assert.equal(power.net,-60);
  assert.equal(power.retained,70);
});

test('a finished battle that is still the current plan reports its saved teams and how absences hit each team', () => {
  const [event] = indexLeadershipEvents(fixture(), now);
  assert.equal(event.current, true);
  const blue = leadershipTeams(event).find(team => team.id === 'Blue');
  assert.equal(blue.metrics.noShows, 1);
  assert.deepEqual(blue.absent.map(row => row.id), ['b']);
  assert.equal(blue.power.value, 80);
  assert.equal(blue.registered.value, 180);
  const upcoming = indexLeadershipEvents(fixture(), Date.parse('2026-10-31T00:00:00Z'))[0];
  assert.equal(leadershipTeams(upcoming).length, 0, 'teams of a battle that has not started can still change');
});
