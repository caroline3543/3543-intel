import {components,participants,conflicts} from './relationships.js'
import {constraintContext} from './foundry/constraints.js'
import {allocate} from './foundry/solver.js'
function solveConstrained({players,prefs,ids,fixed,leaderIds,caps,shares}){
  const ctx=constraintContext(prefs,players.map(p=>String(p.id)))
  const leaders={};for(const id of leaderIds)if(fixed[id])leaders[fixed[id]]=id
  for(const id of leaderIds)if(!fixed[id]){const t=ids.find(x=>!leaders[x]);if(t)leaders[t]=id}
  const r=allocate({players:players.map(p=>({id:String(p.id),power:p.hasPower===false||!Number.isFinite(Number(p.power))?null:Number(p.power),languages:p.languages||[]})),
    teamIds:ids,ctx,sizes:caps||{},weights:shares,locks:fixed,leaders,timeLimitMs:1500})
  if(r.status==='ok')return {teams:r.teams,leaders:r.leaders,explanation:r.explanation}
  return {error:r.status==='timeout'?'Couldn’t find a valid allocation in time. Your current teams are unchanged.':'No valid allocation found. '+r.issues.map(i=>i.message).join(' ')}
}
// Reusable Event Planners V3.3: team identity and safe allocation operations.
//
// Team ids are the existing slot-scoped keys (Blue, Yellow, ...). They are opaque: names and colours are metadata in
// `plan.teamMeta`, mirrored to the legacy `plan.teamNames`, so renaming or recolouring can never move a player,
// leader, lock or building. Every allocation operation is a pure function of one plan slot. It is checked against the
// slot's `teamRevision`, appends a bounded `teamHistory` entry with per-key before/after values, and is idempotent by
// operation id. Undo reverses only the keys the operation changed, and only where nobody has changed them since.
import {TEAM_NAMES,isParticipant,plannerSlot,plannerKey} from './eventPlanner.js';

// Each of the 24 palette colours has a unique hex per variant.
export const TEAM_SWATCHES=[["Slate blue", "#81B0F1", "#789BCB"], ["Cornflower", "#A4B4FF", "#929ED6"], ["Steel blue", "#669EC5", "#648DAA"], ["Sky", "#95D8FD", "#87B8D4"], ["Sage", "#9ED5B3", "#8DB69D"], ["Eucalyptus", "#7DC3B4", "#75A99E"], ["Olive", "#BED48C", "#A5B580"], ["Mint", "#AFF4D4", "#9ACDB5"], ["Dusty rose", "#E99FC3", "#C58EA9"], ["Mauve", "#D1ACE9", "#B398C5"], ["Lavender", "#BDAFF4", "#A49ACD"], ["Plum", "#C18BC2", "#A77FA8"], ["Champagne", "#FFD572", "#D8B66D"], ["Sand", "#E9CA98", "#C5AE89"], ["Amber", "#EFAF65", "#C99A63"], ["Peach", "#F8B99B", "#D0A18B"], ["Terracotta", "#E5947E", "#C28676"], ["Coral", "#FBAAAA", "#D29696"], ["Cranberry", "#D68398", "#B77989"], ["Copper", "#D49B79", "#B58B72"], ["Teal", "#71C3CD", "#6CA9B0"], ["Sea glass", "#9EDEDC", "#8DBDBB"], ["Periwinkle", "#8DA6E4", "#8193C1"], ["Silver", "#C2D4E6", "#A8B5C3"]];
export const TEAM_PALETTE=TEAM_SWATCHES.flatMap(([,vibrant,soft])=>[vibrant,soft]);
export const swatchName=hex=>{const upper=String(hex||'').toUpperCase();const row=TEAM_SWATCHES.find(([,a,b])=>a===upper||b===upper);return row?row[0]+(row[2]===upper?' (soft)':''):null};
export const DEFAULT_TEAM_COLOURS={Blue:'#789BCB',Yellow:'#D8B66D',Green:'#8DB69D',Pink:'#C58EA9',Purple:'#A49ACD',Teal:'#6CA9B0'};
export const TEAM_NAME_LIMIT=40, TEAM_HISTORY_LIMIT=40;
const FIELDS=['teams','assignments','teamLeaders','teamLocks','manualTeams','teamMeta','teamVacancies','teamCaps','teamNames'];
const OP_ID=/^[A-Za-z0-9-]{8,64}$/;

export const activeTeamIds=slot=>TEAM_NAMES.slice(0,[2,3,4,5,6].includes(slot?.teamCount)?slot.teamCount:4);
export const teamRevision=slot=>Number.isInteger(slot?.teamRevision)?slot.teamRevision:0;

export function teamDefs(slot){
  return activeTeamIds(slot).map(id=>({
    id,
    name:slot?.teamMeta?.[id]?.name??slot?.teamNames?.[id]??id,
    colour:slot?.teamMeta?.[id]?.colour??DEFAULT_TEAM_COLOURS[id],
  }));
}
export const teamNameOf=(slot,id)=>teamDefs({...slot,teamCount:6}).find(def=>def.id===id)?.name??id;

const fold=value=>String(value??'').normalize('NFKD').replace(/[̀-ͯ]/g,'').replace(/\s+/g,' ').trim().toLocaleLowerCase();
export const normaliseTeamName=value=>String(value??'').normalize('NFKC').replace(/\s+/g,' ').trim();

