import {parseRosterPaste} from './parseRosterPaste.js';
import {normalizeName,nameSimilarity} from '../../../src/utils/normalize.js';
import {isParticipant} from '../../../src/services/eventPlanner.js';

export const groups={join:'Combatants',sub:'Substitutes'};
export const fold=s=>normalizeName(String(s??'').normalize('NFKD').replace(/\p{M}/gu,''));
export const difficult=s=>/[^A-Za-z0-9 _.-]/u.test(s);
export const fields=p=>[p.name,...p.searchFields||[],...p.ocrAliases||[]].filter(Boolean).map(fold);
export function indexRoster(entries){
  const byId=new Map(),byName=new Map();
  for(const p of entries){
    byId.set(p.id,p);
    if(!p.matched)continue;
    for(const key of new Set(fields(p))){
      if(!key)continue;
      if(!byName.has(key))byName.set(key,[]);
      byName.get(key).push(p);
    }
  }
  return {byId,byName};
}
export function initialise(saved,original,entries){
  if(saved?.blocks)return saved;
  const blocks={join:{text:'',pins:{}},sub:{text:'',pins:{}}};
  for(const [id,role] of Object.entries(saved?.roles||original)){
    if(!isParticipant(role))continue;
    const p=entries.find(item=>item.id===id);
    const name=p?.name||id;
    const b=blocks[role],i=b.text?b.text.split('\n').length:0;
    b.pins[i]={id,name};
    b.text+=(i?'\n':'')+name+', '+(saved?.powers?.[id]??(p?.hasPower?p.power:''));
  }
  return {...saved,original:saved?.original||original,blocks,step:Math.min(3,saved?.step||1),moves:saved?.moves||{},roles:{},powers:{}};
}

// Carry explicit choices across edits above/below a line. Never reuse an ID
// after changing the name or replacing a block of ambiguous lines.
export function editBlock(block,text){
  const before=block.text.split('\n'),after=text.split('\n'),pins={};
  let first=0;
  while(first<before.length&&before[first]===after[first])first++;
  const delta=after.length-before.length;
  let last=before.length-1;
  while(last>=first&&last+delta>=first&&before[last]===after[last+delta])last--;
  for(const [key,pin] of Object.entries(block.pins)){
    const i=Number(key);
    const dest=i<first?i:i>last?i+delta:i===first?first:-1;
    const raw=after[dest];
    if(raw===pin.name||raw?.startsWith(pin.name+','))pins[dest]=pin;
  }
  return {text,pins};
}
export function readRows(block,role,legion,index){
  const lines=block.text.split('\n');
  const batch=parseRosterPaste(block.text,legion);
  const parsed=new Map([...batch.rows,...batch.errors].map(r=>[r.line-1,r]));
  const output=[];
  lines.forEach((raw,i)=>{
    if(!raw.trim())return;
    const pin=block.pins[i];
    let data=parsed.get(i);
    if(pin){
      const suffix=raw.slice(pin.name.length);
      const part=parseRosterPaste('Player'+suffix,legion);
      data={...(part.rows[0]||part.errors[0]),name:pin.name};
    }else if(index.byName.has(fold(raw)))data={name:raw.trim()};
    if(!data){
      if(batch.overflow&&i>=300)output.push({i,raw,role,issue:'Too many lines',choices:[]});
      return;
    }
    const name=data.name||data.draft?.name||data.fid||raw.trim();
    let choices=index.byName.get(fold(name))||[];
    if(data.fid)choices=[...index.byId.values()].filter(p=>String(p.fid)===data.fid);
    const player=pin?index.byId.get(pin.id):choices.length===1?choices[0]:null;
    let issue='';
    if(data.message)issue=data.message;
    else if(data.fid&&player&&data.name&&!fields(player).includes(fold(data.name)))issue='Player ID and name do not match';
    else if(data.legion&&data.legion!==legion)issue='Listed for Legion '+data.legion;
    else if(data.registration&&data.registration!=='unknown'&&data.registration!==(role==='join'?'combatant':'substitute'))issue='Check the registration category';
    else if(pin&&!player)issue='Player no longer on the roster';
    else if(!player){
      if(choices.length)issue='Choose the correct player';
      else{
        const key=fold(name);
        choices=key.length<3||key.length>80?[]:[...index.byId.values()].filter(p=>p.matched)
          .map(p=>[p,nameSimilarity(fold(p.name),key)]).filter(([,score])=>score>=.75)
          .sort((a,b)=>b[1]-a[1]).slice(0,4).map(([p])=>p);
        issue=choices.length?'Possible match':'Player not found';
      }
    }
    output.push({i,role,raw,name,player,choices,issue,power:data.power??(player?.hasPower?player.power:null),pin});
  });
  return output;
}
export function registrationResult(draft,index,legion,limits,elsewhereFor){
  const rows=Object.keys(groups).flatMap(role=>readRows(draft.blocks[role],role,legion,index));
  const roles={},powers=[],moves={},counts={join:0,sub:0};
  for(const row of rows){
    if(row.issue)continue;
    const {player:p,role,power}=row;
    const locations=elsewhereFor(p.id);
    if(roles[p.id])row.issue='Already listed in '+groups[roles[p.id]];
    else if(locations.length&&!(locations.length===1&&['alliance','legion','occurrenceId','role'].every(k=>draft.moves[p.id]?.[k]===locations[0][k]))){
      row.issue='Registered elsewhere';
      row.location=locations.length===1?locations[0]:null;
    }else if(counts[role]>=limits[role])row.issue=groups[role]+' limit reached';
    else{
      roles[p.id]=role;
      counts[role]++;
      if(locations.length)moves[p.id]=locations[0];
      if(power!=null&&(!p.hasPower||power!==p.power))powers.push({id:p.id,value:power});
    }
  }
  const original=draft.original;
  const changes=[...new Set([...Object.keys(original).filter(id=>isParticipant(original[id])),...Object.keys(roles)])]
    .filter(id=>(roles[id]||'')!==original[id])
    .map(id=>({id,role:roles[id]||'',expectedRole:original[id]||'',...(moves[id]?{moveFrom:moves[id]}:{})}));
  return {roles,counts,rows,valid:rows.filter(r=>!r.issue),issues:rows.filter(r=>r.issue),action:{changes,powers,original}};
}
