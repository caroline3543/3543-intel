import test from 'node:test';
import assert from 'node:assert/strict';
import {parseRosterPaste, rosterExtractionPrompt, rosterPasteHeader, buildExtractionPrompt, defaultExtractionInstructions} from './parseRosterPaste.js';
for(const delimiter of ['\t','|']) test('grouped power with '+JSON.stringify(delimiter),()=>{const result=parseRosterPaste('Alice'+delimiter+'443,581,938',1);assert.deepEqual(result.errors,[]);assert.equal(result.rows[0].name,'Alice');assert.equal(result.rows[0].power,443581938);});

test('blank usernames preserve power, legion and registration for review',()=>{
 const result=parseRosterPaste('Username\tTroop power\tLegion\tRegistration\nFrankie\t516765645\t1\tCombatant\n\t1016736711\t1\tCombatant\n\t408575064\t1\tSubstitute',1);
 assert.deepEqual(result.errors,[]);
 assert.deepEqual(result.rows.map(r=>[r.name,r.power,r.legion,r.registration]),[['Frankie',516765645,1,'combatant'],['',1016736711,1,'combatant'],['',408575064,1,'substitute']]);
});

 test('extraction prompt retains four-column clipboard contract',()=>{
 assert.equal(rosterExtractionPrompt.split('\n')[1],rosterPasteHeader);
 assert.equal(rosterPasteHeader.split('\t').length,4);
 assert.doesNotMatch(rosterExtractionPrompt,/player id/i);
});

test('custom instructions preserve protected header and output contract',()=>{
 assert.equal(buildExtractionPrompt(null),rosterExtractionPrompt);
 assert.equal(buildExtractionPrompt(defaultExtractionInstructions),rosterExtractionPrompt);
 const custom=buildExtractionPrompt('Check every visible row.');
 assert.equal(custom.split('\n')[1],rosterPasteHeader);
 assert.ok(custom.includes('Check every visible row.'));
 assert.ok(custom.includes('exactly three actual tab characters'));
});

 test('explicit FID preserves unreadable username for manual identity review',()=>{
 const header='Username\tTroop power\tLegion\tRegistration\tFID\n';
 const result=parseRosterPaste(header+'\t\t1\tCombatant\t123456\n\t\t\t\t654321',1);
 assert.deepEqual(result.errors,[]);
 assert.deepEqual(result.rows.map(r=>[r.name,r.power,r.fid,r.registration]),[['',null,'123456','combatant'],['',null,'654321','unknown']]);
 assert.equal(parseRosterPaste(header+'\t\t1\tCombatant\t0',1).errors.length,1);
 // A populated row with no name, power or ID is no longer rejected: it is kept and flagged for review.
 const unidentified=parseRosterPaste(header+'\t\t1\tCombatant\t',1);
 assert.equal(unidentified.errors.length,0);
 assert.deepEqual(unidentified.rows.map(r=>[r.name,r.power,r.fid,r.missing]),[['',null,null,['name','power']]]);
 });

test('structured input preserves literal username prefixes',()=>{
 for(const [input,name] of [['Username\tTroop power\tLegion\tRegistration\n1. Alice\t100\t1\tCombatant','1. Alice'],['- Alice|100','- Alice'],['• Alice,100','• Alice'],['1. Alice — 100','Alice'],['Alice, 443,581,938','Alice']]){
 const result=parseRosterPaste(input,1);assert.deepEqual(result.errors,[]);assert.equal(result.rows[0].name,name);
 }
});

test('numbered dash lists with grouped powers retain structured username prefixes only',()=>{
 for(const [input,name] of [['1. Alice — 443,581,938','Alice'],['• Alice – 443,581,938','Alice'],['- Alice - 443,581,938','Alice'],['1. Alice\t443581938\t1\tCombatant','1. Alice'],['• Alice,443,581,938','• Alice'],['Alice — 443,581,938','Alice']]){
  const result=parseRosterPaste(input,1);
  assert.deepEqual(result.errors,[]);
  assert.equal(result.rows[0].name,name);
  assert.equal(result.rows[0].power,443581938);
 }
});