export function validateTeamName(value,slot,id){
  const name=normaliseTeamName(value);
  if(!name)return {ok:false,error:'Enter a team name.'};
  if(name.length>TEAM_NAME_LIMIT)return {ok:false,error:'Use '+TEAM_NAME_LIMIT+' characters or fewer.'};
  if(teamDefs(slot).some(def=>def.id!==id&&fold(def.name)===fold(name)))return {ok:false,error:'Choose a unique team name.'};
  return {ok:true,value:name};
}

const rgb=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
const lin=c=>{c/=255;return c<=0.03928?c/12.92:((c+0.055)/1.055)**2.4};
const luminance=hex=>{const [r,g,b]=rgb(hex).map(lin);return 0.2126*r+0.7152*g+0.0722*b};
export const contrastRatio=(a,b)=>{const [x,y]=[luminance(a),luminance(b)].sort((p,q)=>q-p);return (x+0.05)/(y+0.05)};
export const colourDistance=(a,b)=>Math.hypot(...rgb(a).map((v,i)=>v-rgb(b)[i]));
export const TEAM_CANVAS='#101720';

export function validateTeamColour(value,slot,id){
  const text=String(value??'').trim();
  const colour=/^#?[0-9a-f]{6}$/i.test(text)?'#'+text.replace('#','').toUpperCase():null;
  if(!colour)return {ok:false,error:'Enter a colour as #RRGGBB.',warnings:[]};
  const warnings=[];
  const similar=teamDefs(slot).find(def=>def.id!==id&&colourDistance(def.colour,colour)<60);
  if(similar)warnings.push('Similar to '+similar.name+'. Players may confuse the two.');
  if(contrastRatio(colour,TEAM_CANVAS)<3)warnings.push('Low contrast on the dark background.');
  return {ok:true,value:colour,warnings};
}

// --- operations -----------------------------------------------------------------------------------------------
const clone=value=>value==null?value:JSON.parse(JSON.stringify(value));
const isCombatant=(slot,id)=>isParticipant(slot.registrations?.[id])&&slot.registrations[id]==='join';

// Compares two plan snapshots on the allocation fields and records exactly what moved.
function diff(before,after){
  const changes={};
  for(const field of FIELDS){
    const a=before[field]??{},b=after[field]??{};
    for(const key of new Set([...Object.keys(a),...Object.keys(b)])){
      if(JSON.stringify(a[key]??null)===JSON.stringify(b[key]??null))continue;
      (changes[field]??={})[key]=[a[key]??null,b[key]??null];
    }
  }
  if(before.teamCount!==after.teamCount)changes.teamCount={_:[before.teamCount??null,after.teamCount??null]};
  return changes;
}

function commit(slot,draft,{id,type,label,now}){
  const names={...draft.teamNames};
  for(const [teamId,meta] of Object.entries(draft.teamMeta||{}))if(meta?.name)names[teamId]=meta.name;
  if(Object.keys(names).length)draft.teamNames=names;
  const changes=diff(slot,draft);
  if(!Object.keys(changes).length)return {status:'unchanged',slot};
  const rev=teamRevision(slot)+1;
  const entry={id,type,label,at:new Date(now).toISOString(),rev,changes};
  const next={...draft,teamRevision:rev,teamHistory:[...(slot.teamHistory||[]),entry].slice(-TEAM_HISTORY_LIMIT)};
  return {status:'applied',slot:next,entry};
}

const reject=(slot,reason,extra)=>({status:'rejected',reason,slot,...extra});
const fresh=slot=>({...slot,teams:{...slot.teams},assignments:{...slot.assignments},teamLeaders:{...slot.teamLeaders},
  teamLocks:{...slot.teamLocks},manualTeams:{...slot.manualTeams},teamMeta:{...slot.teamMeta},teamVacancies:{...slot.teamVacancies}});
const dropEmpty=draft=>{for(const f of ['teamLeaders','teamLocks','manualTeams','teamMeta','teamVacancies'])if(!Object.keys(draft[f]||{}).length)delete draft[f];return draft};
const leaderOf=(slot,playerId)=>Object.entries(slot.teamLeaders||{}).find(([,leader])=>leader===playerId)?.[0];

function placeInBuilding(draft,playerId,team,buildings){
  const allowed=buildings?.[team];
  if(!allowed){return}                                   // no building model (Canyon): nothing to carry
  if(!allowed.includes(draft.assignments[playerId]))delete draft.assignments[playerId];
}

function moveOne(draft,slot,playerId,to,{resolveLeader,buildings}){
  const ids=activeTeamIds(slot);
  if(!ids.includes(to))return 'invalid-team';
  if(!isCombatant(slot,playerId))return 'not-a-combatant';
  if(slot.teamLocks?.[playerId])return 'locked';
  if(slot.teams?.[playerId]===to)return 'same-team';
  const led=leaderOf(slot,playerId);
  if(led){
    if(resolveLeader!=='clear')return 'leader-needs-resolution';
    delete draft.teamLeaders[led];
  }
  draft.teams[playerId]=to;
  draft.manualTeams[playerId]=true;
  placeInBuilding(draft,playerId,to,buildings);
  return null;
}

