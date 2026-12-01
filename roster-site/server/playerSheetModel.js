import {createHash} from 'node:crypto';
import {TIER_OPTIONS} from '../../src/utils/constants.js';

export const CLEAR = '[CLEAR]';
const identity = ['Player ID','Username','Alliance'];
const powers = [
  ['Foundry power','lastFoundryTroopPower'],
  ['Canyon Clash power','lastCanyonClashTroopPower'],
  ['TAL power','lastTalTroopPower'],
];
const tiers = [['Infantry','infantry'],['Lancer','lancer'],['Marksman','marksman']];
const traits = [['Voice chat','voice'],['Reliable (organiser rating)','reliable'],['Understands strategy','strategy']];
const formatHeroes = heroes => (heroes||[]).map(row=>row.hero+':'+row.skillLevel).join('; ');
export const sheetTabs = [
  {name:'Players',headers:[...identity,'Alliance rank','Furnace level','City power','Labyrinth rank','Labyrinth score','Membership verified (UTC)','Profile updated (UTC)','Membership status'],
    values:p=>[p.allianceRank,p.furnaceLevel,p.power??p.cityPower??p.providerStats?.power,p.providerRankings?.labyrinth?.rank??p.providerDetails?.ranks?.labyrinth_rank,p.providerRankings?.labyrinth?.score??p.providerDetails?.ranks?.labyrinth,p.membershipLastSuccessfulAt,p.profileLastUpdated,p.membershipStatus]},
  {name:'Troop tiers',fields:tiers.map(([label,key])=>({label,key,type:'tier',get:p=>p.troops?.[key]})),extra:['Tiers updated (UTC)'],values:p=>[p.troopTiersChangedAt??p.tiersUpdatedAt]},
  {name:'Joiner heroes',fields:[{label:'Heroes and skill levels',key:'joinerHeroes',type:'heroes',get:p=>formatHeroes(p.joinerHeroes)}],extra:['Hero records updated (UTC)'],values:p=>[(p.joinerHeroes||[]).map(hero=>hero.updatedAt).filter(Boolean).sort().at(-1)]},
  {name:'Teamwork',fields:[...traits.map(([label,key])=>({label,key,type:'trait',get:(p,w)=>w.talTeamPreferences?.players?.[p.id]?.[key]})),
    {label:'Works well with (player IDs)',key:'pairs',type:'pairs',get:(p,w)=>(w.talTeamPreferences?.pairs||[]).filter(pair=>pair.includes(p.id)).map(pair=>pair.find(id=>id!==p.id)).sort().join(', ')}]},
  {name:'Event power',fields:powers.map(([label,key])=>({label,key,type:'power',get:(p,w)=>key==='lastTalTroopPower'?(p[key]??p.lastTALTroopPower??w.talPlan?.records?.[p.id]?.troopPower):p[key]})),
    extra:powers.map(([label])=>label+' recorded (UTC)'),values:(p,w)=>powers.map(([,key])=>p[key+'At']??(key==='lastTalTroopPower'?(p.lastTALTroopPowerAt??w.talPlan?.records?.[p.id]?.troopPowerRecordedAt):null))},
  {name:'Officer notes',fields:[{label:'Officer notes',key:'notes',type:'notes',get:p=>p.notes}],extra:['Profile updated (UTC)'],values:p=>[p.profileLastUpdated]},
];

for(const tab of sheetTabs){
  if(!tab.fields)continue;
  tab.headers=[...identity,...tab.fields.map(field=>field.label),...tab.extra??[],'Current edit code','Edit code to apply',...tab.fields.map(field=>'New '+field.label),'Edit status'];
}
export const historyHeaders=['Player ID','Changed field','Previous value','New value','Change source','Updated by','Timestamp (UTC)','Synchronisation result'];
export const instructions = [
  ['State 3573 Caroline','Player database'],
  ['Who can use this workbook','Approved organisers only. Officer notes are visible to everyone with workbook access.'],
  ['View players','The current columns show the last confirmed app values. Sort with filter views and keep player IDs intact.'],
  ['Bulk edit','Copy Current edit code into Edit code to apply, then fill the New columns for the fields to change. Use Workspace → Sync spreadsheet changes to submit.'],
  ['Clear an entry','Type [CLEAR] in a New column to clear it. Leave a New column blank to keep the current value.'],
  ['Review a conflict','Compare the current values with your pending edits. Discard by clearing the New cells, or copy the latest edit code to confirm your proposed values.'],
  ['Joiner heroes','Use Hero:5; Other hero:4. Levels are 1–5. Include all heroes you want to keep.'],
  ['Works well with','Enter permanent player IDs separated by commas. This replaces the recorded partners for that player.'],
  ['During an outage','Edits stay here until you sync after the app reconnects. Event plans, attendance and membership history are managed in the app.'],
];
const cell = value=>value==null?'':typeof value==='boolean'?(value?'Yes':'No'):value;
const hash = values=>createHash('sha256').update(JSON.stringify(values)).digest('hex').slice(0,20);
export const protectedWidth = tab=>tab.fields?tab.headers.length-tab.fields.length-2:tab.headers.length;
export const optionsForField = type=>type==='tier'?[...TIER_OPTIONS,CLEAR]:type==='trait'?['Yes','No',CLEAR]:null;
export function sheetRow(tab,player,workspace) {
  const keys=[player.id,player.username??'',player.allianceTag??''];
  const fields=(tab.fields||[]).map(field=>cell(field.get(player,workspace)));
  const extras=(tab.values?.(player,workspace)||[]).map(cell);
  return [...keys,...fields,...extras,...(tab.fields?[hash([tab.name,player.id,fields,extras])]:[])];
}

