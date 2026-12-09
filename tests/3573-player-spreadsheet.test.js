import assert from 'node:assert/strict';
import {generateKeyPairSync} from 'node:crypto';
import test from 'node:test';
import {protectedWidth,sheetRow,sheetTabs,historyHeaders,planPlayerSheetSync} from '../roster-site/server/playerSheetModel.js';
import {spreadsheetPatches,spreadsheetStatus,syncSpreadsheet} from '../roster-site/server/playerSpreadsheet.js';
import {failureKind,publicFailure} from '../roster-site/shared/systemMessages.js';
import {describeWorkspace,membershipAction} from '../roster-site/src/components/workspaceState.js';
import handler from '../roster-site/api/player-spreadsheet.js';
import {verifiedPlayerLocation} from '../src/services/verifiedPlayerLocation.js';

const at='2026-12-01T05:00:00.000Z';
const snapshot={players:[{id:'game:8080',username:'Ƶora ✦',allianceTag:'HoT',notes:'Existing note',power:12,troops:{infantry:'FC8'},ocrAliases:['Zora']}],
  settings:{stateId:'3573'},customRoles:[],events:[]};
const readyGrid=workspace=>Object.fromEntries([...sheetTabs.map(tab=>[tab.name,workspace.players.map(player=>sheetRow(tab,player,workspace))]),['Change history',[]]]);
function propose(grids,name,values){
  const tab=sheetTabs.find(tab=>tab.name===name),row=grids[name][0],width=protectedWidth(tab);
  row[width]=row[width-1];
  for(const [i,value] of values.entries())row[width+1+i]=value;
}
test('a stable player ID submits validated edits, clears deliberately, and preserves identity and aliases',()=>{
  const grids=readyGrid(snapshot);
  propose(grids,'Troop tiers',['Helios FC8','','[CLEAR]']);
  propose(grids,'Officer notes',['[CLEAR]']);
  grids['Players'][0][1]='Tampered';
  grids['Players'][0][2]='WAR';
  const result=planPlayerSheetSync(snapshot,grids,at,'fixture');
  const p=result.data.players[0];
  assert.equal(result.applied,2);
  assert.equal(result.conflicts,0);
  assert.equal(result.invalid,0);
  assert.equal(p.notes,'');
  assert.equal(p.troops.infantry,'Helios FC8');
  assert.equal(p.username,'Ƶora ✦');
  assert.equal(p.allianceTag,'HoT');
  assert.deepEqual(p.ocrAliases,['Zora']);
  assert.equal(result.data.settings.playerSheetHistory.length,2);
  assert.equal(planPlayerSheetSync(result.data,grids,at,'fixture').applied,0);
});
test('blank, invalid, duplicate and conflicting proposals cannot overwrite a newer profile',()=>{
  const grids=readyGrid(snapshot);
  propose(grids,'Officer notes',['stale edit']);
  propose(grids,'Troop tiers',['invalid tier']);
  propose(grids,'Event power',['999']);
  grids['Event power'].push([...grids['Event power'][0]]);
  const newer=structuredClone(snapshot);
  newer.players[0].notes='Newer app edit';
  const result=planPlayerSheetSync(newer,grids,at,'fixture');
  assert.deepEqual(result.data,newer);
  assert.deepEqual([result.conflicts,result.invalid,result.applied],[1,3,0]);
});
test('app changes write protected cells only and preserve draft columns',()=>{
  const grids=readyGrid(snapshot);
  const p=structuredClone(snapshot);
  p.players[0].allianceTag='ARC';
  p.players[0].notes='Fresh app note';
  assert.equal(spreadsheetPatches(snapshot,grids,new Map()).length,0);
  const patches=spreadsheetPatches(p,grids,new Map());
  assert.ok(patches.some(patch=>patch.range==="'Officer notes'!A2:F2"));
  assert.equal(patches.length,6);
});
test('spreadsheet fallback reads confirmed player information without reaching the workspace',async t=>{
  const {privateKey}=generateKeyPairSync('rsa',{modulusLength:2048});
  const config={id:'test-sheet',email:'fallback@example.test',privateKey:privateKey.export({format:'pem',type:'pkcs8'})};
  const calls=[];
  t.mock.method(globalThis,'fetch',async url=>{
    calls.push(String(url));
    if(String(url).startsWith('https://oauth2.googleapis.com'))return Response.json({access_token:'fixture',expires_in:3600});
    if(String(url).startsWith('https://sheets.googleapis.com'))return Response.json({valueRanges:[{values:[sheetTabs[0].headers,sheetRow(sheetTabs[0],snapshot.players[0],snapshot)]}]});
    throw Error('Production database unavailable');
  });
  const result=await spreadsheetStatus(config,{fallback:true});
  assert.deepEqual(result.players.map(p=>[p.id,p.username,p.allianceTag]),[['game:8080','Ƶora ✦','HoT']]);
  assert.equal(result.canSync,false);
  assert.ok(calls.every(url=>url.includes('googleapis.com')));
});
test('outage leaves the draft untouched, recovery commits it, retry avoids duplicate writes',async t=>{
  const {privateKey}=generateKeyPairSync('rsa',{modulusLength:2048});
  const config={id:'test-sheet',email:'sync@example.test',privateKey:privateKey.export({format:'pem',type:'pkcs8'}),
    writesEnabled:true,workspace:{base:'https://isolated-workspace.invalid',key:'fixture',token:'fixture'}};
  const draft=readyGrid(snapshot);
  propose(draft,'Officer notes',['Saved from Sheets']);
  let app=structuredClone(snapshot),revision=1,commits=0,writes=0,databaseDown=true;
  t.mock.method(globalThis,'fetch',async (url,options)=>{
    if(String(url).startsWith('https://oauth2.googleapis.com'))return Response.json({access_token:'fixture',expires_in:3600});
    if(String(url).includes('isolated-workspace')){
      const {action,changes}=JSON.parse(options.body);
      if(action==='workspace-operation-lease')return Response.json({acquired:true});
      if(databaseDown)return Response.json({error:'outage'},{status:503});
      if(action==='player-sheet-snapshot')return Response.json({data:app,revision});
      if(action==='player-sheet-commit'){
        assert.deepEqual(Object.keys(changes.players),['game:8080']);
        assert.ok(!('username' in changes.players['game:8080']));
        app={...app,players:[{...app.players[0],...changes.players['game:8080']}],
          settings:{...app.settings,playerSheetHistory:changes.history,playerSheetReceipts:changes.receipts}};
        commits++;
        return Response.json({revision:++revision});
      }
    }
    if(String(url).includes('values:batchGet'))return Response.json({valueRanges:[...sheetTabs.map(tab=>({values:[tab.headers,...draft[tab.name]]})),{values:[historyHeaders]}]});
    if(String(url).includes('values:batchUpdate')){writes++;return Response.json({});}
    throw Error('Unknown test request');
  });
  await assert.rejects(syncSpreadsheet(config,'fixture',new Date(at)));
  assert.deepEqual([writes,commits],[0,0]);
  databaseDown=false;
  const result=await syncSpreadsheet(config,'fixture',new Date(at));
  assert.equal(result.applied,1);
  assert.equal(app.players[0].notes,'Saved from Sheets');
  await syncSpreadsheet(config,'fixture',new Date(at));
  assert.equal(commits,1);
  assert.equal(app.settings.playerSheetHistory.length,1);
});
test('server declines unauthenticated fallback and sync requests before touching Google',async()=>{
  for(const method of ['GET','POST']){
    const res={setHeader(){},status(code){this.code=code;return this;},json(payload){return payload;}};
    await handler({method,headers:{},query:{fallback:'1'}},res);
    assert.equal(res.code,401);
  }
});
test('known service failures and pending edits get accurate public wording',()=>{
  assert.equal(failureKind({status:503,code:'storage_restricted'}),'storage');
  assert.equal(failureKind({providerStatus:429}),'limit');
  assert.equal(failureKind({status:401}),'expired');
  assert.equal(failureKind({status:409}),'conflict');
  assert.doesNotMatch(publicFailure(Error('PSQL 08000 internal object')),/PSQL|08000|internal/);
  const workspace={joined:true,dirty:true,base:{},issue:'Unable to save',savedOnDevice:false};
  assert.equal(describeWorkspace(workspace,{},false,false).kind,'unsaved');
  assert.equal(describeWorkspace({...workspace,savedOnDevice:true},{},false,false).kind,'pending');
  assert.equal(membershipAction({membership:{},blocked:false}).label,'Refresh priority alliances');
  assert.equal(membershipAction({membership:{},result:'partial'}).label,'Retry failed updates');
  assert.equal(membershipAction({membership:{},result:'limit'}).disabled,true);
});
test('a scheduled, verified profile carries the game name exactly',()=>{
  const inferred=verifiedPlayerLocation({fresh:true,cached_at:at,player:{chief_id:'10001',kid:3573,alliance:null,nick_name:'北 ✦  Ƶ'}},'10001',Date.parse(at));
  assert.equal(inferred.username,'北 ✦  Ƶ');
  assert.throws(()=>verifiedPlayerLocation({fresh:true,cached_at:at,player:{chief_id:'11101',kid:3573,alliance:null,nick_name:'Wrong'}},'10001',Date.parse(at)));
});