export function applyTeamOp(slot,op,ctx={}){
 const {group}=components(participants(slot),ctx.prefs)
 const members=id=>group.get(String(id))||[id]
 const blocked=()=>reject(slot,'relationship',{message:'Check relationships, locks and team sizes.'})
 if(op?.type==='move'&&members(op.playerId).length>1)op={...op,type:'bulk-move',playerIds:members(op.playerId)}
 if(op?.type==='bulk-move'){
  const playerIds=[...new Set((op.playerIds||[]).flatMap(members))]
  if(playerIds.some(i=>slot.teamLocks?.[i]&&slot.teams?.[i]!==op.to))return reject(slot,'locked')
  op={...op,playerIds}
 }
 const r=perform(slot,op,{...ctx,members})
 if(r.status==='applied'&&JSON.stringify(slot.teams)!==JSON.stringify(r.slot.teams)){
  if(conflicts(r.slot,ctx.prefs).length||Object.keys(slot.teamLocks||{}).some(i=>slot.teamLocks[i]&&slot.teams?.[i]!==r.slot.teams?.[i]))return blocked()
  if(Object.entries(r.slot.teamCaps||{}).some(([t,n])=>Object.values(r.slot.teams||{}).filter(x=>x===t).length>n))return blocked()
 }
 return r
}
function perform(slot,op,ctx){
  const now=ctx.now??Date.now();
  if(!op||!OP_ID.test(op.id||''))return reject(slot,'invalid-operation');
  if((slot.teamHistory||[]).some(entry=>entry.id===op.id))return {status:'duplicate',slot};
  const current=teamRevision(slot);
  if(op.type!=='undo'&&op.type!=='identity'&&op.type!=='reset-identity'&&op.expectedRevision!==undefined&&op.expectedRevision!==current)
    return reject(slot,'stale-revision',{current});
  const draft=fresh(slot);
  const done=label=>{
    if(['move','bulk-move'].includes(op.type)&&op.building&&ctx.buildings?.[op.to]?.includes(op.building)&&draft.teams[op.playerId]===op.to)draft.assignments[op.playerId]=op.building
    return commit(slot,dropEmpty(draft),{id:op.id,type:op.type,label,now})
  }
  switch(op.type){
    case 'setup':{
      if(!Array.isArray(op.items)||op.items.length!==activeTeamIds(slot).length)return reject(slot,'invalid-team')
      draft.teamMeta={};if(op.reset)draft.teamNames={}
      for(const [i,id] of activeTeamIds(slot).entries()){
        const item=op.items[i]
        if(item?.id!==id||!validateTeamColour(item.colour,slot,id).ok||!item.name?.trim()||item.name.length>TEAM_NAME_LIMIT)return reject(slot,'invalid-operation')
        if(!op.reset)draft.teamMeta[id]={name:item.name,colour:item.colour,role:item.role||'standard'}
        else if(slot.teamMeta?.[id]?.role)draft.teamMeta[id]={role:slot.teamMeta[id].role}
      }
      for(const {id,name} of teamDefs(draft)){
        const valid=validateTeamName(name,draft,id)
        if(!valid.ok)return reject(slot,'invalid-name',{message:valid.error})
      }
      return done('Team appearance updated');
    }
    case 'identity':{
      if(!activeTeamIds(slot).includes(op.team))return reject(slot,'invalid-team');
      const meta={...draft.teamMeta?.[op.team]};if(op.role)meta.role=op.role;
      if(op.name!==undefined){const v=validateTeamName(op.name,slot,op.team);if(!v.ok)return reject(slot,'invalid-name',{message:v.error});meta.name=v.value}
      if(op.colour!==undefined){const v=validateTeamColour(op.colour,slot,op.team);if(!v.ok)return reject(slot,'invalid-colour',{message:v.error});meta.colour=v.value}
      draft.teamMeta[op.team]=meta;
      return done('Team updated');
    }
    case 'reset-identity':{
      if(!activeTeamIds(slot).includes(op.team))return reject(slot,'invalid-team');
      const role=draft.teamMeta[op.team]?.role;delete draft.teamMeta[op.team];if(role)draft.teamMeta[op.team]={role};
      if(draft.teamNames){draft.teamNames={...draft.teamNames};delete draft.teamNames[op.team]}
      return done('Team name and colour reset');
    }
    case 'move':{
      const reason=moveOne(draft,slot,op.playerId,op.to,{resolveLeader:op.resolveLeader,buildings:ctx.buildings});
      return reason?reject(slot,reason):done('Player moved');
    }
    case 'bulk-move':{
      const ids=[...new Set(op.playerIds||[])];
      if(!ids.length)return reject(slot,'nothing-selected');
      const skipped=[];
      for(const id of ids){
        const reason=moveOne(draft,slot,id,op.to,{resolveLeader:op.resolveLeader,buildings:ctx.buildings});
        if(reason&&reason!=='same-team')skipped.push({id,reason});
      }
      if(skipped.length&&ctx.prefs)return reject(slot,skipped[0].reason,{skipped})
      const result=done('Players moved');
      return result.status==='unchanged'?reject(slot,skipped[0]?.reason||'same-team',{skipped}):{...result,skipped};
    }
    case 'swap':{
      const [a,b]=[op.a,op.b];
      if(!a||!b||a===b||!isCombatant(slot,a)||!isCombatant(slot,b))return reject(slot,'not-a-combatant');
      if(slot.teamLocks?.[a]||slot.teamLocks?.[b])return reject(slot,'locked');
      const ta=slot.teams?.[a],tb=slot.teams?.[b];
      if(!ta||!tb||ta===tb)return reject(slot,'same-team');
      for(const [player,team] of [[a,ta],[b,tb]])if(slot.teamLeaders?.[team]===player){
        if(op.resolveLeader!=='clear')return reject(slot,'leader-needs-resolution');
        delete draft.teamLeaders[team];
      }
      for(const [source,to] of [[a,tb],[b,ta]])for(const id of ctx.members(source)){
        if(id===source)continue
        const reason=moveOne(draft,slot,id,to,{resolveLeader:op.resolveLeader,buildings:ctx.buildings})
        if(reason&&reason!=='same-team')return reject(slot,reason)
      }
      draft.teams[a]=tb;draft.teams[b]=ta;draft.manualTeams[a]=draft.manualTeams[b]=true;
      placeInBuilding(draft,a,tb,ctx.buildings);placeInBuilding(draft,b,ta,ctx.buildings);
      return done('Players swapped');
    }
    case 'swap-teams':{
      const ids=activeTeamIds(slot);
      if(!ids.includes(op.a)||!ids.includes(op.b)||op.a===op.b)return reject(slot,'invalid-team');
      const locked=Object.keys(slot.teams||{}).filter(id=>slot.teamLocks?.[id]&&[op.a,op.b].includes(slot.teams[id]));
      if(locked.length)return reject(slot,'locked',{ids:locked});
      for(const [id,team] of Object.entries(slot.teams||{})){
        if(team===op.a)draft.teams[id]=op.b;else if(team===op.b)draft.teams[id]=op.a;else continue;
        placeInBuilding(draft,id,draft.teams[id],ctx.buildings);
      }
      const [la,lb]=[slot.teamLeaders?.[op.a],slot.teamLeaders?.[op.b]];
      delete draft.teamLeaders[op.a];delete draft.teamLeaders[op.b];
      if(la)draft.teamLeaders[op.b]=la;if(lb)draft.teamLeaders[op.a]=lb;
      return done('Teams swapped');
    }
    case 'review-vacancies':{
      const ids=(op.ids||Object.keys(slot.teamVacancies||{})).filter(id=>slot.teamVacancies?.[id]);
      if(!ids.length)return reject(slot,'nothing-selected');
      for(const id of ids)delete draft.teamVacancies[id];
      return done('Registration changes reviewed');
    }
    case 'review-power':{
      if(!slot.powerReview)return reject(slot,'nothing-selected');
      // A review marker is not a team change: no revision bump or history entry, so it never makes other organisers' plans stale.
      const {powerReview:_reviewed,...rest}=slot;
      return {status:'applied',slot:dropEmpty({...fresh(rest)})};
    }
    case 'lock':{
      const ids=[...new Set(op.playerIds||[])].filter(id=>slot.teams?.[id]);
      if(!ids.length)return reject(slot,'nothing-selected');
      for(const id of ids){if(op.locked)draft.teamLocks[id]=true;else delete draft.teamLocks[id]}
      return done(op.locked?'Assignment locked':'Assignment unlocked');
    }
    case 'leader':{
      if(!activeTeamIds(slot).includes(op.team))return reject(slot,'invalid-team');
      if(op.playerId===null){delete draft.teamLeaders[op.team];return done('Team leader cleared')}
      if(slot.teams?.[op.playerId]!==op.team||!isCombatant(slot,op.playerId))return reject(slot,'not-on-team');
      const other=leaderOf(slot,op.playerId);
      if(other&&other!==op.team)delete draft.teamLeaders[other];
      draft.teamLeaders[op.team]=op.playerId;
      return done('Team leader changed');
    }
    case 'resize':{
      const count=op.count;
      if(![2,3,4,5,6].includes(count))return reject(slot,'invalid-count');
      const keep=new Set(TEAM_NAMES.slice(0,count));
      const removed=[];
      for(const [id,team] of Object.entries(slot.teams||{})){
        if(keep.has(team))continue;
        if(slot.teamLocks?.[id]&&!op.releaseLocks)return reject(slot,'locked-on-removed-team',{ids:[id]});
        removed.push(id);delete draft.teams[id];delete draft.assignments[id];delete draft.manualTeams[id];delete draft.teamLocks[id];
      }
      for(const team of Object.keys(slot.teamLeaders||{}))if(!keep.has(team))delete draft.teamLeaders[team];
      draft.teamCount=count;
      const result=done('Team count changed');
      return result.status==='unchanged'?result:{...result,unassigned:removed};
    }
    case 'apply-balance':{
      if(!op.result||typeof op.result!=='object')return reject(slot,'invalid-operation');
      const r=op.result;
      if(r.baseRevision!==current)return reject(slot,'stale-preview',{current});
      const allowed=TEAM_NAMES.slice(0,[2,3,4,5,6].includes(r.teamCount)?r.teamCount:slot.teamCount);
      const plainMap=v=>v&&typeof v==='object'&&!Array.isArray(v);
      if(!plainMap(r.teams)||!plainMap(r.assignments)||!plainMap(r.teamLeaders))return reject(slot,'invalid-operation');
      if(Object.entries(r.teams).some(([id,team])=>!isCombatant(slot,id)||!allowed.includes(team)))return reject(slot,'invalid-operation');
      if(Object.keys(slot.teamLocks||{}).some(id=>slot.teams?.[id]&&r.teams[id]!==slot.teams[id]))return reject(slot,'locked');
      if(Object.entries(r.teamLeaders).some(([team,id])=>r.teams[id]!==team))return reject(slot,'invalid-operation');
      for(const id of Object.keys(slot.teams||{}))if(isCombatant(slot,id)&&!(id in r.teams))return reject(slot,'stale-preview',{current});
      draft.teams={...r.teams};draft.assignments={...r.assignments};draft.teamLeaders={...r.teamLeaders};
      if(r.caps!==undefined)draft.teamCaps=r.caps||{};if(r.appearance&&!Object.keys(slot.teams||{}).length)draft.teamMeta=r.appearance;
      if(r.teamCount)draft.teamCount=r.teamCount;
      return done('Teams applied');
    }
    case 'undo':return undoOp(slot,op,now);
    default:return reject(slot,'invalid-operation');
  }
}

