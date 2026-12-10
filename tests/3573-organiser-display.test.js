import test from 'node:test';
import assert from 'node:assert/strict';
import {confirmedPlanAttribution,displayedPlanAttribution} from '../roster-site/src/confirmedPlanAttribution.js';

const players=[
  {id:'p1',username:'Caroline',allianceTag:'HOT'},
  {id:'p2',username:'Mia',allianceTag:'ARC'},
  {id:'p3',username:'Gone',allianceTag:'HOT',membershipStatus:'transferred_out'},
];
const profile={name:'Caroline',playerId:'p1'};
const request={primaryPlayerId:'p1',supportingPlayerIds:['p2']};

test('an assignment saved on this device is shown before the shared copy confirms it', () => {
  const working={occurrenceId:'o1',organiserAssignment:request};
  const shown=displayedPlanAttribution(working,{occurrenceId:'o1'},players,profile);
  assert.equal(shown.primaryOrganiser.name,'Caroline');
  assert.equal(shown.primaryOrganiser.alliance,'HOT');
  assert.deepEqual(shown.supportingOrganisers.map(p=>p.name),['Mia']);
  assert.equal(confirmedPlanAttribution(working,{occurrenceId:'o1'}),undefined,'the shared copy itself is untouched');
});

test('the shared attribution is shown when nothing is pending', () => {
  const attribution={primaryOrganiser:{name:'Mia',playerId:'p2'}};
  assert.equal(displayedPlanAttribution({occurrenceId:'o1'},{occurrenceId:'o1',attribution},players,profile),attribution);
});

test('nothing is invented when the assignment cannot be applied', () => {
  const attribution={primaryOrganiser:{name:'Mia',playerId:'p2'}};
  const confirmed={occurrenceId:'o1',attribution};
  assert.equal(displayedPlanAttribution({occurrenceId:'o1',organiserAssignment:request},confirmed,players,{name:'',playerId:null}),attribution,'no organiser name');
  assert.equal(displayedPlanAttribution({occurrenceId:'o1',organiserAssignment:{primaryPlayerId:'p3',supportingPlayerIds:[]}},confirmed,players,profile),attribution,'archived profile');
  assert.equal(displayedPlanAttribution({occurrenceId:'o1',organiserAssignment:{primaryPlayerId:'missing',supportingPlayerIds:[]}},confirmed,players,profile),attribution,'unknown profile');
});

test('a pending change replaces the shared organiser, and a different occurrence never inherits one', () => {
  const confirmed={occurrenceId:'o1',attribution:{primaryOrganiser:{name:'Mia',playerId:'p2'},supportingOrganisers:[]}};
  const shown=displayedPlanAttribution({occurrenceId:'o1',organiserAssignment:{primaryPlayerId:'p1',supportingPlayerIds:[]}},confirmed,players,profile);
  assert.equal(shown.primaryOrganiser.name,'Caroline');
  assert.equal(displayedPlanAttribution({occurrenceId:'o2'},confirmed,players,profile),undefined);
});