function decode(field,value,players,self) {
  if(value===CLEAR)return null;
  if(field.type==='tier'&&TIER_OPTIONS.includes(value))return value;
  if(field.type==='trait'&&/^(yes|no)$/i.test(String(value)))return /^yes$/i.test(value);
  if(field.type==='power'&&/^\d{1,15}$/.test(String(value))&&Number.isSafeInteger(Number(value))&&Number(value)>0)return Number(value);
  if(field.type==='notes'&&typeof value==='string'&&value.length<=5000)return value;
  if(field.type==='pairs'&&typeof value==='string'){
    const ids=value.split(',').map(id=>id.trim()).filter(Boolean);
    if(ids.length&&ids.length<=30&&ids.every(id=>id!==self&&players.has(id)))return [...new Set(ids)].sort();
  }
  if(field.type==='heroes'&&typeof value==='string'){
    const entries=value.split(';').map(part=>/^\s*([^:;]{1,80}):([1-5])\s*$/u.exec(part));
    if(entries.length<=20&&entries.every(Boolean)&&new Set(entries.map(match=>match[1].trim().toLowerCase())).size===entries.length)
      return entries.map(match=>({hero:match[1].trim(),skillLevel:Number(match[2])}));
  }
  throw Error('Invalid proposed value');
}
function desiredText(field,value){
  if(value===null)return field.type==='trait'?'No':'';
  if(field.type==='pairs')return value.join(', ');
  if(field.type==='heroes')return formatHeroes(value);
  return cell(value);
}
function applyField(player,workspace,field,value,at) {
  if(field.type==='tier'){
    player.troops={...player.troops,[field.key]:value};
    player.tiersUpdatedAt=player.troopTiersChangedAt=at;
  }else if(field.type==='heroes'){
    const existing=new Map((player.joinerHeroes||[]).map(hero=>[hero.hero,hero]));
    player.joinerHeroes=(value||[]).map(hero=>{
      const old=existing.get(hero.hero);
      return old?.skillLevel===hero.skillLevel?old:{...hero,verified:false,updatedAt:at};
    });
  }else if(field.type==='trait'){
    const prefs=workspace.talTeamPreferences??={players:{},pairs:[]};
    const record={...prefs.players?.[player.id]};
    record[field.key]=value??false;
    prefs.players={...prefs.players,[player.id]:record};
  }else if(field.type==='pairs'){
    const prefs=workspace.talTeamPreferences??={players:{},pairs:[]};
    const pairs=(prefs.pairs||[]).filter(pair=>!pair.includes(player.id));
    prefs.pairs=[...pairs,...(value||[]).map(id=>[player.id,id])];
  }else if(field.type==='power'){
    player[field.key]=value;
    player[field.key+'At']=value===null?null:at;
    if(field.key==='lastTalTroopPower'){
      delete player.lastTALTroopPower;
      delete player.lastTALTroopPowerAt;
      if(workspace.talPlan?.records?.[player.id]){
        workspace.talPlan.records[player.id].troopPower=value;
        workspace.talPlan.records[player.id].troopPowerRecordedAt=value===null?null:at;
      }
    }
    if(value!==null&&field.key!=='lastTalTroopPower'){
      const kind=field.key==='lastFoundryTroopPower'?'foundry':'canyon';
      const readingId='spreadsheet:'+kind+':'+at;
      player.plannerPowerReadings={...player.plannerPowerReadings,[readingId]:{kind,value,at,source:'Google Sheets'}};
    }
  }else player.notes=value??'';
  if(!['trait','pairs'].includes(field.type))player.profileLastUpdated=at;
}