// Reverses one history entry key by key. A key somebody changed afterwards is left alone and reported.
function undoOp(slot,op,now){
  const entry=(slot.teamHistory||[]).find(item=>item.id===op.target);
  if(!entry)return reject(slot,'not-found');
  if(entry.undone)return reject(slot,'already-undone');
  const draft=fresh(slot);
  const kept=[];let reverted=0;
  const PLAYER_FIELDS=['teams','assignments','teamLocks','manualTeams'];
  // A player's keys are reverted together or not at all, so a later move is never half-undone.
  const blocked=new Set();
  for(const [field,keys] of Object.entries(entry.changes)){
    if(field==='teamCount')continue;
    for(const [key,[,after]] of Object.entries(keys))
      if(JSON.stringify(draft[field]?.[key]??null)!==JSON.stringify(after))blocked.add(PLAYER_FIELDS.includes(field)?'p:'+key:field+':'+key);
  }
  for(const [field,keys] of Object.entries(entry.changes)){
    if(field==='teamCount'){
      const [before,after]=keys._;
      if(draft.teamCount===after){draft.teamCount=before;reverted++}else kept.push({field,key:'teamCount'});
      continue;
    }
    for(const [key,[before]] of Object.entries(keys)){
      if(blocked.has(PLAYER_FIELDS.includes(field)?'p:'+key:field+':'+key)){kept.push({field,key});continue}
      draft[field]={...draft[field]};
      if(before===null)delete draft[field][key];else draft[field][key]=before;
      reverted++;
    }
  }
  if(!reverted)return reject(slot,'changed-since',{kept});
  // Never restore a leader/lock/assignment for a player who is no longer assigned to a team.
  for(const f of ['teamLocks','manualTeams','assignments'])for(const id of Object.keys(draft[f]||{}))if(!draft.teams[id]){draft[f]={...draft[f]};delete draft[f][id]}
  for(const [team,leader] of Object.entries(draft.teamLeaders||{}))if(draft.teams[leader]!==team){draft.teamLeaders={...draft.teamLeaders};delete draft.teamLeaders[team]}
  const marked=(slot.teamHistory||[]).map(item=>item.id===entry.id?{...item,undone:true}:item);
  const result=commit({...slot,teamHistory:marked},dropEmpty(draft),{id:op.id,type:'undo',label:'Undid: '+entry.label,now});
  return result.status==='applied'?{...result,kept}:reject(slot,'changed-since',{kept});
}

