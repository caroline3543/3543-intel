import './legionRoster.css';
import {balanceEventSquads} from './balanceEventSquads.js';
import {RosterScreenshotImport} from './RosterScreenshotImport.jsx';
import {foundryShareMessages,foundryMessageStats,FOUNDRY_DEFAULT_INSTRUCTIONS} from './foundryShare.js';
import {useMemo,useState,useRef,useEffect} from 'react';
import {PlayerAvatar} from '../../../src/components/players/PlayerAvatar.jsx';
import {playerAvatarUrl} from '../../../src/services/playerAvatarService.js';
import {playerSearchFields} from '../../../src/services/playerNames.js';
import {PlannerAttendance,PlannerSchedule} from './PlannerAttendance.jsx';
import {EVENT_NAMES,EVENT_LIMITS,REGISTRATION_ROLES,isParticipant,TEAM_NAMES,plannerAlliances,eventStart,recentNoShow,formatPlannerPower} from '../../../src/services/eventPlanner.js';
import {gameLanguageName,gameLanguageCode,recordedLanguageNames} from '../../../src/services/gameLanguageService.js';
const supportedLanguageCodes=new Set(['en','ko','zh-TW','zh-CN','tr','ar','ru','es','pl','uk','it','fr','ka','de','pt','ja']);
const languageOptions=['English','Korean','Traditional Chinese','Simplified Chinese','Turkish','Arabic','Russian','Spanish','Polish','Ukrainian','Italian','French','Georgian','German','Portuguese','Japanese'];
const languageAliases={kr:'ko',kor:'ko',eng:'en',tw:'zh-TW',cn:'zh-CN',ua:'uk',jp:'ja',geo:'ka'};
const resolveLanguage=value=>{const raw=String(value||'').trim();if(!raw)return null;const alias=languageAliases[raw.toLowerCase()];const names={'traditional chinese':'zh-TW','simplified chinese':'zh-CN',georgian:'ka'};return alias||names[raw.toLowerCase()]||gameLanguageCode(raw)};
const languageLabel=value=>gameLanguageName(value)||String(value||'');
const teamColors={Blue:'#397DB6',Yellow:'#D8A13C',Green:'#348D68',Pink:'#F05A9D',Purple:'#B28DEC',Teal:'#50B4BD'};
const standardBuildings={Blue:['Prototype Site I','Boiler Room'],Yellow:['Prototype Site II','Central Transit Station'],Green:['Repair Facility I','Repair Facility III'],Pink:['Repair Facility II','Repair Facility IV']};
const buildingsFor = count => ({...standardBuildings, Purple:allBuildings,Teal:allBuildings,
 ...(count===2?{Blue:[...standardBuildings.Blue,...standardBuildings.Green],Yellow:[...standardBuildings.Yellow,...standardBuildings.Pink]}:
 count===3?{Green:[...standardBuildings.Green,...standardBuildings.Pink]}:{})});
const allBuildings=Object.values(standardBuildings).flat();
const style={background:'#142438',border:'1px solid #30465a',borderRadius:16,padding:12,marginBottom:10};
const btn={border:'1px solid #40546a',borderRadius:12,background:'#21354b',color:'#e9f2fa',padding:'9px 12px',minHeight:40,fontWeight:650,cursor:'pointer'};
const name=p=>p.username||p.alias||p.name||String(p.fid||p.id);
const power=(p,kind)=>kind==='foundry'
 ?p.lastFoundryTroopPower??p.troopPower??p.lastTroopPower
 :p.lastCanyonClashTroopPower??p.lastCanyonTroopPower;
const alliance=p=>String(p.allianceTag||p.alliance||p.homeAlliance||p.alliance_name||'Unassigned').trim()||'Unassigned';
const rank=p=>{const r=String(p.allianceRank??'').toUpperCase();return /^R[1-5]$/.test(r)?r:'Unranked'};

const T10=[66,71,76,83,88,94,99,104,110,115,121],T11=[80,86,92,100,106,114,120,126,135,141,148];
const tierValue=raw=>{const x=String(raw||'').trim().toUpperCase();if(!x)return null;const fc=Number(x.match(/FC\s*(\d+)/)?.[1]||0);if(/T12|EXALTED/.test(x))return 96;if(/HELIOS|T11/.test(x))return T11[Math.min(fc,10)]??null;if(/FC\s*\d+|T10/.test(x))return T10[Math.min(fc,10)]??null;return ({7:28,8:38,9:50})[Number(x.match(/T\s*(\d+)/)?.[1]||0)]??null;};
const tierScore=p=>{const scores=['infantry','lancer','marksman'].map(k=>tierValue(p.troops?.[k]));return scores.every(x=>x!==null)?Math.round(scores.reduce((a,b)=>a+b,0)/3*10)/10:null;};
function NoShow(){return <small title="Missed their previous resolved event of this type" style={{display:'flex',alignItems:'center',gap:4,color:'#f0b1b8'}}>
 <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M12 21 4 13a5 5 0 0 1 7-7l1 1 1-1a5 5 0 0 1 7 7l-8 8ZM12 7l-2 5h4l-2 5"/></svg>
 Recent no-show</small>;}

function PlayerChips({languages=[],teammates=[]}){
 if(!languages.length&&!teammates.length)return null;
 return <div className="legion-player-chips">
   {languages.map(language=><span className="legion-chip" key={language}>{language}</span>)}
   {teammates.map((teammate,index)=><span className="legion-chip legion-friend-chip" key={index} aria-label={'Works well with '+teammate}>
     <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
       <circle cx="9" cy="7" r="3"/><path d="M3 20v-2a5 5 0 0 1 5-5h2a5 5 0 0 1 5 5v2M16 4a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 5v2"/>
     </svg>{teammate}</span>)}
 </div>;
}