test('Workspace service tones follow independent evidence and backup warnings require real local data', async()=>{
  const {workspaceServices,workspaceBackupRisk}=await import('../roster-site/src/components/workspaceState.js');
  const cloud={joined:true,dirty:true,issue:'Storage unavailable'};
  assert.deepEqual(workspaceServices({sync:cloud,sheet:{connected:true},lastRefresh:'2026-12-06'}),{
    player:{label:'Received',tone:'success'},cloud:{label:'Waiting',tone:'pending'},sheet:{label:'Connected',tone:'success'}
  });
  const fresh=workspaceServices({sync:{mode:'connecting',dirty:true},sheet:{}});
  assert.equal(fresh.player.label,'Not checked');
  assert.equal(fresh.sheet.label,'Not checked');
  assert.equal(fresh.cloud.label,'Not connected');
  assert.equal(workspaceBackupRisk({dirty:true,issue:'Storage unavailable'}, {players:[]}),false);
  assert.equal(workspaceBackupRisk({dirty:true,issue:'Storage unavailable'}, {players:[{id:'1'}]}),true);
  assert.equal(workspaceBackupRisk({joined:true,dirty:true,savedOnDevice:false}, {}),true);
  assert.equal(workspaceBackupRisk({joined:true,dirty:true,savedOnDevice:true}, {}),false);
});