export const lastUndoable=slot=>[...(slot.teamHistory||[])].reverse().find(entry=>entry.type!=='undo'&&!entry.undone)||null;

// --- balance --------------------------------------------------------------------------------------------------
// settings: {mode:'even'|'custom'|'manual', count, weights:{team:number}, sizes:{team:number}|null, leaderIds}
export function balancePreview(slot,players,settings,{buildings}={}){
  const count=settings.count??slot.teamCount??4;
  const ids=TEAM_NAMES.slice(0,count);
  const combatants=players.filter(p=>isCombatant(slot,p.id));
  const base=teamRevision(slot);
  const power=p=>p.hasPower?p.power:null;
  const infeasible=[];
  if(![2,3,4,5,6].includes(count))infeasible.push('Choose between 3 and 6 teams where event rules allow, or 2 for small events.');
  if(combatants.length<count)infeasible.push('Add at least '+count+' combatants to fill '+count+' teams.');
  const leaderIds=(settings.leaderIds??Object.values(slot.teamLeaders||{})).filter(id=>combatants.some(p=>p.id===id));
  if(leaderIds.length>count)infeasible.push('There are more leaders than teams.');
  const pinned=new Set(Object.keys(slot.teams||{}).filter(id=>settings.onlyUnassigned||slot.teamLocks?.[id]||slot.manualTeams?.[id]||leaderIds.includes(id)));
  const mode=settings.mode||'even';
  if(mode==='manual')return {mode,baseRevision:base,infeasible:[],noChange:true,changed:[],before:totals(slot,players,ids,slot.teams),after:totals(slot,players,ids,slot.teams),unassigned:unassigned(slot,combatants),missingPower:combatants.filter(p=>power(p)===null).length,result:null};
  const raw=ids.map(id=>mode==='custom'?Number(settings.weights?.[id]):Number(settings.weights?.[id]??1));
  if(raw.some(w=>!Number.isFinite(w)||!(w>0)))infeasible.push('Every team weight must be greater than zero.');
  const sum=raw.reduce((a,b)=>a+b,0)||1;
  const shares=Object.fromEntries(ids.map((id,i)=>[id,raw[i]/sum]));
  let caps=null;
  if(settings.sizes){
    caps=Object.fromEntries(ids.map(id=>[id,Number(settings.sizes[id])]));
    if(Object.values(caps).some(n=>!Number.isInteger(n)||n<0))infeasible.push('Team sizes must be whole numbers.');
    else if(Object.values(caps).reduce((a,b)=>a+b,0)!==combatants.length)infeasible.push('Team sizes add up to '+Object.values(caps).reduce((a,b)=>a+b,0)+', but there are '+combatants.length+' combatants.');
  }
  const fixed={};
  for(const id of pinned){const team=slot.teams?.[id];if(!combatants.some(p=>p.id===id))continue;if(!ids.includes(team)){infeasible.push('A locked or leader player is on a team that would be removed.');break}fixed[id]=team}
  const fixedCounts=Object.fromEntries(ids.map(id=>[id,Object.values(fixed).filter(t=>t===id).length]));
  if(caps)for(const id of ids)if(fixedCounts[id]>caps[id])infeasible.push('Locked players exceed the size set for '+teamNameOf(slot,id)+'.');
  const unplaced=leaderIds.filter(id=>!fixed[id]);
  const seat=[];
  if(!infeasible.length){
    for(const id of leaderIds){const team=fixed[id];if(team){if(seat.includes(team)){infeasible.push('Two leaders already share a team.');break}seat.push(team)}}
  }
  if(infeasible.length)return {mode,baseRevision:base,infeasible,changed:[],before:totals(slot,players,ids,slot.teams),after:null,unassigned:unassigned(slot,combatants),missingPower:combatants.filter(p=>power(p)===null).length,result:null};
  const teams={...fixed},leaders={};
  if(settings.prefs){
    // Foundry programme: constraint-first allocator (benchmarked against relationships.solve on identical fixtures;
    // see docs/foundry-programme/benchmark-results.json). Caps are exact sizes; shares become relative weights.
    const solution=solveConstrained({players:combatants,prefs:settings.prefs,ids,fixed,leaderIds,caps,shares})
    if(solution.error)return {mode,baseRevision:base,infeasible:[solution.error],changed:[],before:totals(slot,players,ids,slot.teams),after:null,result:null,unassigned:[],missingPower:0}
    Object.assign(teams,solution.teams);Object.assign(leaders,solution.leaders)
  }else{
  for(const id of leaderIds)if(fixed[id])leaders[fixed[id]]=id;
  const load=Object.fromEntries(ids.map(id=>[id,0])),size={...fixedCounts};
  for(const id of Object.keys(fixed)){const p=combatants.find(x=>x.id===id);load[fixed[id]]+=power(p)??0}
  const place=(p,team)=>{teams[p.id]=team;load[team]+=power(p)??0;size[team]++};
  for(const id of unplaced){const team=ids.find(t=>!leaders[t]&&(!caps||size[t]<caps[t]));if(!team){infeasible.push('There is no free team for every leader.');break}leaders[team]=id;place(combatants.find(p=>p.id===id),team)}
  if(infeasible.length)return {mode,baseRevision:base,infeasible,changed:[],before:totals(slot,players,ids,slot.teams),after:null,unassigned:unassigned(slot,combatants),missingPower:0,result:null};
  const free=combatants.filter(p=>!teams[p.id]);
  const withPower=free.filter(p=>power(p)!==null).sort((a,b)=>power(b)-power(a)||String(a.id).localeCompare(String(b.id)));
  const without=free.filter(p=>power(p)===null).sort((a,b)=>String(a.id).localeCompare(String(b.id)));
  const total=combatants.reduce((s,p)=>s+(power(p)??0),0);
  const open=team=>!caps||size[team]<caps[team];
  for(const p of withPower){
    const choices=ids.filter(open);
    choices.sort((a,b)=>(load[a]/shares[a])-(load[b]/shares[b])||(size[a]/shares[a])-(size[b]/shares[b])||ids.indexOf(a)-ids.indexOf(b));
    place(p,choices[0]);
  }
  for(const p of without){
    const choices=ids.filter(open);
    choices.sort((a,b)=>(size[a]/shares[a])-(size[b]/shares[b])||ids.indexOf(a)-ids.indexOf(b));
    place(p,choices[0]);
  }
  void total;
  // Improvement pass: swap two unpinned players when it brings both teams closer to their weighted share.
  const movable=combatants.filter(p=>!pinned.has(p.id)&&!unplaced.includes(p.id)&&power(p)!==null);
  const gap=()=>ids.reduce((s,id)=>s+Math.abs(load[id]/shares[id]-total),0);
  for(let pass=0;pass<8;pass++){
    let better=false;
    for(const a of movable)for(const b of movable){
      if(teams[a.id]===teams[b.id]||power(a)<=power(b))continue;
      const ta=teams[a.id],tb=teams[b.id],before=gap();
      load[ta]+=power(b)-power(a);load[tb]+=power(a)-power(b);
      if(gap()<before-1e-9){teams[a.id]=tb;teams[b.id]=ta;better=true}else{load[ta]-=power(b)-power(a);load[tb]-=power(a)-power(b)}
    }
    if(!better)break;
  }
  }
  const assignments={...slot.assignments};
  for(const [id,team] of Object.entries(teams)){
    if(buildings?.[team]&&slot.teams?.[id]!==team&&!buildings[team].includes(assignments[id]))delete assignments[id];
    if(slot.teams?.[id]===team&&buildings?.[team]&&!buildings[team].includes(assignments[id]))delete assignments[id];
  }
  for(const id of Object.keys(assignments))if(!teams[id])delete assignments[id];
  // Players on the team list who are no longer combatants stay as they are; the result covers combatants only.
  const changed=combatants.filter(p=>slot.teams?.[p.id]!==teams[p.id]).map(p=>({id:p.id,from:slot.teams?.[p.id]??null,to:teams[p.id]}));
  const unmet=[];
  return {mode,baseRevision:base,infeasible:[],changed,before:totals(slot,players,ids,slot.teams),after:totals(slot,players,ids,teams),
    unassigned:unassigned(slot,combatants),missingPower:combatants.filter(p=>power(p)===null).length,unmet,
    result:{caps:settings.sizes||{},baseRevision:base,teamCount:count,teams:{...Object.fromEntries(Object.entries(slot.teams||{}).filter(([id])=>!combatants.some(p=>p.id===id)&&ids.includes(slot.teams[id]))),...teams},assignments,teamLeaders:leaders}};
}