function InlinePower({player,onSave,metric,onClose}){
 const [value,setValue]=useState(String(player.power??''));
 const [focused,setFocused]=useState(false);
 const [error,setError]=useState(false);
 const cancel=useRef(false);
 const latest=player.hasPower?String(player.power):'';
 const commit=()=>{
   setFocused(false);
   if(cancel.current){cancel.current=false;setError(false);onClose();return;}
   const raw=value.replace(/,/g,'').trim();
   if(!raw){onClose();return;}
   const number=Number(raw);
   if(!Number.isSafeInteger(number)||number<0){setError(true);return;}
   setError(false);
   if(!player.hasPower||number!==player.power)onSave(player.id,number);
   onClose();
 };
 return <div style={{width:112,maxWidth:"100%"}}>
  <input autoFocus id={'foundry-power-'+player.id} aria-label={metric+' for '+player.name} inputMode="numeric" type="text" value={focused?value:latest} onFocus={()=>{setValue(latest);setFocused(true)}} onChange={e=>{setValue(e.target.value);setError(false)}} onBlur={commit} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();if(e.key==='Escape'){cancel.current=true;setValue(latest);e.currentTarget.blur()}}} style={{width:'100%',boxSizing:'border-box',height:32,minHeight:32,padding:'4px 6px',fontSize:13,fontWeight:600,textAlign:'center',fontVariantNumeric:'tabular-nums',color:'#eef5fc',background:'#20344a',border:'1px solid '+(error?'#f1a9a9':'#496077'),borderRadius:999}} placeholder="0"/>
  {error&&<span role="alert" style={{fontSize:10,color:'#f1a9a9'}}>Whole number only</span>}
 </div>;
}
export function FoundryTab({players=[],attendancePlayers=players,attendanceRevision,kind='foundry',chosen,legion,changeSelection,sharedFoundry={},
  otherPlan,otherLegion,eventRegistrations,onChangeRoles,onRoleFeedback,onSaveScreenshotPowers,onRememberOcrAlias,screenshotStorage,onSaveFoundry,onSaveTroopPower,onAttendance,attendanceView,onAttendanceView,onNewEvent,onResetPlanner,teamworkPreferences={},onSaveTeamworkPreferences,onUpdatePlayerLanguage,onOpenPlayerProfile,extractionInstructions,onSaveExtractionInstructions}){
 const title=EVENT_NAMES[kind],isFoundry=kind==='foundry',metric=isFoundry?'Troop power':'Canyon Clash power';
 const limits=EVENT_LIMITS[kind];
 const colours=TEAM_NAMES.slice(0,sharedFoundry.teamCount||4);
 const buildings=buildingsFor(colours.length);
 const format=n=>formatPlannerPower(n,kind);
 const saved=sharedFoundry||{};
 const [view,setView]=useState(attendanceView?'attendance':'players'),[query,setQuery]=useState('');
 const [paste,setPaste]=useState(''),[showPaste,setShowPaste]=useState(false),[notice,setNotice]=useState(''),[selected,setSelected]=useState(null);
 const [undo,setUndo]=useState(null);
 const [plannerMenu,setPlannerMenu]=useState(false);
 const [rosterAction,setRosterAction]=useState('');
 const [swapOpen,setSwapOpen]=useState(false),[swapFrom,setSwapFrom]=useState(''),[swapTo,setSwapTo]=useState('');
 const teamRefs=useRef({});
 const jumpToTeam=c=>{setFocusTeam(c);teamRefs.current[c]?.scrollIntoView({behavior:'smooth',block:'start'});};
 const [focusTeam,setFocusTeam]=useState('Blue'),[moving,setMoving]=useState(null),[confirmGenerate,setConfirmGenerate]=useState(false);
 const [teamCount,setTeamCount]=useState(colours.length);
 const [leaderIds,setLeaderIds]=useState(()=>Object.values(sharedFoundry.teamLeaders??{}));
 const [preferencesEnabled,setPreferencesEnabled]=useState(true);
 const [addRole,setAddRole]=useState('join');
 const [managing,setManaging]=useState(null);
 const [resetScope,setResetScope]=useState('');
 const [participantsOnly,setParticipantsOnly]=useState(true),[rosterSearch,setRosterSearch]=useState('');
 const [powerOpen,setPowerOpen]=useState(false),[powerFilter,setPowerFilter]=useState('all'),[powerSearch,setPowerSearch]=useState(''),[powerDraft,setPowerDraft]=useState({});
 const [crossAlliance,setCrossAlliance]=useState(false),[draftMoves,setDraftMoves]=useState({});
 const [registrationStep,setRegistrationStep]=useState(0),[draftRoles,setDraftRoles]=useState({}),[draftPowers,setDraftPowers]=useState({}),[draftOriginal,setDraftOriginal]=useState({}),[draftError,setDraftError]=useState('');
 const [rosterSort,setRosterSort]=useState('rank'),[editingPower,setEditingPower]=useState(null),[confirmMove,setConfirmMove]=useState(null);
 const [roleFilter,setRoleFilter]=useState('all'),[bulkMode,setBulkMode]=useState(false),[bulkSelected,setBulkSelected]=useState([]),[rankExpanded,setRankExpanded]=useState({R5:true,R4:true,R3:true,R2:true,R1:true});
 const [editIds,setEditIds]=useState(null);
 const [bulkAction,setBulkAction]=useState(''),[bulkLanguage,setBulkLanguage]=useState(''),[bulkRelationshipMode,setBulkRelationshipMode]=useState('add'),[teammateQuery,setTeammateQuery]=useState(''),[teammateIds,setTeammateIds]=useState([]);
 const [expanded,setExpanded]=useState({});
 const [teamMessage,setTeamMessage]=useState(null),[teamMessageOpen,setTeamMessageOpen]=useState(false);
 const [teamNames,setTeamNames]=useState(()=>saved.teamNames||{});
 const [instructions,setInstructions]=useState(()=>saved.shareInstructions||FOUNDRY_DEFAULT_INSTRUCTIONS);
 const [dragging,setDragging]=useState(null);
 const touchDrag=useRef(null);
 const finishTouchDrag=e=>{const source=touchDrag.current;touchDrag.current=null;if(!source)return;const target=document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-foundry-building]');const destination=target?.getAttribute('data-foundry-building');if(destination&&destination!==source.building)move(source.id,destination);setDragging(null);};
 useEffect(()=>setTeamNames(saved.teamNames||{}),[saved.teamNames]);
 useEffect(()=>setInstructions(saved.shareInstructions||FOUNDRY_DEFAULT_INSTRUCTIONS),[saved.shareInstructions]);
 const avatarFor=p=>players.find(x=>String(x.id??x.fid??name(x))===p.id)||{username:p.name};
 const entries=useMemo(()=>{
  const map=new Map(players.map(p=>{const id=String(p.id??p.fid??name(p));const reading=saved.powerByPlayer?.[id]??power(p,kind);return [id,{id,name:name(p),power:Number(reading)||0,hasPower:reading!=null&&reading!==''&&Number.isFinite(Number(reading)),rank:rank(p),alliance:alliance(p),matched:true,tierScore:tierScore(p),furnaceLevel:p.furnaceLevel??p.furnace??p.furnace_level??null,cityPower:p.cityPower??p.powerLevel??p.power??null,languages:recordedLanguageNames(p),playerId:p.fid,fid:p.fid,nickname:p.alias||p.nickname,ocrAliases:Array.isArray(p.ocrAliases)?p.ocrAliases:[],avatarUrl:playerAvatarUrl(p),searchFields:[...playerSearchFields(p),p.id,p.nickname].filter(Boolean).map(String),recentNoShow:recentNoShow(p.plannerAttendance,eventStart(saved.date,saved.time),kind)}]}));
  for(const p of saved.imports||[]){const current=map.get(p.id);map.set(p.id,current?{...current,power:saved.powerByPlayer?.[p.id]??p.power??current.power,hasPower:(saved.powerByPlayer?.[p.id]??p.power)!=null||current.hasPower}:{...p,hasPower:p.power!=null,alliance:p.alliance||'Unassigned',matched:false});}
  return [...map.values()].sort((a,b)=>b.power-a.power||a.name.localeCompare(b.name));
 },[players,kind,saved.imports,saved.powerByPlayer,saved.date,saved.time]);
 const alliances=plannerAlliances([...entries.map(p=>p.alliance),chosen]);
 const registrations=saved.registrations||{},teams=saved.teams||{},assignments=saved.assignments||{},registeredUnder=saved.registeredUnder||{};
 const allianceEntries=entries.filter(p=>{const locations=eventRegistrations.get(p.id)||[];return locations.length?locations.some(item=>item.alliance===chosen):p.alliance===chosen;});
 const joined=allianceEntries.filter(p=>registrations[p.id]==='join'&&registeredUnder[p.id]===chosen),subs=allianceEntries.filter(p=>registrations[p.id]==='sub'&&registeredUnder[p.id]===chosen);
 const elsewhereFor=id=>(eventRegistrations.get(id)||[]).filter(item=>item.alliance!==chosen||item.legion!==legion);
 const roleTitle=role=>REGISTRATION_ROLES.find(([id])=>id===role)?.[1]||'Unassigned';
 const assignmentLabel=({alliance,legion:number,role})=>(alliance===chosen?'':alliance+' · ')+'Legion '+number+' '+roleTitle(role);
 const activeRole=id=>registeredUnder[id]===chosen?registrations[id]||'':'';
 const active=joined.filter(p=>teams[p.id]&&colours.includes(teams[p.id]));
 const teammateNames=(p,available=entries)=>{
  const links=[...(teamworkPreferences.pairs||[]),...(teamworkPreferences.groups||[]).map(group=>group.memberIds)];
  const related=new Set(links.filter(ids=>Array.isArray(ids)&&ids.map(String).includes(p.id)).flatMap(ids=>ids.map(String)));
  return available.filter(other=>other.id!==p.id&&related.has(other.id)).map(other=>other.name);
 };

 const validAssignments=isFoundry?Object.fromEntries(active.map(p=>[p.id,buildings[teams[p.id]].includes(assignments[p.id])?assignments[p.id]:buildings[teams[p.id]][0]])):{};
 const update=(patch,msg,powers)=>{setUndo(saved);onSaveFoundry?.({...saved,...patch},powers);setNotice(msg||'Updated · syncing across devices');};
 const commitRoles=changes=>{
  if(changes.some(change=>!entries.some(p=>p.id===change.id&&p.matched))){setNotice('Select a valid player profile.');return false;}
  const result=onChangeRoles(changes);
  if(result.error){setNotice(result.error);return false;}
  onRoleFeedback?.();
  const moved=changes.filter(change=>change.moveFrom).length;
  setUndo(moved?null:saved);
  setNotice(moved?moved+' '+(moved===1?'player moved':'players moved'):'Registration updated');
  setConfirmMove(null);
  setManaging(null);
  return true;
 };
 const requestRoles=(ids,role)=>{
  const changes=[];
  for(const id of ids){
   const locations=isParticipant(role)?elsewhereFor(id):[];
   if(locations.length>1){setNotice('A selected player has multiple assignments. Review those rosters before moving them.');return false}
   changes.push({id,role,expectedRole:registrations[id]||'',...(locations.length?{moveFrom:locations[0]}:{})});
  }
  if(changes.some(change=>change.moveFrom)){
   setConfirmMove({changes,error:''});
   return false;
  }
  return commitRoles(changes);
 };
 useEffect(()=>{setRegistrationStep(0);setPowerOpen(false);setDraftPowers({});setPowerDraft({});setDraftRoles({});setDraftError('');},[chosen,legion,kind,saved.occurrenceId]);
 const selectPlannerContext=(tag,number)=>{if(tag===chosen&&number===legion)return;if((registrationStep>0||powerOpen)&&!window.confirm('Discard unsaved changes and switch roster?'))return;changeSelection(tag,number);};
 const toggleRosterAction=action=>{
  if((registrationStep>0||powerOpen)&&!window.confirm('Discard unsaved changes and switch roster actions?'))return;
  setPowerOpen(false);setRegistrationStep(0);setRosterAction(current=>current===action?'':action);
 };
 const beginRegistration=()=>{setCrossAlliance(false);setDraftMoves({});setPowerOpen(false);setDraftOriginal({...registrations});setDraftPowers({});setDraftError('');setDraftRoles(Object.fromEntries([...joined.map(p=>[p.id,'join']),...subs.map(p=>[p.id,'sub'])]));setRegistrationStep(1);setRosterSearch('');};
 const draftCount=role=>Object.values(draftRoles).filter(v=>v===role).length;
 const toggleDraft=(id,role)=>{const locations=elsewhereFor(id);if(draftRoles[id]!==role&&locations.length){if(locations.length!==1){setDraftError('Resolve duplicate assignments first.');return;}if(!window.confirm('Move player from '+assignmentLabel(locations[0])+'?'))return;setDraftMoves(old=>({...old,[id]:locations[0]}));}setDraftRoles(old=>{const next={...old};if(next[id]===role){delete next[id];return next;}if(Object.values(old).filter(v=>v===role).length>=limits[role])return old;next[id]=role;return next;});onRoleFeedback?.();};
 const draftPlayers=entries.filter(p=>draftRoles[p.id]);
 const effectiveDraftPower=p=>draftPowers[p.id]!==undefined?(draftPowers[p.id]===''?null:Number(draftPowers[p.id])):p.hasPower?p.power:null;
 const draftMissing=draftPlayers.filter(p=>effectiveDraftPower(p)===null).length;
 const draftTotal=role=>draftPlayers.filter(p=>draftRoles[p.id]===role).reduce((sum,p)=>sum+(effectiveDraftPower(p)??0),0);
 const invalidDraftPower=Object.values(draftPowers).some(v=>v!==''&&(!/^\d+$/.test(v)||!Number.isSafeInteger(Number(v))));
 const confirmDraft=()=>{if(invalidDraftPower){setDraftError('Enter whole nonnegative troop power values.');return;}const ids=new Set([...Object.keys(draftOriginal).filter(id=>isParticipant(draftOriginal[id])),...Object.keys(draftRoles)]);const changes=[...ids].filter(id=>(draftRoles[id]||'')!==(draftOriginal[id]||'')).map(id=>({id,role:draftRoles[id]||'',expectedRole:draftOriginal[id]||'',...(isParticipant(draftRoles[id])&&draftMoves[id]?{moveFrom:draftMoves[id]}:{})}));if(changes.some(c=>!entries.some(p=>p.id===c.id&&p.matched)|| (isParticipant(c.role)&&((elsewhereFor(c.id).length!== (c.moveFrom?1:0))||(c.moveFrom&&JSON.stringify(elsewhereFor(c.id)[0])!==JSON.stringify(c.moveFrom)))))){setDraftError('Player assignments changed. Cancel and reopen registration.');return;}const powers=draftPlayers.filter(p=>draftPowers[p.id]!==undefined&&draftPowers[p.id]!=='').map(p=>({id:p.id,value:Number(draftPowers[p.id])}));const result=onChangeRoles(changes,powers);if(result?.error){setDraftError(result.error);return;}setRegistrationStep(0);setParticipantsOnly(true);setRoleFilter('all');setRosterSearch('');setNotice('Registration update requested · syncing');};
 const eligibleSquad = joined.filter(player=>!elsewhereFor(player.id).length);
 const leaders = leaderIds.filter(id=>eligibleSquad.some(player=>player.id===id));
 const locks = saved.teamLocks ?? {};
 const autoTeams=(preserveAll=false)=>{
  const result=balanceEventSquads({players:eligibleSquad,count:teamCount,leaderIds:leaders,plan:saved,preferences:teamworkPreferences,preserveAll,preferencesEnabled});
  if(result.error){setNotice(result.error);return;}
  if(eligibleSquad.length!==joined.length){setNotice('Resolve duplicate legion registrations before balancing teams.');return;}
  const nextBuildings=buildingsFor(teamCount);
  const alloc={};
  if(isFoundry)for(const [colour,members] of Object.entries(result.members)){
   const locations=nextBuildings[colour];
   const totals=locations.map(()=>0);
   for(const player of members){
    const previous=teams[player.id]===colour?locations.indexOf(assignments[player.id]):-1;
    const index=previous>=0?previous:totals.indexOf(Math.min(...totals));
    alloc[player.id]=locations[index];
    totals[index]+=player.power;
   }
  }
  update({teamCount,teams:result.teams,assignments:alloc,teamLeaders:result.leaders,teamLocks:result.locks,manualTeams:result.manual},'Teams balanced');
  if(!TEAM_NAMES.slice(0,teamCount).includes(focusTeam))setFocusTeam('Blue');
  setConfirmGenerate(false);
 };
 const norm=v=>String(v||'').normalize('NFKC').trim().replace(/\\s+/g,' ').toLocaleLowerCase();
 const plain=v=>norm(v).normalize('NFKD').replace(/[\\u0300-\\u036f]/g,'').replace(/[^\\p{L}\\p{N}]/gu,'');
 const fields=p=>[p.name,...(p.searchFields||[]),p.id].filter(v=>String(v||'').trim());
 const searchMatches=query.trim()?entries.filter(p=>p.matched&&fields(p).some(v=>norm(v).includes(norm(query))||(plain(query).length>=3&&plain(v).length>=3&&plain(v).includes(plain(query))))).slice(0,8):[];
 const pastedList=value=>/\\r|\\n/.test(value)||value.split(/\\s*[,;]\\s*/).filter(Boolean).length>=3;
 const onSearchInput=value=>{if(pastedList(value)){setPaste(value.replace(/\\s*;\\s*/g,'\\n'));setShowPaste(true);setQuery('');setNotice('Multiple players detected. Review the pasted list below.')}else setQuery(value)};
 const matchesRoster=p=>!rosterSearch.trim()||fields(p).some(field=>norm(field).includes(norm(rosterSearch)));
 const roster=allianceEntries;
 const sortedRoster=roster.filter(p=>matchesRoster(p)&&(
   roleFilter!=='all'?activeRole(p.id)===roleFilter:
   !participantsOnly||isParticipant(activeRole(p.id))
 )).sort((a,b)=>rosterSort==='name'?a.name.localeCompare(b.name):
   Number(b.hasPower)-Number(a.hasPower)||b.power-a.power||a.name.localeCompare(b.name));
 const rosterPlayerIds=new Set(roster.filter(p=>p.matched).map(p=>p.id));
 const groupedRanks=['R5','R4','R3','R2','R1','Unranked'];
 const selectedIds=()=>(editIds||bulkSelected).filter(id=>rosterPlayerIds.has(id));
 const closeEditor=()=>{setBulkAction('');setEditIds(null);setTeammateQuery('');setTeammateIds([])};
 const endSelection=()=>{setBulkMode(false);setBulkSelected([]);closeEditor()};
 const openEditor=(kind,ids)=>{setEditIds(ids);setBulkAction(kind);setBulkLanguage('');setTeammateQuery('');setTeammateIds([]);setBulkRelationshipMode(ids.length>1?'each':'others')};
 const bulkUpdate=role=>{
  const ids=selectedIds();
  if(ids.length&&requestRoles(ids,role))endSelection();
 };
 const addLanguage=code=>{
  const ids=selectedIds();
  if(!ids.length)return;
  if(!code||!supportedLanguageCodes.has(code)){setNotice('Choose a recognised, specific language');return}
  onUpdatePlayerLanguage?.(ids,code);setNotice(languageLabel(code)+' added to selected players');endSelection();
 };
 const applyBulkRelationships=()=>{const ids=selectedIds();if(!ids.length)return;const existing=Array.isArray(teamworkPreferences.pairs)?teamworkPreferences.pairs:[];const key=p=>Array.isArray(p)?p.map(String).sort().join('|'):'';const additions=[];if(bulkRelationshipMode==='each'){for(let i=0;i<ids.length;i++)for(let j=i+1;j<ids.length;j++)additions.push([ids[i],ids[j]])}else{for(const id of ids)for(const teammate of teammateIds)if(id!==teammate)additions.push([id,teammate])}if(!additions.length){setNotice('Choose at least one teammate');return}const keys=new Set(existing.map(key));const pairs=[...existing];for(const pair of additions){if(!keys.has(key(pair))){pairs.push(pair);keys.add(key(pair))}}onSaveTeamworkPreferences?.({...teamworkPreferences,pairs});setNotice('Teammate preferences updated');closeEditor();setBulkSelected([]);setBulkMode(false)};
 const removeTeammate=(a,b)=>{const pairs=(teamworkPreferences.pairs||[]).filter(pair=>!Array.isArray(pair)||!(pair.map(String).includes(String(a))&&pair.map(String).includes(String(b))));const groups=[];const pairKeys=new Set(pairs.map(pair=>pair.map(String).sort().join('|')));for(const group of teamworkPreferences.groups||[]){const ids=(group.memberIds||[]).map(String);if(!ids.includes(String(a))||!ids.includes(String(b))){groups.push(group);continue}for(let i=0;i<ids.length;i++)for(let j=i+1;j<ids.length;j++){const pair=[ids[i],ids[j]],key=pair.slice().sort().join('|');if(key!==[String(a),String(b)].sort().join('|')&&!pairKeys.has(key)){pairs.push(pair);pairKeys.add(key)}}}onSaveTeamworkPreferences?.({...teamworkPreferences,pairs,groups})};
 const relatedTo=id=>[...new Set((teamworkPreferences.pairs||[]).filter(pair=>Array.isArray(pair)&&pair.map(String).includes(String(id))).flatMap(pair=>pair.map(String).filter(other=>other!==String(id))))];
 const teammateMatches=teammateQuery.trim()?allianceEntries.filter(p=>p.matched&&!selectedIds().includes(p.id)&&!teammateIds.includes(p.id)&&fields(p).some(field=>norm(field).includes(norm(teammateQuery)))).sort((a,b)=>{const score=p=>p.id===teammateQuery.trim()?0:norm(p.name)===norm(teammateQuery)?1:fields(p).some(v=>norm(v).startsWith(norm(teammateQuery)))?2:3;return score(a)-score(b)||a.name.localeCompare(b.name)}).slice(0,6):[];
 const bulkRemove=()=>{const ids=selectedIds().filter(id=>activeRole(id));if(ids.length&&requestRoles(ids,''))endSelection()};
 const add=(id,role=addRole)=>{
  const p=entries.find(x=>x.id===id&&x.matched);
  if(!p){setNotice('Select a matched player profile');return}
  if(activeRole(id)===role){setNotice(p.name+' is already registered');return}
  requestRoles([id],role);setQuery('');
 };
 const confirmBulkImport=rows=>{
  const ids=new Set(),nextRegs={...registrations},nextUnder={...registeredUnder};
  const nextTeams={...teams},nextAssignments={...assignments},nextLocks={...saved.teamLocks},nextManual={...saved.manualTeams},nextLeaders={...saved.teamLeaders},imports=[...(saved.imports||[])];
  let joins=joined.length,substitutes=subs.length,added=0,already=0;
  for(const row of rows){
   const id=String(row.id),p=entries.find(x=>x.id===id&&x.matched);
   if(!p)return {error:'A selected player is no longer in the roster. Review the import.'};
   if(ids.has(id))return {error:'Duplicate Player ID. Review the import.'};ids.add(id);
   if(isParticipant(addRole)&&elsewhereFor(id).length)return {error:p.name+' is assigned to '+assignmentLabel(elsewhereFor(id)[0])+'. Confirm a move from the roster before importing.'};
   const current=nextRegs[id],under=nextUnder[id];
   if(current&&under!==chosen)return {error:p.name+' is registered under '+under+'. Review before importing.'};
   if(current===addRole&&under===chosen){already++;}
   else {
    if(current==='join')joins--;if(current==='sub')substitutes--;
    if(addRole==='join')joins++;else if(addRole==='sub')substitutes++;
    if(joins>limits.join||substitutes>limits.sub)return {error:'Not enough '+(addRole==='join'?'combatant':'substitute')+' slots. Adjust registration before importing.'};
    nextRegs[id]=addRole;nextUnder[id]=chosen;
    if(addRole!=='join'){delete nextLocks[id];delete nextManual[id];if(nextLeaders[nextTeams[id]]===id)delete nextLeaders[nextTeams[id]];delete nextTeams[id];delete nextAssignments[id]}
    added++;
   }
   if(row.power!==null){
    if(!Number.isSafeInteger(row.power)||row.power<0)return {error:'Invalid troop power for '+p.name};
    const record={id,name:p.name,power:row.power,rank:p.rank,alliance:p.alliance,matched:true};
    const index=imports.findIndex(x=>x.id===id);if(index>=0)imports[index]=record;else imports.push(record);
   }
  }
  update({imports,registrations:nextRegs,registeredUnder:nextUnder,teams:nextTeams,assignments:nextAssignments,teamLocks:nextLocks,manualTeams:nextManual,teamLeaders:nextLeaders},added+' registered · '+already+' already registered',rows.filter(row=>row.power!==null).map(row=>({id:String(row.id),value:row.power})));
  return {message:added+' registered · '+already+' already registered'};
 };
 const swapTeams=()=>{if(active.some(p=>locks[p.id]&&(teams[p.id]===swapFrom||teams[p.id]===swapTo))){setNotice('Unlock the selected teams’ players before swapping.');return;}if(swapFrom===swapTo||!colours.includes(swapFrom)||!colours.includes(swapTo))return;const next={...teams},alloc={...assignments};for(const p of active){const from=teams[p.id];if(from!==swapFrom&&from!==swapTo)continue;const to=from===swapFrom?swapTo:swapFrom;next[p.id]=to;if(isFoundry){const index=buildings[from].indexOf(validAssignments[p.id]);alloc[p.id]=buildings[to][Math.max(0,index)]||buildings[to][0];}}const swappedLeaders={...saved.teamLeaders};delete swappedLeaders[swapFrom];delete swappedLeaders[swapTo];if(saved.teamLeaders?.[swapFrom])swappedLeaders[swapTo]=saved.teamLeaders[swapFrom];if(saved.teamLeaders?.[swapTo])swappedLeaders[swapFrom]=saved.teamLeaders[swapTo];update({teams:next,assignments:alloc,teamLeaders:swappedLeaders},swapFrom+' and '+swapTo+' teams swapped');setSwapOpen(false);setMoving(null);setSelected(null);onRoleFeedback?.();};
 const assign=(id,colour)=>{
  if(locks[id]||elsewhereFor(id).length)return;
  const nextTeams={...teams,[id]:colour},nextAlloc={...assignments};
  if(isFoundry&&!buildings[colour].includes(nextAlloc[id]))nextAlloc[id]=buildings[colour][0];
  const teamLeaders=Object.fromEntries(Object.entries(saved.teamLeaders??{}).filter(([team,leader])=>leader!==id||team===colour));
  update({teams:nextTeams,assignments:nextAlloc,teamLeaders,manualTeams:{...saved.manualTeams,[id]:true}},'Team updated');
 };
 const move=(id,building)=>{
  if(locks[id]||elsewhereFor(id).length)return;
  const colour=buildings[focusTeam]?.includes(building)?focusTeam:colours.find(c=>buildings[c].includes(building));
  if(!colour)return;
  const teamLeaders=Object.fromEntries(Object.entries(saved.teamLeaders??{}).filter(([team,leader])=>leader!==id||team===colour));
  update({teams:{...teams,[id]:colour},assignments:{...assignments,[id]:building},teamLeaders,manualTeams:{...saved.manualTeams,[id]:true}},'Building updated');
  setSelected(null);
 };
 const generatedTeamMessage=()=>colours.map(c=>c.toUpperCase()+' TEAM\n'+joined.filter(p=>teams[p.id]===c).sort((a,b)=>b.power-a.power||a.name.localeCompare(b.name)).map(p=>p.name).join(', ')).join('\n\n');
 const copyTeamMessage=async()=>{const message=teamMessage===null?generatedTeamMessage():teamMessage;try{await navigator.clipboard.writeText(message);setNotice('Team message copied')}catch{setNotice('Copy failed. Select the text and copy manually.')}};
 const teamTitle=c=>(teamNames[c]||c).trim()||c;
 const shareMessages=foundryShareMessages({teamNames,buildings,active,teams,assignments:validAssignments,instructions,colours});
 const messageStats=foundryMessageStats;
 const copyShare=async message=>{try{await navigator.clipboard.writeText(message);setNotice('Message copied')}catch{setNotice('Copy failed. Select the preview and copy manually.')}};
 const saveTeamName=(c,value)=>{const next={...teamNames,[c]:value};setTeamNames(next);update({teamNames:next},'Team name updated')};
 const saveInstructions=value=>{setInstructions(value);update({shareInstructions:value},'Instructions updated')};
 const total=arr=>arr.reduce((n,p)=>n+p.power,0);
 const teamTotals=Object.fromEntries(colours.map(c=>[c,total(active.filter(p=>teams[p.id]===c))]));
 const assignedCount=active.length;
 const average=assignedCount?Object.values(teamTotals).reduce((a,b)=>a+b,0)/colours.length:0;
 const missingPower=joined.filter(p=>!p.hasPower);
 const balanceSpread=average?Math.round((Math.max(...Object.values(teamTotals))-Math.min(...Object.values(teamTotals)))/average*100):0;
 const renderRosterPlayer=p=>{
  const role=activeRole(p.id),elsewhere=elsewhereFor(p.id)[0];
  const label=elsewhere?assignmentLabel(elsewhere):isParticipant(role)?assignmentLabel({alliance:chosen,legion,role}):roleTitle(role);
  const nextRole=elsewhere?'join':role==='join'?'sub':role==='sub'?'':'join';
  const isSelected=bulkSelected.includes(p.id);
  return <div key={p.id} className="legion-player" data-selected={bulkMode&&isSelected}>
    {bulkMode&&p.matched&&<button type="button" className="legion-card-select" aria-label={'Select '+p.name}
      aria-pressed={isSelected} onClick={()=>setBulkSelected(ids=>ids.includes(p.id)?ids.filter(id=>id!==p.id):[...ids,p.id])}/>}
    <div className="legion-player-main">
      <div className="legion-player-identity">
        <PlayerAvatar player={avatarFor(p)} size={34}/>
        <div style={{minWidth:0}}>
          {bulkMode?<strong>{p.name}</strong>:<button type="button" className="legion-player-name" aria-label={'Open profile for '+p.name} onClick={()=>onOpenPlayerProfile?.(p.id)}>{p.name}</button>}
          <small className="legion-player-context">{p.alliance} · {p.rank}{!p.matched?' · Needs matching':''}</small>
          {bulkMode?<small className="legion-player-context">{p.hasPower?format(p.power):'No power recorded'}</small>:editingPower===p.id?<InlinePower player={p} metric={metric} onClose={()=>setEditingPower(null)} onSave={(id,value)=>{onSaveTroopPower?.(id,value);setNotice('Troop power updated for '+p.name)}}/>:
            <button type="button" className="legion-player-power" aria-label={'Edit '+metric.toLowerCase()+' for '+p.name} onClick={()=>setEditingPower(p.id)}>{p.hasPower?format(p.power):'Add power'}</button>}
          <PlayerChips languages={p.languages} teammates={teammateNames(p)}/>
          {p.recentNoShow&&<NoShow/>}
        </div>
      </div>
      {bulkMode?<small className="legion-player-context">{label}</small>:<div className="legion-role-controls">
        <button type="button" data-role-feedback className="legion-role" data-role={elsewhere?'other':role} disabled={!p.matched}
          aria-label={p.name+' · '+label} onClick={()=>requestRoles([p.id],nextRole)}>{label}</button>
        {p.matched&&<button type="button" className="legion-more" aria-label={'More actions for '+p.name}
          aria-expanded={managing===p.id} onClick={()=>setManaging(managing===p.id?null:p.id)}>•••</button>}
      </div>}
    </div>
    {!bulkMode&&managing===p.id&&<div className="legion-player-options">
      {elsewhere&&<button type="button" style={btn} onClick={()=>selectPlannerContext(elsewhere.alliance,elsewhere.legion)}>View {assignmentLabel(elsewhere)}</button>}
      {!elsewhere&&<>
        <button type="button" data-role-feedback style={btn} onClick={()=>requestRoles([p.id],'out')}>Not participating</button>
        {role&&<button type="button" data-role-feedback style={btn} onClick={()=>requestRoles([p.id],'')}>Unassign</button>}
      </>}
      <button type="button" style={btn} onClick={()=>{openEditor('language',[p.id]);setManaging(null)}}>Language</button>
      <button type="button" style={btn} onClick={()=>{openEditor('relationships',[p.id]);setManaging(null)}}>Works well with</button>
    </div>}
  </div>;
 };
 return <section style={{padding:'10px 16px 110px',background:'#0c1625',color:'#eef5fc'}}>
  <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:8,marginBottom:9}}><div><h1 style={{fontSize:25,margin:'0 0 2px'}}>{title}</h1></div><div style={{display:'flex',gap:6}}>{undo&&<button style={btn} onClick={()=>{onSaveFoundry?.(undo);setUndo(null);setNotice('Last change undone')}}>Undo</button>}{onResetPlanner&&<button type="button" aria-label="Planner options" aria-expanded={plannerMenu} style={{...btn,minWidth:44,minHeight:44}} onClick={()=>{setPlannerMenu(v=>!v);setResetScope('')}}>•••</button>}</div></div>
  <div className="legion-context">
    <label>Registration alliance<select aria-label={title+' registration alliance'} value={chosen} onChange={e=>selectPlannerContext(e.target.value,1)} style={{...btn,width:'100%',marginTop:4}}>{alliances.map(a=><option key={a}>{a}</option>)}</select></label>
    <fieldset><legend>Legion</legend><div className="legion-switch">{[1,2].map(number=><button key={number} type="button" aria-pressed={legion===number} onClick={()=>selectPlannerContext(chosen,number)} style={{...btn,padding:'6px 3px',borderColor:legion===number?'#a3cbef':'#40546a',background:legion===number?'#2b4660':'#21354b'}}>Legion {number}</button>)}</div></fieldset>
  </div>
  <div style={{display:'grid',gridTemplateColumns:'repeat('+(isFoundry?4:3)+',minmax(0,1fr))',gap:6,marginBottom:10}}>{[['players','Players'],['teams','Teams'],...(isFoundry?[['buildings','Buildings']]:[]),['attendance','Attendance']].map(([id,label])=><button key={id} onClick={()=>{setView(id);onAttendanceView?.(id==='attendance');}} aria-pressed={view===id} style={{...btn,background:view===id?'#30465c':'#172a3e',color:'#e9f2fa',padding:'8px 3px',minHeight:44}}>{label}</button>)}</div>
  {notice&&<div role="status" style={{...style,fontSize:13,color:'#f5bd5b'}}>{notice}</div>}
   {onResetPlanner&&plannerMenu&&<div style={style}>
     {!resetScope?<button type="button" style={btn} onClick={()=>setResetScope('both')}>Reset planner</button>:<div role="group" aria-label="Reset planner confirmation" style={{display:'grid',gap:8}}>
       <strong>Reset {chosen} {title} planner?</strong>
       <label>Legions <select style={btn} value={resetScope} onChange={e=>setResetScope(e.target.value)}><option value="both">Both legions</option><option value="1">Legion 1 only</option><option value="2">Legion 2 only</option></select></label>
       <small>Clears registrations, teams, assignments and schedule. Previous roster, troop power and attendance history are preserved.</small>
       <div style={{display:'flex',gap:8}}><button type="button" style={btn} onClick={()=>setResetScope('')}>Cancel</button><button type="button" style={{...btn,color:'#f3adad'}} onClick={()=>{onResetPlanner(resetScope);setPlannerMenu(false);setResetScope('');setUndo(null);endSelection();setConfirmMove(null);setManaging(null);setNotice('Planner reset requested · syncing');}}>Confirm reset</button></div>
     </div>}
   </div>}
  {view==='attendance'&&<PlannerAttendance key={saved.occurrenceId} kind={kind} alliance={chosen} legion={legion}
    plan={saved} players={attendancePlayers} attendanceRevision={attendanceRevision} operations={screenshotStorage?.attendanceOperations} onAttendance={onAttendance} onOpenPlayerProfile={onOpenPlayerProfile}/>}
  {view==='players'&&<>
   {confirmMove&&<div className="legion-move-overlay"><div role="dialog" aria-modal="true" aria-label="Confirm player moves" className="legion-bulk-dialog legion-move-dialog"
     onKeyDown={event=>{if(event.key==='Escape')setConfirmMove(null)}}>
     <h2 style={{margin:'0 0 6px',fontSize:18}}>Are you sure?</h2>
     <ul>{confirmMove.changes.filter(change=>change.moveFrom).map(change=><li key={change.id}>
       <strong>{entries.find(player=>player.id===change.id)?.name||change.id}</strong>
       <div>From {change.moveFrom.alliance} · Legion {change.moveFrom.legion} {roleTitle(change.moveFrom.role)}</div>
       <div>To {chosen} · Legion {legion} {roleTitle(change.role)}</div>
     </li>)}</ul>
     {confirmMove.changes.some(change=>!change.moveFrom)&&<p>{confirmMove.changes.filter(change=>!change.moveFrom).length} other selected {confirmMove.changes.filter(change=>!change.moveFrom).length===1?'player':'players'} will also be updated.</p>}
     {confirmMove.error&&<p role="alert">{confirmMove.error}</p>}
     <div className="legion-bulk-buttons">
       <button type="button" autoFocus style={btn} onClick={()=>setConfirmMove(null)}>Cancel</button>
       <button type="button" data-role-feedback style={{...btn,background:'#f5ad38',color:'#101b28'}} onClick={()=>{
         if(confirmMove.changes.some(change=>!entries.some(p=>p.id===change.id&&p.matched))){setNotice('Select a valid player profile.');setConfirmMove(null);return;}
         const result=onChangeRoles(confirmMove.changes);
         if(result.error){setConfirmMove({...confirmMove,error:result.error});return}
         onRoleFeedback?.();
         setConfirmMove(null);setUndo(null);setManaging(null);endSelection();setNotice('Registration updated');
       }}>Confirm move</button>
     </div>
   </div></div>}
   <div style={{...style,display:'grid',gridTemplateColumns:'repeat(3,minmax(0,1fr))',gap:8,background:'#142335'}}>
     {[['join','Combatants',joined.length],['sub','Substitutes',subs.length]].map(([role,label,count])=><button key={role} type="button" aria-pressed={roleFilter===role} onClick={()=>{setRoleFilter(roleFilter===role?'all':role)}} style={{...btn,textAlign:'left',minHeight:60,background:'transparent',borderColor:roleFilter===role?'#a3cbef':'transparent',padding:'4px'}}>
       <strong style={{display:'block',fontSize:19,color:role==='join'?'#9ce0c3':'#b4d8f7'}}>{count}/{limits[role]}</strong><small>{label}</small><div aria-hidden="true" style={{height:4,background:'#30465c',borderRadius:4,marginTop:8}}><div style={{height:4,width:Math.min(100,count/limits[role]*100)+'%',background:role==='join'?'#9ce0c3':'#b4d8f7',borderRadius:4}}/></div>
     </button>)}
     <div style={{fontSize:12,color:'#adc2d6',padding:4,minWidth:0}}><strong data-testid="combatant-power" style={{display:'block',fontSize:19,color:'#eef5fc',overflowWrap:'anywhere'}}>{joined.length>0&&joined.length===missingPower.length?'—':format(total(joined))}</strong>Combatant power{missingPower.length>0&&<span> · {missingPower.length} missing</span>}</div>
   <PlannerSchedule plan={saved}
    onSchedule={(date,time)=>update({date,time},'Schedule saved')} onNewEvent={()=>{setUndo(null);onNewEvent();}} card={{gridColumn:"1 / -1",borderTop:"1px solid #30465c",padding:"12px 4px 4px",marginTop:4}} button={btn}/>
   </div>


   <div style={{display:'grid',gap:8,margin:'12px 0'}}><div style={{display:'flex',justifyContent:'space-between',alignItems:'center'}}><h2 style={{fontSize:16,margin:0}}>Legion {legion} roster</h2><small>{joined.length+subs.length} players</small></div><button type="button" aria-expanded={rosterAction==='add'} style={{...btn,background:'#f5ad36',color:'#101b29',fontWeight:700,minHeight:44}} onClick={()=>toggleRosterAction('add')}>Add players</button><button type="button" aria-expanded={rosterAction==='power'} style={{...btn,minHeight:44}} onClick={()=>toggleRosterAction('power')}>Update troop power</button></div>
   <RosterScreenshotImport actionMode={registrationStep>0||powerOpen?'':rosterAction} key={chosen} kind={kind} title={title} alliance={chosen} activeLegion={legion} storage={screenshotStorage} players={entries.filter(p=>p.matched)} preferredIds={allianceEntries.filter(p=>p.matched).map(p=>p.id)}
     occurrenceIds={{[legion]:saved.occurrenceId,[otherLegion]:otherPlan.occurrenceId}} onSave={onSaveScreenshotPowers} onRememberOcrAlias={onRememberOcrAlias} extractionInstructions={extractionInstructions} onSaveExtractionInstructions={onSaveExtractionInstructions} onContinueTeams={()=>setView('teams')}>

     {rosterAction==='add'&&registrationStep===0&&<button type="button" style={btn} onClick={beginRegistration}>{joined.length+subs.length?'Edit participants':'Manually register players'}</button>}
     {rosterAction==='power'&&!powerOpen&&<button type="button" style={btn} onClick={()=>{setPowerOpen(true);setPowerDraft({});setPowerSearch('');setPowerFilter('all')}}>Manually record troop power</button>}
   </RosterScreenshotImport>
   {rosterAction==='power'&&powerOpen&&<button type="button" style={{...btn,width:'100%'}} onClick={()=>setPowerOpen(false)}>Cancel power recording</button>}
   {powerOpen&&<section aria-label="Independent troop power" style={{...style,display:'grid',gap:10}}>
     <strong>Record troop power · {chosen}</strong><small>Power only. Registration and legion assignments will not change.</small>
     <input type="search" aria-label="Search power candidates" placeholder="Search players" value={powerSearch} onChange={e=>setPowerSearch(e.target.value)} style={btn}/>
     <select aria-label="Filter power candidates" style={btn} value={powerFilter} onChange={e=>setPowerFilter(e.target.value)}>{[['all','All'],['join','Combatants'],['sub','Substitutes'],['out','Not participating'],['missing','Missing power']].map(([v,l])=><option key={v} value={v}>{l}</option>)}</select>
     <div style={{maxHeight:420,overflowY:'auto',display:'grid',gap:8}}>{entries.filter(p=>p.matched&&p.alliance===chosen&&(!powerSearch.trim()||fields(p).some(f=>norm(f).includes(norm(powerSearch))))&&(powerFilter==='all'||(powerFilter==='missing'?!p.hasPower:powerFilter==='out'?!(eventRegistrations.get(p.id)||[]).some(x=>isParticipant(x.role)):(eventRegistrations.get(p.id)||[]).some(x=>x.alliance===chosen&&x.role===powerFilter)))).map(p=><label key={p.id} style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:8}}><span>{p.name}</span><input aria-label={'Independent power for '+p.name} inputMode="numeric" style={{...btn,width:'45%'}} value={powerDraft[p.id]??(p.hasPower?String(p.power):'')} onChange={e=>setPowerDraft(old=>({...old,[p.id]:e.target.value}))}/></label>)}</div>
     <button type="button" style={{...btn,background:'#d4a64c',color:'#171b22'}} disabled={!Object.values(powerDraft).some(v=>v!=='')||Object.values(powerDraft).some(v=>v!==''&&(!/^\d+$/.test(v)||!Number.isSafeInteger(Number(v))))} onClick={()=>{const powers=entries.filter(p=>p.matched&&p.alliance===chosen&&powerDraft[p.id]!==undefined&&powerDraft[p.id]!=='').map(p=>({id:p.id,value:Number(powerDraft[p.id])}));const result=onChangeRoles([],powers);if(result?.error){setNotice(result.error);return;}setPowerOpen(false);setPowerDraft({});setNotice('Power update requested · syncing');}}>Save troop power</button>
   </section>}
   {registrationStep>0&&registrationStep<=2&&<section aria-label="Guided registration" style={{...style,display:'grid',gap:10}}>
     <strong>Step {registrationStep} of 4 · {registrationStep===1?'Select combatants':'Select substitutes'}</strong>
     <span>{draftCount(registrationStep===1?'join':'sub')}/{limits[registrationStep===1?'join':'sub']} selected</span>
     <input type="search" aria-label="Search registration candidates" placeholder="Search players" value={rosterSearch} onChange={e=>setRosterSearch(e.target.value)} style={btn}/>
     <label><input type="checkbox" checked={crossAlliance} onChange={e=>setCrossAlliance(e.target.checked)}/> Search other alliances</label>
      {draftError&&<small role="alert">{draftError}</small>}
      <div style={{maxHeight:420,overflowY:'auto',display:'grid',gap:5}}>{entries.filter(p=>(allianceEntries.some(entry=>entry.id===p.id)||draftRoles[p.id]||(crossAlliance&&rosterSearch.trim()))&&p.matched&&matchesRoster(p)&&(registrationStep===1||draftRoles[p.id]!=='join')).map(p=>{const role=registrationStep===1?'join':'sub',selected=draftRoles[p.id]===role,blocked=elsewhereFor(p.id).length>0;return <button key={p.id} type="button" aria-pressed={selected} disabled={!selected&&draftCount(role)>=limits[role]} onClick={()=>toggleDraft(p.id,role)} style={{...btn,textAlign:'left',borderColor:selected?'#d4a64c':'#40546a',borderWidth:selected?2:1}}>{p.name} · {p.alliance} · {blocked?assignmentLabel(elsewhereFor(p.id)[0]):p.hasPower?format(p.power):'Missing power'}{selected?' ✓':''}{p.recentNoShow&&<NoShow/>}</button>})}</div>
     <div style={{display:'flex',gap:8}}><button type="button" style={btn} onClick={()=>{setRegistrationStep(registrationStep===2?1:0);setRosterSearch('')}}>{registrationStep===2?'Back':'Cancel'}</button>{registrationStep===1?<button type="button" style={btn} onClick={()=>{setRegistrationStep(2);setRosterSearch('')}}>Next: substitutes</button>:<button type="button" style={btn} onClick={()=>{setRegistrationStep(3);setRosterSearch('')}}>Next: troop power</button>}</div>
   </section>}
   {registrationStep>=3&&<section aria-label={registrationStep===3?'Participant troop power':'Registration review'} style={{...style,display:'grid',gap:10}}>
     <strong>Step {registrationStep} of 4 · {registrationStep===3?'Troop power':'Review registration'}</strong>
     <span>{draftCount('join')}/{limits.join} combatants · {draftCount('sub')}/{limits.sub} substitutes</span>
     <small>Combatant power: {format(draftTotal('join'))} · Substitute power: {format(draftTotal('sub'))}</small><small>{draftMissing} missing power readings</small>
     {['join','sub'].map(role=><div key={role}><strong>{roleTitle(role)}</strong>{draftPlayers.filter(p=>draftRoles[p.id]===role).map(p=><label key={p.id} style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:8,marginTop:8}}><span>{p.name}</span>{registrationStep===3?<input aria-label={'Draft troop power for '+p.name} inputMode="numeric" style={{...btn,width:'45%'}} value={draftPowers[p.id]??(p.hasPower?String(p.power):'')} onChange={e=>setDraftPowers(old=>({...old,[p.id]:e.target.value}))}/>:<span>{draftPowers[p.id]!==undefined?draftPowers[p.id]||'Missing power':p.hasPower?format(p.power):'Missing power'}</span>}</label>)}</div>)}
     {draftError&&<p role="alert">{draftError}</p>}
     <div style={{display:'flex',gap:8}}><button type="button" style={btn} onClick={()=>setRegistrationStep(v=>v-1)}>Back</button><button type="button" style={btn} onClick={()=>setRegistrationStep(0)}>Cancel</button><button type="button" disabled={invalidDraftPower} style={{...btn,background:'#d4a64c',color:'#171b22'}} onClick={()=>registrationStep===3?setRegistrationStep(4):confirmDraft()}>{registrationStep===3?'Review registration':'Confirm registration'}</button></div>
   </section>}
   <div style={{...style,padding:12}}>
     <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:8}}>
       {(joined.length+subs.length>0||!participantsOnly)&&<button type="button" style={{...btn,background:bulkMode?'#344c63':'#21354b'}} aria-pressed={bulkMode} onClick={()=>{if(bulkMode)endSelection();else{setEditingPower(null);setManaging(null);setBulkMode(true)}}}>{bulkMode?'Done':'Select'}</button>}
     </div>
     {(joined.length+subs.length>0||!participantsOnly)&&<div className="legion-roster-tools">
       <input type="search" aria-label="Search roster" placeholder="Search roster" style={btn} value={rosterSearch} onChange={e=>setRosterSearch(e.target.value)}/>
       <select aria-label="Sort roster" value={rosterSort} onChange={e=>setRosterSort(e.target.value)} style={btn}>
         <option value="power">Highest power</option><option value="name">Name A–Z</option><option value="rank">Rank, then power</option>
       </select>
       <select aria-label="Roster filter" style={btn} value={participantsOnly?'participants':'all'} onChange={e=>{setParticipantsOnly(e.target.value==='participants');setRoleFilter('all')}}><option value="participants">Registered players</option><option value="all">All alliance members</option></select>
       {roleFilter!=='all'&&<button type="button" style={btn} onClick={()=>{setRoleFilter('all')}}>Clear role filter</button>}
     </div>}
     {bulkMode&&<div className="legion-bulk-actions" aria-label="Bulk player actions">
       <strong role="status">{bulkSelected.length} selected</strong>
       <button type="button" style={btn} onClick={()=>setBulkSelected(ids=>[...new Set([...ids,...sortedRoster.filter(p=>p.matched).map(p=>p.id)])])}>Select all matching</button>
       <button type="button" style={btn} disabled={!bulkSelected.length} onClick={()=>{setBulkSelected([]);closeEditor()}}>Clear selection</button>
       {!!bulkSelected.length&&<div className="legion-bulk-buttons">
         <button type="button" style={btn} onClick={()=>openEditor('join',selectedIds())}>Set as Combatant</button>
         <button type="button" style={btn} onClick={()=>openEditor('sub',selectedIds())}>Set as Substitute</button>
         <button type="button" style={btn} onClick={()=>openEditor('language',selectedIds())}>Add language</button>
         <button type="button" style={btn} onClick={()=>{openEditor('language',selectedIds());setBulkLanguage('English')}}>Add English</button>
         <button type="button" style={btn} onClick={()=>openEditor('actions',selectedIds())}>More actions</button>
       </div>}
     </div>}
     {sortedRoster.length===0&&(participantsOnly&&joined.length+subs.length===0?<div style={{textAlign:'center',padding:'28px 12px',color:'#adc2d6'}}><svg aria-hidden="true" width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><circle cx="9" cy="7" r="3"/><path d="M3 20v-3a6 6 0 0 1 12 0v3M16 4a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 5v2"/></svg><h3 style={{color:'#eef5fc',margin:'8px 0'}}>Your roster is empty</h3><p style={{margin:0}}>Import your in-game registration list or manually add players to this legion.</p></div>:<p style={{color:'#adc2d6'}}>{rosterSearch?'No matching players.':'No players in this view.'}</p>)}
     {(rosterSort==='rank'?groupedRanks:[null]).map(group=>{
       const rows=group?sortedRoster.filter(p=>p.rank===group):sortedRoster;
       if(!rows.length)return null;
       const groupCount=roster.filter(p=>p.rank===group).length;
       return <div key={group||'all'} data-roster-rank={group||undefined}>
         {group&&<button type="button" aria-expanded={rankExpanded[group]!==false} onClick={()=>setRankExpanded(v=>({...v,[group]:v[group]===false}))} style={{...btn,width:'100%',display:'flex',justifyContent:'space-between'}}>
           <span>{group}</span><span>{rows.length}/{groupCount} {rankExpanded[group]===false?'⌄':'⌃'}</span>
         </button>}
         {rankExpanded[group]!==false&&rows.map(renderRosterPlayer)}
       </div>;
     })}
     {editIds&&!confirmMove&&<div role="dialog" aria-label={'Edit '+title+' players'} className="legion-bulk-dialog">
       <div style={{display:'flex',alignItems:'center',gap:8}}><strong style={{flex:1,fontSize:13}}>{editIds.length===1?entries.find(p=>p.id===editIds[0])?.name:editIds.length+' selected'}</strong><button type="button" style={btn} onClick={closeEditor}>Close</button></div>
       {bulkAction&&<div style={{maxHeight:'55vh',overflowY:'auto',marginTop:8,display:'grid',gap:8}}>
         {bulkAction==='actions'&&[['out','Set as not participating'],['relationships','Works well with'],['remove','Remove from registration']].map(([key,label])=><button key={key} style={{...btn,textAlign:'left'}} onClick={()=>openEditor(key,selectedIds())}>{label} ›</button>)}
         {REGISTRATION_ROLES.some(([role])=>role===bulkAction)&&<>
           <strong>Set as {REGISTRATION_ROLES.find(([role])=>role===bulkAction)[1]}</strong>
           <button data-role-feedback style={btn} onClick={()=>bulkUpdate(bulkAction)}>Apply to {editIds.length} {editIds.length===1?'player':'players'}</button>
         </>}
         {bulkAction==='language'&&<><label style={{fontSize:12,color:'#b9cad9'}}>Language<input aria-label="Language" value={bulkLanguage} onChange={e=>setBulkLanguage(e.target.value)} placeholder="Type a language or code, e.g. ko" style={{...btn,width:'100%',boxSizing:'border-box',marginTop:5}}/></label>{bulkLanguage.trim()&&languageOptions.filter(n=>n.toLowerCase().includes(bulkLanguage.toLowerCase())||resolveLanguage(bulkLanguage)===resolveLanguage(n)).slice(0,6).map(n=><button key={n} style={{...btn,textAlign:'left'}} onClick={()=>setBulkLanguage(n)}>{n}</button>)}<button style={btn} onClick={()=>addLanguage(resolveLanguage(bulkLanguage))}>Add language to {editIds.length} {editIds.length===1?'player':'players'}</button></>}
         {bulkAction==='relationships'&&<>
           {selectedIds().length>1&&<div style={{display:'grid',gap:5}}><label style={{fontSize:12}}><input type="radio" checked={bulkRelationshipMode==='each'} onChange={()=>setBulkRelationshipMode('each')}/> Link selected players to each other</label><label style={{fontSize:12}}><input type="radio" checked={bulkRelationshipMode==='others'} onChange={()=>setBulkRelationshipMode('others')}/> Add teammates to all selected players</label></div>}
           {(bulkRelationshipMode==='others'||selectedIds().length===1)&&<><input aria-label="Find teammates" placeholder="Search username or Player ID" value={teammateQuery} onChange={e=>setTeammateQuery(e.target.value)} style={{...btn,width:'100%',boxSizing:'border-box'}}/>{teammateMatches.map(p=><button key={p.id} style={{...btn,textAlign:'left'}} onClick={()=>{setTeammateIds(v=>[...v,p.id]);setTeammateQuery('')}}>+ {p.name} · {p.id}</button>)}{teammateIds.map(id=><div key={id} style={{display:'flex',alignItems:'center',justifyContent:'space-between',fontSize:12}}><span>{entries.find(p=>p.id===id)?.name}</span><button aria-label={'Remove '+id} style={btn} onClick={()=>setTeammateIds(v=>v.filter(x=>x!==id))}>×</button></div>)}</>}
           {selectedIds().length===1&&relatedTo(selectedIds()[0]).map(id=><div key={id} style={{display:'flex',alignItems:'center',justifyContent:'space-between',fontSize:12}}><span>{entries.find(p=>p.id===id)?.name||id}</span><button style={btn} aria-label={'Unlink '+id} onClick={()=>removeTeammate(selectedIds()[0],id)}>×</button></div>)}
           <button style={btn} onClick={applyBulkRelationships}>Save teammates</button>
         </>}
         {bulkAction==='remove'&&<><span style={{fontSize:12}}>Remove {bulkSelected.length} registrations? Profiles are retained.</span><button data-role-feedback style={{...btn,color:'#f1a9a9'}} onClick={bulkRemove}>Confirm removal</button></>}
       </div>}
     </div>}
   </div>
  </>}
  {(view==='teams'||view==='buildings')&&<>
   {(assignedCount>0||view==='buildings')&&<div style={{...style,padding:12}}>
    <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:10}}><strong>Team balance</strong><span style={{fontSize:12,color:'#a9bfd0'}}>{assignedCount}/{joined.length} assigned</span></div>
    <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(68px,1fr))',gap:7}}>{colours.map(c=><button key={c} onClick={()=>{setMoving(null);setSelected(null);if(view==='teams')jumpToTeam(c);else setFocusTeam(c)}} style={{...btn,minWidth:0,padding:'10px 3px',borderColor:focusTeam===c?teamColors[c]:'#40546a',background:focusTeam===c?'#263b50':'#1a2b40'}}><div style={{height:4,background:teamColors[c],borderRadius:4,marginBottom:8}}/><div style={{fontSize:11}}>{c}</div><div style={{fontSize:13,marginTop:3}}>{teamTotals[c]?format(teamTotals[c]):'—'}</div></button>)}</div>
    <div style={{fontSize:12,color:'#a9bfd0',marginTop:10}}>{!assignedCount?'Generate teams to see balance':missingPower.length?'Missing troop power for '+missingPower.length+' player(s). Balance is provisional.':balanceSpread+'% spread between strongest and weakest team'}</div>
   </div>}
   {view==='teams'&&<>
    <section style={style} aria-label="Squad Balancer" className="squad-config">
      <h3>Squad Balancer</h3>
      <p>{eligibleSquad.length} eligible combatants{missingPower.length>0?' · '+missingPower.length+' missing troop power':''}</p>
      <span id="squad-team-count">Number of teams</span>
      <div className="squad-count" role="group" aria-labelledby="squad-team-count">
        {[2,3,4,5,6].map(count=><button key={count} type="button" style={btn} aria-pressed={count===teamCount} disabled={count<leaders.length} onClick={()=>{setTeamCount(count);setConfirmGenerate(false);}}>{count}</button>)}
      </div>
      {eligibleSquad.length>0&&<><span id="squad-leader-label">Team leaders (optional) · {leaders.length}/{teamCount}</span>
      <div className="squad-leaders" role="group" aria-labelledby="squad-leader-label">
        {eligibleSquad.map(player=><button key={player.id} type="button" style={btn} aria-pressed={leaders.includes(player.id)} disabled={!leaders.includes(player.id)&&leaders.length>=teamCount}
          onClick={()=>{setLeaderIds(leaders.includes(player.id)?leaders.filter(id=>id!==player.id):[...leaders,player.id]);setConfirmGenerate(false);}}>{player.name}</button>)}
      </div></>}
      {eligibleSquad.length<teamCount&&<small>Register at least {teamCount} eligible combatants to balance {teamCount} teams.</small>}
      <button type="button" className="squad-primary" style={btn} disabled={eligibleSquad.length<teamCount} onClick={()=>{setSwapOpen(false);if(assignedCount)setConfirmGenerate(true);else autoTeams();}}>Auto-Balance {teamCount} Teams</button>
      {confirmGenerate&&<div className="squad-confirm"><p>Rebalance the current teams? Locked and manually moved players stay assigned.</p>
        <button type="button" style={btn} onClick={()=>autoTeams()}>Confirm rebalance</button>
        <button type="button" style={btn} onClick={()=>setConfirmGenerate(false)}>Cancel</button>
      </div>}
      <details><summary>Settings</summary>
        <label><input type="checkbox" checked={preferencesEnabled} onChange={e=>setPreferencesEnabled(e.target.checked)}/> Consider languages and preferred teammates</label>
        {assignedCount>0&&<div className="squad-advanced">
          <button type="button" style={btn} onClick={()=>autoTeams(true)}>Add unassigned players only</button>
          <button type="button" style={btn} onClick={()=>{setSwapFrom(colours[0]);setSwapTo(colours[1]);setSwapOpen(v=>!v);setConfirmGenerate(false)}}>Swap teams</button>
        </div>}
      </details>
    </section>
    {swapOpen&&<section aria-label="Swap teams" style={style}><strong>Swap entire teams</strong><p style={{fontSize:12,color:'#a9bfd0'}}>Players exchange colours. Buildings and colour-specific instructions stay in place.</p><div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8}}>{[[swapFrom,setSwapFrom,'First team'],[swapTo,setSwapTo,'Second team']].map(([value,set,label])=><label key={label}>{label}<select aria-label={label} style={{...btn,width:'100%'}} value={value} onChange={e=>set(e.target.value)}>{colours.map(c=><option key={c} value={c}>{c} · {active.filter(p=>teams[p.id]===c).length} players</option>)}</select></label>)}</div><div style={{display:'flex',gap:8,marginTop:12}}><button style={btn} onClick={()=>setSwapOpen(false)}>Cancel</button><button style={{...btn,background:'#f5ad38',color:'#101b28'}} disabled={swapFrom===swapTo||!colours.includes(swapFrom)||!colours.includes(swapTo)} onClick={swapTeams}>Swap {swapFrom} and {swapTo}</button></div></section>}
    {joined.some(p=>!teams[p.id])&&<div style={{...style,borderColor:'#B78B45'}}><h3 style={{margin:'0 0 12px'}}>Unallocated players <span style={{fontSize:13,color:'#a9bfd0'}}>({joined.filter(p=>!teams[p.id]).length})</span></h3>{joined.filter(p=>!teams[p.id]).map(p=><div key={p.id} style={{display:'flex',gap:8,alignItems:'center',marginBottom:8}}><div style={{flex:1,minWidth:0}}><div style={{display:'flex',gap:9,alignItems:'center'}}><PlayerAvatar player={avatarFor(p)} size={36}/><div><strong style={{fontSize:14}}>{p.name}</strong><div style={{fontSize:12,color:'#a9bfd0'}}>{p.power?format(p.power)+' '+metric.toLowerCase():'Missing troop power'}{p.tierScore!==null?' · Tier score '+p.tierScore:''}</div></div></div></div><select aria-label={'Assign '+p.name+' to team'} defaultValue="" onChange={e=>{if(e.target.value)assign(p.id,e.target.value)}} style={{...btn,maxWidth:130}}><option value="" disabled>Assign</option>{colours.map(c=><option key={c} value={c}>{c}</option>)}</select></div>)}</div>}
    {colours.map(c=><div key={c} data-team-card={c} ref={el=>{teamRefs.current[c]=el}} style={{...style,scrollMarginTop:20,borderTop:'4px solid '+teamColors[c]}}><div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:12}}><div onClick={()=>setExpanded(v=>({...v,[c]:v[c]===false}))} style={{cursor:'pointer'}}><h2 style={{fontSize:19,margin:0,color:teamColors[c]}}>{teamTitle(c)} team {expanded[c]!==false?'⌃':'⌄'}</h2><span style={{fontSize:12,color:'#a9bfd0'}}>{active.filter(p=>teams[p.id]===c).length} players · {format(teamTotals[c])} recorded power</span></div><button style={{...btn,padding:'8px'}} onClick={()=>copyShare(active.filter(p=>teams[p.id]===c).map(p=>p.name).join('\n'))}>Copy</button></div>
    <label style={{display:'block',fontSize:12,color:'#a9bfd0',marginBottom:8}}>Team name<input aria-label={'Name for '+c+' team'} value={teamNames[c]??c} onChange={e=>setTeamNames(v=>({...v,[c]:e.target.value}))} onBlur={e=>saveTeamName(c,e.target.value)} style={{...btn,width:'100%',boxSizing:'border-box',marginTop:4}}/></label>{expanded[c]!==false&&active.filter(p=>teams[p.id]===c).map(p=><div key={p.id} className="squad-member"><div style={{display:'flex',alignItems:'center',gap:8}}><div style={{flex:1,minWidth:0,overflowWrap:'anywhere'}}><strong style={{fontSize:14}}>{p.name}{saved.teamLeaders?.[c]===p.id?' · Leader':''}</strong><div style={{fontSize:12,color:p.power>0?'#a9bfd0':'#f5bd5b'}}>{p.hasPower?format(p.power)+' '+metric.toLowerCase():'Missing troop power'}</div>{p.tierScore!==null&&<div style={{fontSize:12,color:'#83B5CE'}}>Tier strength score · {p.tierScore}</div>}<PlayerChips languages={p.languages} teammates={teammateNames(p,active.filter(other=>teams[other.id]===teams[p.id]))}/></div><button type="button" aria-label={(locks[p.id]?'Unlock ':'Lock ')+p.name} aria-pressed={!!locks[p.id]} style={btn} onClick={()=>{
      const next={...locks};if(next[p.id])delete next[p.id];else next[p.id]=true;
      update({teamLocks:next},next[p.id]?'Assignment locked':'Assignment unlocked');
    }}>{locks[p.id]?'Unlock':'Lock'}</button><button disabled={!!locks[p.id]} aria-label={'Move '+p.name+' to another team'} style={{...btn,padding:'8px 10px'}} onClick={()=>setMoving(moving===p.id?null:p.id)}>⇄</button></div>{moving===p.id&&<div role="group" aria-label={'Move '+p.name+' to'} style={{display:'flex',gap:6,flexWrap:'wrap',marginTop:10}}>{colours.filter(x=>x!==c).map(x=><button key={x} style={{...btn,padding:'8px',borderColor:teamColors[x]}} onClick={()=>{assign(p.id,x);setMoving(null);jumpToTeam(x)}}>{x}</button>)}</div>}</div>)}
    {expanded[c]!==false&&!active.some(p=>teams[p.id]===c)&&<p style={{fontSize:13,color:'#a9bfd0'}}>No players assigned to this team.</p>}</div>)}
    <div style={{...style,padding:14}}>
      <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:10,flexWrap:'wrap'}}>
        <div><h2 style={{fontSize:17,margin:'0 0 4px'}}>Team message</h2><span style={{fontSize:12,color:'#a9bfd0'}}>Edit before copying to alliance chat</span></div>
        <button type="button" style={{...btn,minHeight:36}} onClick={()=>{setTeamMessage(generatedTeamMessage());setTeamMessageOpen(true)}}>↻ Regenerate</button>
      </div>
      <button type="button" aria-expanded={teamMessageOpen} style={{...btn,width:'100%',marginTop:12,textAlign:'left',background:'#20344a'}} onClick={()=>setTeamMessageOpen(v=>!v)}>{teamMessageOpen?'Hide editable message':'Show editable message'}</button>
      {teamMessageOpen&&<><textarea aria-label="Editable team message" rows={12} value={teamMessage===null?generatedTeamMessage():teamMessage} onChange={e=>setTeamMessage(e.target.value)} style={{...btn,width:'100%',boxSizing:'border-box',resize:'vertical',marginTop:10,whiteSpace:'pre-wrap',lineHeight:1.6,fontWeight:500}}/>{teamMessage!==null&&teamMessage!==generatedTeamMessage()&&<p style={{fontSize:12,color:'#a9bfd0'}}>Custom edits remain until you regenerate.</p>}</>}
      <button type="button" style={{...btn,width:'100%',marginTop:10,background:'#f5ad38',color:'#101b28',borderColor:'#eab14f'}} onClick={copyTeamMessage}>Copy team message</button>
    </div>
   </>}
   {view==='buildings'&&isFoundry&&<>
    <p style={{fontSize:12,color:'#9ab1c3',margin:'0 0 12px'}}>Drag a player into a building, or select their name and choose a destination.</p>
    <h2 style={{fontSize:19,color:teamColors[focusTeam],margin:'0 0 12px'}}>{focusTeam} team · opening assignments</h2>
    {buildings[focusTeam].map(b=>{const list=active.filter(p=>teams[p.id]===focusTeam&&validAssignments[p.id]===b);return <div key={b} data-foundry-building={b} onDragOver={e=>{if(dragging)e.preventDefault()}} onDrop={e=>{e.preventDefault();if(dragging){move(dragging,b);setDragging(null)}}} style={{...style,borderColor:dragging?teamColors[focusTeam]:selected?teamColors[focusTeam]:'#30465a'}}><div style={{display:'flex',justifyContent:'space-between',gap:8,alignItems:'center'}}><strong>{b}</strong><span style={{fontSize:12,color:'#a9bfd0'}}>{list.length} players · {format(total(list))}</span></div><div style={{display:'flex',gap:7,flexWrap:'wrap',marginTop:12}}>{list.map(p=><button key={p.id} draggable onDragStart={e=>{setDragging(p.id);e.dataTransfer.setData('text/plain',p.id)}} onDragEnd={()=>setDragging(null)} onClick={()=>setSelected(selected===p.id?null:p.id)} style={{...btn,padding:'8px 10px',userSelect:'none',WebkitUserSelect:'none',touchAction:'manipulation',borderColor:selected===p.id?teamColors[focusTeam]:'#40546a'}}><span aria-hidden="true" onPointerDown={e=>{if(e.pointerType==='touch'){e.stopPropagation();touchDrag.current={id:p.id,building:b};e.currentTarget.setPointerCapture(e.pointerId);setDragging(p.id)}}} onPointerUp={e=>{if(e.pointerType==='touch'){e.stopPropagation();finishTouchDrag(e)}}} onPointerCancel={()=>{touchDrag.current=null;setDragging(null)}} style={{display:'inline-block',padding:'3px 7px',touchAction:'none',cursor:'grab',userSelect:'none',WebkitUserSelect:'none'}}>⠿</span> {p.name}</button>)}</div>{selected&&active.some(p=>p.id===selected&&validAssignments[p.id]!==b)&&<button style={{...btn,width:'100%',marginTop:10}} onClick={()=>move(selected,b)}>Move selected player here</button>}</div>})}
    {joined.some(p=>!validAssignments[p.id])&&<div style={style}><strong>Unallocated players</strong><div style={{display:'flex',gap:6,flexWrap:'wrap',marginTop:10}}>{joined.filter(p=>!validAssignments[p.id]).map(p=><button key={p.id} style={{...btn,padding:'8px',borderColor:selected===p.id?teamColors[focusTeam]:'#40546a'}} onClick={()=>setSelected(p.id)}>{p.name}</button>)}</div></div>}
    <div style={style}><h2 style={{fontSize:18,margin:'0 0 8px'}}>Share assignments</h2><p style={{fontSize:12,color:'#a9bfd0'}}>Messages for alliance chat. Previews follow your current building assignments.</p>{shareMessages.map(([label,message],index)=>{const stats=messageStats(message);return <div key={label} style={{borderTop:'1px solid #30465a',padding:'12px 0'}}><div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:8}}><strong>Message {index+1} · {label}</strong><button style={btn} onClick={()=>copyShare(message)}>Copy</button></div>{index===2&&<label style={{display:'block',fontSize:12,color:'#a9bfd0',marginTop:10}}>Edit instructions<textarea aria-label="Foundry instructions" value={instructions} onChange={e=>setInstructions(e.target.value)} onBlur={e=>saveInstructions(e.target.value)} rows={3} style={{...btn,width:'100%',boxSizing:'border-box',marginTop:5,resize:'vertical'}}/></label>}<pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere',fontFamily:'inherit',fontSize:12,lineHeight:1.65,background:'#0d1b2c',padding:12,borderRadius:10}}>{message}</pre><div style={{fontSize:12,color:'#a9bfd0',textAlign:'right'}}>{stats.characters} characters · {stats.lines} lines</div></div>})}</div>
   </>}
  </>}
 </section>;
}
