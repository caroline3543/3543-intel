import {readAppsScriptDirectories} from './leadershipAppsScript.js';
import {createSign,randomUUID,timingSafeEqual} from 'node:crypto';
import {gameApiConfig} from './gameApi.js';
import {allianceTabs,directoryHeaders} from '../shared/leadershipWorkbook.js';
import {directoryBackup} from '../shared/leadershipBackup.js';
import {WORKSPACE_ID} from '../shared/workspace.js';
import {fallbackPlayers,historyHeaders,planPlayerSheetSync,protectedWidth,sheetRow,sheetTabs,workspaceSheetChanges} from './playerSheetModel.js';

const column = index=>{
  let label='';
  for(let n=index+1;n>0;n=Math.floor((n-1)/26))label=String.fromCharCode(65+(n-1)%26)+label;
  return label;
};
const range = (name,first,last)=>"'" + name + "'!" + first + ':' + last;
const gridLimit=5501;
const batch = (items,limit)=>Array.from({length:Math.ceil(items.length/limit)},(_,i)=>items.slice(i*limit,(i+1)*limit));
const sameCells = (a,b)=>a.every((v,i)=>String(v??'')===String(b[i]??''));
let tokenCache;

export function spreadsheetConfig(env=process.env){
  const id=env.PLAYER_SHEET_ID;
  const email=env.PLAYER_SHEET_SERVICE_EMAIL;
  const privateKey=env.PLAYER_SHEET_PRIVATE_KEY?.replaceAll('\\n','\n');
  if(!id||!/^[A-Za-z0-9_-]{20,120}$/.test(id))return null;
  return {id,email,privateKey,preview:env.VERCEL_ENV==='preview',
    writesEnabled:env.VERCEL_ENV==='production'&&env.PLAYER_SHEET_WRITES==='enabled',
    workspace:gameApiConfig(env)};
}
export function authorizedSheetCron(req,env=process.env){
  if(env.VERCEL_ENV!=='production'||!env.CRON_SECRET)return false;
  const supplied=Buffer.from(req.headers.authorization||'');
  const expected=Buffer.from('Bearer '+env.CRON_SECRET);
  return supplied.length===expected.length&&timingSafeEqual(supplied,expected);
}
async function checked(response){
  if(!response.ok)throw Object.assign(Error('Spreadsheet operation failed'),{status:response.status});
  return response.json();
}
async function googleToken({email,privateKey}){
  if(!email||!privateKey)throw Error('Missing Google credentials');
  if(tokenCache?.email===email&&tokenCache.expires>Date.now()+60000)return tokenCache.access;
  const now=Math.floor(Date.now()/1000),aud='https://oauth2.googleapis.com/token';
  const encode=value=>Buffer.from(JSON.stringify(value)).toString('base64url');
  const head=encode({alg:'RS256',typ:'JWT'})+'.'+encode({iss:email,scope:'https://www.googleapis.com/auth/spreadsheets',aud,iat:now,exp:now+3600});
  const assertion=head+'.'+createSign('RSA-SHA256').update(head).sign(privateKey,'base64url');
  const data=await checked(await fetch(aud,{method:'POST',body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion}),signal:AbortSignal.timeout(8000)}));
  tokenCache={email,access:data.access_token,expires:Date.now()+data.expires_in*1000};
  return tokenCache.access;
}
async function google(config,path,body){
  const access=await googleToken(config);
  return checked(await fetch('https://sheets.googleapis.com/v4/spreadsheets/'+config.id+path,{
    method:body?'POST':'GET',headers:{Authorization:'Bearer '+access,...(body&&{'Content-Type':'application/json'})},
    body:body&&JSON.stringify(body),signal:AbortSignal.timeout(12000)
  }));
}
export async function readSpreadsheet(config,onlyPlayers=false){
  const tabs=onlyPlayers?[sheetTabs[0]]:sheetTabs;
  const queries=new URLSearchParams({valueRenderOption:'UNFORMATTED_VALUE'});
  for(const tab of tabs)queries.append('ranges',range(tab.name,'A1',column(tab.headers.length-1)+gridLimit));
  if(!onlyPlayers)queries.append('ranges',range('Change history','A1','H501'));
  const response=await google(config,'/values:batchGet?'+queries);
  return Object.fromEntries([...tabs,...(onlyPlayers?[]:[{name:'Change history',headers:historyHeaders}])].map((tab,i)=>{
    const [header,...rows]=response.valueRanges?.[i]?.values??[];
    if(!header||!sameCells(tab.headers,header))throw Error('Spreadsheet layout changed');
    return [tab.name,rows];
  }));
}
export async function spreadsheetStatus(config,{fallback=false}={}){
  if(!config)return {connected:false,canSync:false};
  const url='https://docs.google.com/spreadsheets/d/'+config.id+'/edit';
  if(!config.email||!config.privateKey)return {connected:false,canSync:false,url};
  const query=new URLSearchParams({ranges:range('Instructions','A10','B10')});
  const data=fallback?await readSpreadsheet(config,true):await google(config,'/values:batchGet?'+query);
  return {url,connected:true,canSync:config.preview||Boolean(config.writesEnabled&&config.workspace),
    ...(fallback?{players:fallbackPlayers(data.Players)}:{lastSyncedAt:data.valueRanges?.[0]?.values?.[0]?.[1]||null})};
}
async function bridge(config,actor,action,fields){
  const {base,key,token}=config.workspace;
  const response=await fetch(base+'/functions/v1/caroline3573-workspace',{method:'POST',headers:{
    'Content-Type':'application/json',apikey:key,Authorization:'Bearer '+key,'x-caroline-site-key':token,
  },body:JSON.stringify({workspaceId:WORKSPACE_ID,role:'leader',actor,action,...fields}),signal:AbortSignal.timeout(18000)});
  return checked(response);
}
async function lease(config,actor,operation,id){
  return (await bridge(config,actor,'workspace-operation-lease',{operation,leaseId:id,scope:'player-sheet'})).acquired;
}
export function spreadsheetPatches(data,grids,status){
  const patches=[];
  for(const tab of sheetTabs){
    const rows=grids[tab.name], width=protectedWidth(tab);
    const locations=new Map(),duplicates=new Set();
    rows.forEach((row,i)=>{
      if(!row[0])return;
      if(locations.has(row[0]))duplicates.add(row[0]);
      else locations.set(row[0],i);
    });
    const known=new Set(data.players.map(player=>player.id));
    for(const [id,i] of locations){
      if(duplicates.has(id)||known.has(id))continue;
      const n=i+2;
      // Retain the row and draft so an organiser can recover edits after a
      // player was removed. The Players row is marked and excluded from fallback.
      if(tab.name==='Players'&&rows[i][10]!=='removed')patches.push({range:range(tab.name,'K'+n,'K'+n),values:[['removed']]});
    }
    let next=rows.length;
    for(const player of data.players){
      if(duplicates.has(player.id))continue;
      const i=locations.get(player.id)??next++, n=i+2, row=rows[i]||[];
      if(n>gridLimit)throw Error('Spreadsheet capacity reached');
      const projection=sheetRow(tab,player,data);
      if(!sameCells(projection,row))patches.push({range:range(tab.name,'A'+n,column(width-1)+n),values:[projection]});
      if(!tab.fields)continue;
      const message=status.get(tab.name+':'+n)||'';
      const index=tab.headers.length-1;
      if(String(row[index]??'')!==message)patches.push({range:range(tab.name,column(index)+n,column(index)+n),values:[[message]]});
    }
  }
  const history=data.settings?.playerSheetHistory||[];
  const previousHistory=grids['Change history']||[];
  for(let index=0;index<Math.max(history.length,previousHistory.length);index++){
    const n=index+2, row=history[index]||Array(historyHeaders.length).fill('');
    if(!sameCells(row,previousHistory[index]||[]))patches.push({range:range('Change history','A'+n,'H'+n),values:[row]});
  }
  return patches;
}