function unassigned(slot,combatants){return combatants.filter(p=>!slot.teams?.[p.id]).map(p=>p.id)}
function totals(slot,players,ids,teams){
  const out=Object.fromEntries(ids.map(id=>[id,{count:0,power:0,missing:0}]));
  const seen=new Set();   // a player is counted once, however many times a list repeats them
  for(const p of players){const team=teams?.[p.id];if(seen.has(p.id)||!out[team]||!isCombatant(slot,p.id))continue;seen.add(p.id);out[team].count++;if(p.hasPower&&Number.isFinite(p.power))out[team].power+=p.power;else out[team].missing++}
  return out;
}
export const teamTotals=(slot,players)=>totals(slot,players,activeTeamIds(slot),slot.teams);

// --- projections ----------------------------------------------------------------------------------------------
// What a move or swap would do, computed on exact stored power before anything is applied. `moves` is {playerId: team}.
export function projectAssignments(slot,players,moves){
  const ids=activeTeamIds(slot);
  const teams={...slot.teams,...moves};
  const touched=[...new Set(Object.entries(moves).flatMap(([id,to])=>[slot.teams?.[id],to]).filter(Boolean))].filter(team=>ids.includes(team));
  const leaders=Object.keys(moves).filter(id=>{const led=leaderOf(slot,id);return led&&led!==moves[id]}).map(id=>({id,team:leaderOf(slot,id)}));
  return {before:totals(slot,players,ids,slot.teams),after:totals(slot,players,ids,teams),teams:touched,leaders};
}