export function planPlayerSheetSync(snapshot,grids,at,actor) {
  const players=new Map(snapshot.players.map(p=>[p.id,p]));
  const data=structuredClone(snapshot);
  const nextPlayers=new Map(data.players.map(p=>[p.id,p]));
  const history=[],status=new Map(),receipts=new Set(snapshot.settings?.playerSheetReceipts||[]);
  let conflicts=0,invalid=0;
  // A working pair is a shared relation. Reserve both endpoints while applying
  // edits so a second proposed row cannot undo a previously accepted pair.
  const paired=new Set();
  for(const tab of sheetTabs){
    if(!tab.fields)continue;
    const width=protectedWidth(tab);
    const rows=grids[tab.name]||[];
    const counts=new Map();
    for(const row of rows)if(row[0])counts.set(row[0],(counts.get(row[0])||0)+1);
    for(const [index,row] of rows.entries()){
      const proposals=tab.fields.flatMap((field,i)=>row[width+1+i]!=null&&row[width+1+i]!==''?[[field,row[width+1+i]]]:[]);
      if(!proposals.length)continue;
      const id=row[0],player=players.get(id),where=tab.name+':'+(index+2);
      if(!player||counts.get(id)!==1){
        status.set(where,'Check the player ID');
        invalid++;
        continue;
      }
      const receipt=hash([tab.name,id,row[width],proposals.map(([field,raw])=>[field.key,raw])]);
      if(receipts.has(receipt)){status.set(where,'Applied');continue;}
      let decoded;
      try{decoded=proposals.map(([field,raw])=>[field,decode(field,raw,players,id)]);}
      catch{status.set(where,'Check the proposed values');invalid++;continue;}
      const changed=decoded.filter(([field,value])=>!Object.is(desiredText(field,value),cell(field.get(player,snapshot))));
      const currentCode=sheetRow(tab,player,snapshot).at(-1);
      const pairing=changed.find(([field])=>field.type==='pairs');
      const touched=pairing?[id,...(pairing[1]||[]),...String(pairing[0].get(player,snapshot)||'').split(', ').filter(Boolean)]:[];
      if(changed.length&&(row[width]!==currentCode||touched.some(value=>paired.has(value)))){
        status.set(where,'Review change against the current value');
        conflicts++;
        continue;
      }
      for(const value of touched)paired.add(value);
      for(const [field,value] of changed){
        applyField(nextPlayers.get(id),data,field,value,at);
        history.push([id,field.label,cell(field.get(player,snapshot)),desiredText(field,value),'Google Sheets',actor,at,'Applied']);
      }
      if(changed.length)receipts.add(receipt);
      status.set(where,'Applied');
    }
  }
  if(history.length){
    const audit=[...(data.settings?.playerSheetHistory||[]),...history].slice(-500);
    let bytes=0,index=audit.length;
    while(index>0){
      bytes+=Buffer.byteLength(JSON.stringify(audit[index-1]));
      if(bytes>250_000)break;
      index--;
    }
    data.settings={...data.settings,playerSheetHistory:audit.slice(index),playerSheetReceipts:[...receipts].slice(-5000)};
  }
  return {data,status,conflicts,invalid,applied:history.length};
}

export function fallbackPlayers(rows){
  return rows.filter(row=>typeof row[0]==='string'&&row[0]&&typeof row[1]==='string'&&row[10]!=='removed').map(([id,username,allianceTag,allianceRank,furnaceLevel,power,labRank,labScore,membershipLastSuccessfulAt,profileLastUpdated,membershipStatus])=>({
    id,username,allianceTag,allianceRank,furnaceLevel,power,
    providerRankings:{labyrinth:{rank:labRank,score:labScore}},
    membershipLastSuccessfulAt,profileLastUpdated,membershipStatus,
  }));
}


export function workspaceSheetChanges(before,after){
  const players=Object.create(null);
  const originals=new Map(before.players.map(player=>[player.id,player]));
  for(const player of after.players){
    const old=originals.get(player.id);
    const patch=Object.create(null);
    for(const field of new Set([...Object.keys(player),...Object.keys(old)])){
      if(JSON.stringify(player[field])!==JSON.stringify(old[field]))patch[field]=player[field]??null;
    }
    if(Object.keys(patch).length)players[player.id]=patch;
  }
  const talRecords=Object.create(null);
  for(const [id,record] of Object.entries(after.talPlan?.records||{})){
    const old=before.talPlan?.records?.[id];
    if(record.troopPower!==old?.troopPower||record.troopPowerRecordedAt!==old?.troopPowerRecordedAt){
      talRecords[id]={troopPower:record.troopPower??null,troopPowerRecordedAt:record.troopPowerRecordedAt??null};
    }
  }
  const teamwork=JSON.stringify(before.talTeamPreferences)===JSON.stringify(after.talTeamPreferences)?null:after.talTeamPreferences;
  return {players,talRecords,teamwork,history:after.settings.playerSheetHistory,receipts:after.settings.playerSheetReceipts};
}