export async function syncSpreadsheet(config,actor,now=new Date()){
  if(config.preview){
    await readSpreadsheet(config);
    return {preview:true};
  }
  if(!config.writesEnabled||!config.workspace)throw Object.assign(Error('Spreadsheet writes are disabled'),{status:503});
  const id=randomUUID();
  if(await lease(config,actor,'acquire',id)!==true)throw Object.assign(Error('Already synchronising'),{status:423});
  try{
    const grids=await readSpreadsheet(config);
    const current=await bridge(config,actor,'player-sheet-snapshot',{responseCompression:'gzip'});
    if(!Array.isArray(current.data?.players)||!Number.isSafeInteger(current.revision))throw Error('Workspace unavailable');
    const at=now.toISOString();
    const plan=planPlayerSheetSync(current.data,grids,at,actor);
    if(plan.applied){
      const saved=await bridge(config,actor,'player-sheet-commit',{changes:workspaceSheetChanges(current.data,plan.data),revision:current.revision});
      if(saved.revision!==current.revision+1) throw Error('Workspace save unconfirmed');
    }
    const patches=spreadsheetPatches(plan.data,grids,plan.status);
    for(const group of batch(patches,350))await google(config,'/values:batchUpdate',{valueInputOption:'RAW',data:group});
    const timestamp=[{range:range('Instructions','A10','B10'),values:[['Last successful sync (UTC)',at]]}];
    await google(config,'/values:batchUpdate',{valueInputOption:'RAW',data:timestamp});
    return {lastSyncedAt:at,applied:plan.applied,conflicts:plan.conflicts,invalid:plan.invalid,updatedRanges:patches.length};
  }finally{try{await lease(config,actor,'release',id);}catch{console.warn('player_spreadsheet_lease_release_unavailable');}}
}

export async function readLeadershipChanges(config, appsScript) {
  const queries = new URLSearchParams({valueRenderOption: 'FORMULA'});
  for (const name of allianceTabs) queries.append('ranges', range(name, 'A1', 'K' + gridLimit));
  const data = appsScript ? null : await google(config, '/values:batchGet?' + queries);
  const directoryRows = appsScript ? await readAppsScriptDirectories(appsScript) : null;
  const grids = allianceTabs.map((name, index) => {
    const [header, ...rows] = directoryRows?.[index] ?? data?.valueRanges?.[index]?.values ?? [];
    if (!header || !sameCells(directoryHeaders.slice(0, 11), header)) {
      throw Object.assign(Error('Leadership directory layout changed'), {status: 422});
    }
    return rows;
  });
  try {
    return directoryBackup(grids, randomUUID(), new Date().toISOString());
  } catch {
    throw Object.assign(Error('Check spreadsheet player IDs, troop tiers, and power values.'), {status: 422});
  }
}