// Extra facts for a rebalancing preview: who is protected, which building responsibilities move, count changes.
export function previewImpact(slot,preview){
  const result=preview?.result;
  if(!result)return {protectedPlayers:0,protectedLeaders:0,buildingChanges:0,countChanges:[],teamsAffected:[]};
  const combatant=id=>isCombatant(slot,id)&&slot.teams?.[id];
  const locked=Object.keys(slot.teamLocks||{}).filter(combatant);
  const leaders=Object.values(slot.teamLeaders||{}).filter(combatant);
  const buildingChanges=Object.keys(slot.assignments||{}).filter(id=>slot.teams?.[id]&&slot.assignments[id]!==result.assignments?.[id]&&(result.teams[id]!==slot.teams[id]||!result.assignments?.[id])).length;
  const ids=Object.keys(preview.after||{});
  const countChanges=ids.filter(id=>(preview.before?.[id]?.count??0)!==(preview.after[id]?.count??0)).map(id=>({team:id,from:preview.before?.[id]?.count??0,to:preview.after[id].count}));
  const teamsAffected=[...new Set((preview.changed||[]).flatMap(change=>[change.from,change.to]).filter(Boolean))];
  return {protectedPlayers:locked.length,protectedLeaders:leaders.length,buildingChanges,countChanges,teamsAffected};
}

// Changes when the set of registered combatants changes. A preview made before that is out of date.
export const combatantFingerprint=slot=>Object.keys(slot?.registrations||{}).filter(id=>slot.registrations[id]==='join').sort().join('|');

// --- registration changes, readiness, announcements ----------------------------------------------------------
export function registrationChanges(slot,players){
  const joined=new Set(Object.keys(slot.registrations||{}).filter(id=>slot.registrations[id]==='join'));
  const named=id=>players.find(p=>p.id===id)?.name||id;
  const withdrawals=[];
  for(const [id,v] of Object.entries(slot.teamVacancies||{}))if(!joined.has(id))withdrawals.push({id,name:named(id),team:v.team,wasLeader:v.leader?v.team:null,building:v.building||null});
  for(const id of Object.keys(slot.teams||{}))if(!joined.has(id)&&!slot.teamVacancies?.[id])withdrawals.push({id,name:named(id),team:slot.teams[id],wasLeader:leaderOf(slot,id)||null,building:slot.assignments?.[id]||null});
  const newcomers=[...joined].filter(id=>!slot.teams?.[id]).map(id=>({id,name:named(id)}));
  const substitutes=Object.keys(slot.registrations||{}).filter(id=>slot.registrations[id]==='sub').map(id=>({id,name:named(id)}));
  return {withdrawals,newcomers,substitutes,total:withdrawals.length+newcomers.length};
}

export function planReadiness(slot,players,{foundry=true,start=null}={}){
  const blockers=[],warnings=[];
  const joined=Object.keys(slot.registrations||{}).filter(id=>slot.registrations[id]==='join');
  if(!joined.length)blockers.push('Register combatants before sharing a plan.');
  const open=joined.filter(id=>!slot.teams?.[id]);
  if(open.length)blockers.push(open.length+' registered '+(open.length===1?'player has':'players have')+' no team.');
  const stale=Object.keys(slot.teams||{}).filter(id=>!joined.includes(id));
  if(stale.length)blockers.push(stale.length+' assigned '+(stale.length===1?'player is':'players are')+' no longer registered.');
  if(foundry){
    const noBuilding=joined.filter(id=>slot.teams?.[id]&&!slot.assignments?.[id]);
    if(noBuilding.length)blockers.push(noBuilding.length+' '+(noBuilding.length===1?'player has':'players have')+' no building.');
  }
  const missing=joined.filter(id=>!(slot.powerByPlayer?.[id]!=null)&&!players.find(p=>p.id===id)?.hasPower);
  if(missing.length)warnings.push(missing.length+' '+(missing.length===1?'player has':'players have')+' no power recorded.');
  const leaderless=activeTeamIds(slot).filter(team=>Object.values(slot.teams||{}).includes(team)&&!slot.teamLeaders?.[team]);
  if(leaderless.length)warnings.push(leaderless.length+' '+(leaderless.length===1?'team has':'teams have')+' no leader.');
  if(!start)warnings.push('Set the battle time so players see when to be ready.');
  if(Object.keys(slot.review||{}).length)warnings.push(Object.keys(slot.review).length+' players still need review.');
  return {blockers,warnings,ready:!blockers.length};
}

export function planFingerprint(slot){
  const defs=teamDefs(slot).map(d=>d.id+':'+d.name+':'+d.colour).join('|');
  // Battle time and building responsibilities change the announcement too, so they make it outdated.
  return teamRevision(slot)+'#'+defs+'#'+(slot?.date||'')+' '+(slot?.time||'')+'#'+Object.keys(slot?.assignments||{}).sort().map(id=>id+'='+slot.assignments[id]).join(',');
}

export function announcement(slot,players,{style='compact',title='Battle plan',buildings,start=null}={}){
  const defs=teamDefs(slot);
  const name=id=>players.find(p=>p.id===id)?.name||id;
  const lines=[title];
  const when=Date.parse(start||'');
  if(Number.isFinite(when))lines.push('Battle time: '+new Date(when).toISOString().slice(0,16).replace('T',' ')+' UTC');
  for(const def of defs){
    const members=Object.keys(slot.teams||{}).filter(id=>slot.teams[id]===def.id).map(name).sort((a,b)=>a.localeCompare(b));
    const leader=slot.teamLeaders?.[def.id];
    lines.push('',def.name+' ('+members.length+')'+(leader?' – leader: '+name(leader):''));
    if(style==='detailed'){
      const byBuilding=new Map();
      for(const id of Object.keys(slot.teams||{}).filter(id=>slot.teams[id]===def.id)){
        const b=slot.assignments?.[id]||'Unassigned';byBuilding.set(b,[...(byBuilding.get(b)||[]),name(id)]);
      }
      for(const [b,list] of byBuilding)lines.push('• '+b+': '+list.sort((x,y)=>x.localeCompare(y)).join(', '));
    }else lines.push(members.join(', ')||'No players yet');
  }
  void buildings;
  return {text:lines.join('\n'),fingerprint:planFingerprint(slot)};
}

// Host entry point: applies one operation to one slot of a workspace and says what happened.
export function runTeamOp(workspace,{kind,alliance,legion,expectedOccurrenceId,teamOp,buildings},now=Date.now()){
  const slot=plannerSlot(workspace?.foundry,kind,alliance,legion);
  if(expectedOccurrenceId&&slot.occurrenceId!==expectedOccurrenceId)return {status:'rejected',reason:'event-changed',workspace};
  const safeBuildings=buildings&&typeof buildings==='object'?Object.fromEntries(Object.entries(buildings).filter(([team,list])=>TEAM_NAMES.includes(team)&&Array.isArray(list)).map(([team,list])=>[team,list.filter(x=>typeof x==='string').slice(0,12)])):undefined;
  const result=applyTeamOp(slot,teamOp,{prefs:workspace.talTeamPreferences,now,buildings:safeBuildings});
  if(result.status!=='applied')return {...result,workspace};
  const {slot:next,...rest}=result;
  return {...rest,status:'applied',workspace:{...workspace,foundry:{...workspace.foundry,eventPlans:{...workspace.foundry?.eventPlans,[plannerKey(kind,alliance,legion)]:next}}}};
}

// Builds the same preview shape from a result computed elsewhere (the preference-aware even balancer).
export function previewFromResult(slot,players,{count,teams,leaders,assignments,mode='even'}){
  const ids=TEAM_NAMES.slice(0,count);
  const combatants=players.filter(p=>isCombatant(slot,p.id));
  const base=teamRevision(slot);
  const changed=combatants.filter(p=>slot.teams?.[p.id]!==teams[p.id]).map(p=>({id:p.id,from:slot.teams?.[p.id]??null,to:teams[p.id]??null}));
  return {mode,baseRevision:base,infeasible:[],changed,before:totals(slot,players,ids,slot.teams),after:totals(slot,players,ids,teams),
    unassigned:combatants.filter(p=>!teams[p.id]).map(p=>p.id),missingPower:combatants.filter(p=>!p.hasPower).length,
    result:{baseRevision:base,teamCount:count,teams:{...teams},assignments:{...assignments},teamLeaders:{...leaders}}};
}

// Soft constraints: preferred pairings or groups that end up on different teams.
export function unmetPairs(teams,preferences){
  const groups=[...(preferences?.pairs??[]),...(preferences?.groups??[]).map(g=>g.memberIds)].filter(Array.isArray).map(g=>g.map(String));
  let count=0;
  for(const group of groups){const placed=group.map(id=>teams[id]).filter(Boolean);if(placed.length>1&&new Set(placed).size>1)count++}
  return count;
}
