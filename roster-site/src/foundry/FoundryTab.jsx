import {Relationships} from '../../../src/components/players/Relationships.jsx'
import {components,conflicts,participants} from '../../../src/services/relationships.js'
import {PlannerChoice,PlannerHeading,PlannerSelectionCount} from '../planner/PlannerControls.jsx';
import {copyPlannerText} from '../planner/copyPlannerText.js';
import {createPlannerUndo,undoPlannerChange} from '../planner/plannerUndo.js';
import './legionRoster.css';
import {RegistrationWorkspace,readRegistrationDraft,registrationDraftKey} from './RegistrationWorkspace.jsx';
import {balanceEventSquads} from './balanceEventSquads.js';
import {RosterScreenshotImport} from './RosterScreenshotImport.jsx';
import {foundryShareMessages,foundryMessageStats,FOUNDRY_DEFAULT_INSTRUCTIONS} from './foundryShare.js';
import {useMemo,useState,useRef,useEffect} from 'react';
import {PlayerAvatar} from '../../../src/components/players/PlayerAvatar.jsx';
import {playerAvatarUrl} from '../../../src/services/playerAvatarService.js';
import {playerSearchFields} from '../../../src/services/playerNames.js';
import {PlannerAttendance,PlannerSchedule} from './PlannerAttendance.jsx';
import {EVENT_NAMES,EVENT_LIMITS,REGISTRATION_ROLES,isParticipant,TEAM_NAMES,plannerAlliances,eventStart,attendanceOpen,recentNoShow,formatPlannerPower} from '../../../src/services/eventPlanner.js';
import {archiveEventAction,eventLifecycle,LIFECYCLE_LABELS} from '../../../src/services/eventLifecycle.js';
import {StartCycleSheet} from '../events/StartCycleSheet.jsx';
import {PlannerContextBar,ResetDraftDialog} from './PlannerContextBar.jsx';
import {PlanReview} from './PlanReview.jsx';
import {TeamsWorkspace} from './TeamsWorkspace.jsx';
import {applyTeamOp,teamDefs,registrationChanges,planReadiness} from '../../../src/services/teamPlanning.js';
import {formatTroopPower,saveStatus,compareTeams,formatPowerDifference,formatPercentage,planStage} from '../../../src/services/troopPower.js';
import {registrationImpact,impactMessage} from '../../../src/services/registrationImpact.js';
import './plannerContext.css';
import {gameLanguageName,gameLanguageCode,recordedLanguageNames} from '../../../src/services/gameLanguageService.js';
const supportedLanguageCodes=new Set(['en','ko','zh-TW','zh-CN','tr','ar','ru','es','pl','uk','it','fr','ka','de','pt','ja']);
const languageOptions=['English','Korean','Traditional Chinese','Simplified Chinese','Turkish','Arabic','Russian','Spanish','Polish','Ukrainian','Italian','French','Georgian','German','Portuguese','Japanese'];
const languageAliases={kr:'ko',kor:'ko',eng:'en',tw:'zh-TW',cn:'zh-CN',ua:'uk',jp:'ja',geo:'ka'};
const resolveLanguage=value=>{const raw=String(value||'').trim();if(!raw)return null;const alias=languageAliases[raw.toLowerCase()];const names={'traditional chinese':'zh-TW','simplified chinese':'zh-CN',georgian:'ka'};return alias||names[raw.toLowerCase()]||gameLanguageCode(raw)};
const languageLabel=value=>gameLanguageName(value)||String(value||'');
const teamColors={Blue:'#397DB6',Yellow:'#D8A13C',Green:'#348D68',Pink:'#F05A9D',Purple:'#B28DEC',Teal:'#50B4BD'};
import {buildingSlots,exchangeBuildings} from './buildingSlots.js';
import {StrategyView,PlanView,ReviewView,NextAction,useBattleEdits,WorkspaceFooter,usePref} from './battle/BattleWorkspace.jsx';
import {readiness as battleReadiness} from '../../../src/services/foundry/plan.js';
import {libraryOf,saveStrategy,deleteStrategy} from '../../../src/services/foundry/library.js';
import {battleOf,resolve as resolveBattle} from '../../../src/services/foundry/strategy.js';
import {BattleMap} from './battle/BattleMap.jsx';
import {suggestLeaders} from '../../../src/services/foundry/intelligence.js';
import {newOperationId} from '../../../src/services/importOperations.js';
const style={background:'#142438',border:'1px solid #30465a',borderRadius:16,padding:12,marginBottom:10};
const btn={border:'1px solid #40546a',borderRadius:12,background:'#21354b',color:'#e9f2fa',padding:'9px 12px',minHeight:40,fontWeight:650,cursor:'pointer'};
const name=p=>p.username||p.alias||p.name||String(p.fid||p.id);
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
  <input autoFocus  id={'foundry-power-'+player.id} aria-label={metric+' for '+player.name} inputMode="numeric" type="text" value={focused?value:latest} onFocus={()=>{setValue(latest);setFocused(true)}} onChange={e=>{setValue(e.target.value);setError(false)}} onBlur={commit} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();if(e.key==='Escape'){cancel.current=true;setValue(latest);e.currentTarget.blur()}}} style={{width:'100%',boxSizing:'border-box',height:32,minHeight:32,padding:'4px 6px',fontSize:13,fontWeight:600,textAlign:'center',fontVariantNumeric:'tabular-nums',color:'#eef5fc',background:'#20344a',border:'1px solid '+(error?'#f1a9a9':'#496077'),borderRadius:999}} placeholder="0"/>
  {error&&<span role="alert" style={{fontSize:10,color:'#f1a9a9'}}>Whole number only</span>}
 </div>;
}
export function FoundryTab({players=[],attendancePlayers=players,attendanceRevision,kind='foundry',chosen,legion,changeSelection,storedAlliances=[],organisers,cycles,cycleValue,onCycle,sharedFoundry={},
  otherPlan,otherLegion,eventRegistrations,onChangeRoles,onValidateRegistration,onSaveRegistration,onRoleFeedback,onSaveScreenshotPowers,importSaver,onRememberOcrAlias,screenshotStorage,onSaveFoundry,onUndo,onSaveTroopPower,onAttendance,attendanceView,initialView,onAttendanceView,onNewEvent,onLifecycle,onResetPlanner,teamworkPreferences={},onSaveTeamworkPreferences,onUpdatePlayerLanguage,onOpenPlayerProfile,extractionInstructions,onSaveExtractionInstructions,onTeamOp=()=>{},syncState,saveState,onRetrySync,onBattleOp,archives=[]}){
 const title=EVENT_NAMES[kind],isFoundry=kind==='foundry',metric=isFoundry?'Troop power':'Canyon Clash power';
 const limits=EVENT_LIMITS[kind];
 const colours=TEAM_NAMES.slice(0,sharedFoundry.teamCount||4);
 const {teams:orderedTeams,buildings}=buildingSlots(colours,sharedFoundry.buildingOrder);
 const buildingsFor=count=>buildingSlots(TEAM_NAMES.slice(0,count),sharedFoundry.buildingOrder).buildings;
 const [swapping,setSwapping]=useState(false),teamDrag=useRef(null);
 const exchange=(from,to)=>{
  setSwapping(false);teamDrag.current=null;
  const patch=exchangeBuildings(saved,colours,from,to);
  if(!patch)return;
  setSelected(null);setMoving(null);setFocusTeam(from);
  update(patch,teamTitle(from)+' and '+teamTitle(to)+' swapped buildings');
 };
 const format=n=>formatTroopPower(n,kind);
 const saved=sharedFoundry||{};
 const [view,setView]=useState(attendanceView?'attendance':initialView==='attendance'?'players':initialView||'players'),[query,setQuery]=useState('');
 const [paste,setPaste]=useState(''),[showPaste,setShowPaste]=useState(false),[impact,setImpact]=useState(null),[selected,setSelected]=useState(null);
 const [undo,setUndoState]=useState(null),undoRef=useRef(null);
 const setUndo=value=>{undoRef.current=value;setUndoState(value)};
 // Brief, contextual feedback. A routine success is a toast that clears itself; it never becomes a banner.
 const [toast,setToast]=useState(null),toastTimer=useRef(null);
 const [teamSave,setTeamSave]=useState('saved');
 const hideToast=()=>{clearTimeout(toastTimer.current);setToast(null)};
 const say=(text,action=null)=>{
  clearTimeout(toastTimer.current);
  if(!text){setToast(null);return}
  setToast({text,action,key:Date.now()+Math.random()});
  toastTimer.current=setTimeout(()=>{setToast(null);if(action)setUndo(null)},action?8000:4500);
 };
 useEffect(()=>()=>clearTimeout(toastTimer.current),[]);
 const setNotice=text=>say(text,undoRef.current&&text?{label:'Undo',run:()=>undoChangeRef.current?.()}:null);
 const undoChangeRef=useRef(null);
 const notifyTeams=(text,opts)=>say(text,opts?.undo?{label:'Undo',run:opts.undo}:null);
 const [plannerMenu,setPlannerMenu]=useState(false);
 const [startSheet,setStartSheet]=useState(null),[resetOpen,setResetOpen]=useState(false),[historyOpen,setHistoryOpen]=useState(false);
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
 const [registrationOpen,setRegistrationOpen]=useState(false);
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
  const map=new Map(players.map(p=>{const id=String(p.id??p.fid??name(p));const reading=saved.powerByPlayer?.[id];const hasPower=reading!=null&&reading!==''&&Number.isFinite(Number(reading));return [id,{id,name:name(p),power:hasPower?Number(reading):null,hasPower,rank:rank(p),alliance:alliance(p),matched:true,tierScore:tierScore(p),furnaceLevel:p.furnaceLevel??p.furnace??p.furnace_level??null,cityPower:p.cityPower??p.powerLevel??p.power??null,languages:recordedLanguageNames(p),playerId:p.fid,fid:p.fid,nickname:p.alias||p.nickname,ocrAliases:Array.isArray(p.ocrAliases)?p.ocrAliases:[],avatarUrl:playerAvatarUrl(p),searchFields:[...playerSearchFields(p),p.id,p.nickname].filter(Boolean).map(String),recentNoShow:recentNoShow(p.plannerAttendance,eventStart(saved.date,saved.time),kind)}]}));
  for(const p of saved.imports||[]){const current=map.get(p.id);map.set(p.id,current?{...current,power:saved.powerByPlayer?.[p.id]??p.power??current.power,hasPower:(saved.powerByPlayer?.[p.id]??p.power)!=null||current.hasPower}:{...p,hasPower:p.power!=null,alliance:p.alliance||'Unassigned',matched:false});}
  return [...map.values()].sort((a,b)=>b.power-a.power||a.name.localeCompare(b.name));
 },[players,kind,saved.imports,saved.powerByPlayer,saved.date,saved.time]);
 const alliances=plannerAlliances([...entries.map(p=>p.alliance),...storedAlliances,chosen]);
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
 const update=(patch,msg,powers)=>{
  const next={...saved,...patch};
  if(patch.teams&&conflicts(next,teamworkPreferences).length)return setNotice('Review relationships in Teams before moving these players.');
  setUndo(!powers?.length&&onUndo?createPlannerUndo(saved,next):null);
  onSaveFoundry?.(next,powers);if(msg)setNotice(msg);else say('');
 };
 const undoChange=async()=>{
  const previous=undo;
  setUndo(null);
  if(!undoPlannerChange(saved,previous)){setNotice('This plan has changed. Review the latest version first.');return;}
  try{
   const result=await onUndo(previous);
   if(result?.error)throw Error('Couldn’t undo');
   if(result?.changed===false){setNotice('This plan has changed. Review the latest version first.');return;}
   setNotice(result?.deviceOnly||result?.changed?'Change undone':'Change undone');
  }catch{setNotice('Couldn’t undo the last change.');}
 };
 undoChangeRef.current=undoChange;
 const teamTitle=c=>(teamNames[c]||c).trim()||c;
 const teamColour=c=>teamDefs(saved).find(d=>d.id===c)?.colour||teamColors[c];
 const showImpact=after=>{
  const found=after?registrationImpact(saved,after):null;
  if(!found?.relevant){setImpact(null);return false;}
  setImpact({message:impactMessage(found,teamTitle),teams:found.teams,kept:found.kept});return true;
 };
 const commitRoles=changes=>{
  if(changes.some(change=>!entries.some(p=>p.id===change.id&&p.matched))){setNotice('Select a player from the list.');return false;}
  const result=onChangeRoles(changes);
  if(result.error){setNotice(result.error);return false;}
  onRoleFeedback?.();
  const moved=changes.filter(change=>change.moveFrom).length;
  setUndo(onUndo?result.undo:null);
  const shown=showImpact(result.after);
  setNotice(shown?'':moved?moved+' '+(moved===1?'player moved':'players moved'):'Registration changed');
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
 useEffect(()=>{setRegistrationOpen(false);setPowerOpen(false);setPowerDraft({});setRosterAction('');},[chosen,legion,kind,saved.occurrenceId]);
 const selectPlannerContext=(tag,number)=>{if(tag===chosen&&number===legion)return;if(powerOpen&&!window.confirm('Leave without saving troop power?'))return;changeSelection(tag,number);};
 const toggleRosterAction=action=>{
  if(powerOpen&&!window.confirm('Leave without saving troop power?'))return;
  setPowerOpen(false);setRosterAction(current=>current===action?'':action);
 };
 const draftKey=registrationDraftKey(kind,chosen,legion,saved.occurrenceId);
 const beginRegistration=()=>{setPowerOpen(false);setRosterAction('');setRegistrationOpen(true);};
 const hasRoster=joined.length+subs.length>0;
 const hasRegistrationDraft=!!readRegistrationDraft(draftKey);
 const start=eventStart(saved.date,saved.time);
 const registrationStarted=!!start&&Date.parse(start)<=Date.now();
 const localIds=new Set(allianceEntries.map(player=>player.id));

 const eligibleSquad = joined.filter(player=>!elsewhereFor(player.id).length);
 const leaders = leaderIds.filter(id=>eligibleSquad.some(player=>player.id===id));
 const locks = saved.teamLocks ?? {};
 const autoTeams=(preserveAll=false)=>{
  const result=balanceEventSquads({players:eligibleSquad,count:teamCount,leaderIds:leaders,plan:saved,preferences:teamworkPreferences,preserveAll,preferencesEnabled});
  if(result.error){setNotice(result.error);return;}
  if(eligibleSquad.length!==joined.length){setNotice('Some players are registered twice. Fix this before balancing teams.');return;}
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
 const applyBulkRelationships=()=>{const ids=selectedIds();if(!ids.length)return;const existing=Array.isArray(teamworkPreferences.pairs)?teamworkPreferences.pairs:[];const key=p=>Array.isArray(p)?p.map(String).sort().join('|'):'';const additions=[];if(bulkRelationshipMode==='each'){for(let i=0;i<ids.length;i++)for(let j=i+1;j<ids.length;j++)additions.push([ids[i],ids[j]])}else{for(const id of ids)for(const teammate of teammateIds)if(id!==teammate)additions.push([id,teammate])}if(!additions.length){setNotice('Choose at least one teammate');return}if(additions.some(pair=>teamworkPreferences.rules?.[JSON.stringify(pair.map(String).sort())]))return setNotice('Edit the existing mandatory relationship first.')
 const keys=new Set(existing.map(key));const pairs=[...existing];for(const pair of additions){if(!keys.has(key(pair))){pairs.push(pair);keys.add(key(pair))}}onSaveTeamworkPreferences?.({...teamworkPreferences,pairs});setNotice('Teammate preferences updated');closeEditor();setBulkSelected([]);setBulkMode(false)};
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
  if(teams[id]!==colour){
    const group=components(participants(saved),teamworkPreferences).group.get(id)||[id]
    if(group.length>1&&!window.confirm('Move '+group.map(x=>joined.find(p=>p.id===x)?.name||x).join(', ')+' to '+teamTitle(colour)+'?'))return
    const op={type:'move',id:crypto.randomUUID(),playerId:id,to:colour,building,expectedRevision:saved.teamRevision||0}
    const result=applyTeamOp(saved,op,{buildings,prefs:teamworkPreferences})
    if(result.status!=='applied')return setNotice(result.message||'Check team leaders, locks and relationships before moving.')
    onTeamOp(op,buildings);setSelected(null);return
  }
  const teamLeaders=Object.fromEntries(Object.entries(saved.teamLeaders??{}).filter(([team,leader])=>leader!==id||team===colour));
  update({teams:{...teams,[id]:colour},assignments:{...assignments,[id]:building},teamLeaders,manualTeams:{...saved.manualTeams,[id]:true}},'Building updated');
  setSelected(null);
 };
 const generatedTeamMessage=()=>colours.map(c=>c.toUpperCase()+' TEAM\n'+joined.filter(p=>teams[p.id]===c).sort((a,b)=>b.power-a.power||a.name.localeCompare(b.name)).map(p=>p.name).join(', ')).join('\n\n');
 const copyTeamMessage=async()=>{const message=teamMessage===null?generatedTeamMessage():teamMessage;setNotice(await copyPlannerText(message)?'Team message copied':'Copy failed. Select the text and copy manually.');};
 const shareMessages=foundryShareMessages({teamNames,buildings,active,teams,assignments:validAssignments,instructions,colours});
 const messageStats=foundryMessageStats;
 const copyShare=async message=>{if(conflicts(saved,teamworkPreferences).length)return setNotice('Resolve relationship conflicts before sharing.');setNotice(await copyPlannerText(message)?'Message copied':'Copy failed. Select the preview and copy manually.');};
 const saveTeamName=(c,value)=>{const next={...teamNames,[c]:value};setTeamNames(next);update({teamNames:next},'Team name updated')};
 const saveInstructions=value=>{setInstructions(value);update({shareInstructions:value},'Instructions updated')};
 const total=arr=>arr.reduce((n,p)=>n+p.power,0);
 const teamTotals=Object.fromEntries(colours.map(c=>[c,total(active.filter(p=>teams[p.id]===c))]));
 const assignedCount=active.length;
 const missingPower=joined.filter(p=>!p.hasPower);
 const buildingCompare=compareTeams(teamDefs(saved),Object.fromEntries(colours.map(c=>{const members=active.filter(p=>teams[p.id]===c);return [c,{count:members.length,power:teamTotals[c],missing:members.filter(p=>!p.hasPower).length}]})));
 const renderRosterPlayer=p=>{
  const role=activeRole(p.id),elsewhere=elsewhereFor(p.id)[0];
  const label=elsewhere?assignmentLabel(elsewhere):isParticipant(role)?assignmentLabel({alliance:chosen,legion,role}):roleTitle(role);
  const nextRole=elsewhere?'join':role==='join'?'sub':role==='sub'?'':'join';
  const isSelected=bulkSelected.includes(p.id);
  return <div key={p.id} className="legion-player" data-compact={isFoundry||undefined} data-relationship={p.id} data-selected={bulkMode&&isSelected}>
    {bulkMode&&p.matched&&<button type="button" className="legion-card-select" aria-label={'Select '+p.name}
      aria-pressed={isSelected} onClick={()=>setBulkSelected(ids=>ids.includes(p.id)?ids.filter(id=>id!==p.id):[...ids,p.id])}/>}
    <div className="legion-player-main">
      <div className="legion-player-identity">
        <PlayerAvatar player={avatarFor(p)} size={36}/>
        <div style={{minWidth:0}}>
          {bulkMode?<strong>{p.name}</strong>:<button type="button" className="legion-player-name" aria-label={'Open profile for '+p.name} onClick={()=>onOpenPlayerProfile?.(p.id)}>{p.name}</button>}
          <small className="legion-player-context" data-matched={p.matched||undefined}>{p.alliance} · {p.rank}{!p.matched?' · Needs matching':''}</small>
          {bulkMode?<small className="legion-player-context">{p.hasPower?format(p.power):'Power not recorded'}</small>:editingPower===p.id?<InlinePower player={p} metric={metric} onClose={()=>setEditingPower(null)} onSave={(id,value)=>{onSaveTroopPower?.(id,value);setNotice('Troop power updated for '+p.name)}}/>:
            <button type="button" className="legion-player-power" aria-label={'Edit '+metric.toLowerCase()+' for '+p.name} onClick={()=>setEditingPower(p.id)}>{p.hasPower?format(p.power):'—'}</button>}
          <PlayerChips languages={p.languages}/>{!bulkMode&&<Relationships id={p.id} prefs={teamworkPreferences} people={players} save={onSaveTeamworkPreferences} issues={conflicts(saved,teamworkPreferences)}/>}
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
      {onSaveTeamworkPreferences&&<button type="button" style={btn} onClick={e=>{e.currentTarget.closest('.legion-player').querySelector('.rel-dialog')?.showModal();setManaging(null)}}>Relationships</button>}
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
 const stageNow=eventLifecycle(saved,{now:Date.now()}),canArchive=stageNow==='completed'&&attendanceOpen(eventStart(saved.date,saved.time),Date.now());
 // --- Foundry programme: one plan for strategy, map, timeline and instructions ---
 const battleState=battleOf(saved);
 const battleDefs=teamDefs(saved).filter(d=>colours.includes(d.id));
 const battleResolved=useMemo(()=>resolveBattle(battleState,colours),[saved.battle,saved.teamMeta,colours.length]);
 const nameMap=useMemo(()=>Object.fromEntries(entries.map(p=>[p.id,p.name])),[entries]);
 const memberCounts=Object.fromEntries(colours.map(c=>[c,joined.filter(p=>teams[p.id]===c).length]));
 const library=libraryOf(teamworkPreferences,kind,chosen);
 const battleNotify=(text,undoFn)=>say(text,undoFn?{label:'Undo',run:undoFn}:null);
 const battleEdits=useBattleEdits({slot:saved,onBattleOp:op=>onBattleOp?.(op),notify:battleNotify});
 const strategyOp=op=>{const result=op.type==='delete'?deleteStrategy(teamworkPreferences,kind,chosen,op.itemId):saveStrategy(teamworkPreferences,kind,chosen,op);
  if(result.status!=='applied'){say(result.reason==='stale'?'Another organiser changed this strategy. Review it first.':result.reason==='duplicate-name'?'Choose a different name.':'That strategy couldn’t be saved.');return false}
  onSaveTeamworkPreferences?.(result.prefs);say(op.type==='delete'?'Strategy deleted':'Strategy saved for future events');return true;};
 const planState=useMemo(()=>battleReadiness(saved,{players:joined,preferences:teamworkPreferences,names:nameMap,capacity:limits?.join??30}),[saved,joined,teamworkPreferences,nameMap]);
 const goStage=(stage,item)=>{if(item?.id==='power'){setParticipantsOnly(true);setRosterAction('power');setPowerOpen(true)}setView(stage==='players'?'players':stage);if(stage==='players'&&!joined.length)setRosterAction('add');requestAnimationFrame(()=>document.querySelector('.pc-bar')?.scrollIntoView({block:'start'}));};
 const runTeamOp=(partial,offset=0)=>onTeamOp({id:newOperationId(),...(['identity','reset-identity','undo','setup'].includes(partial.type)?{}:{expectedRevision:(saved.teamRevision||0)+offset}),...partial},buildingsFor(partial.count||colours.length));
 // Commit the registration and allocation together against the latest roster.
 // Truthful status: confirm the replacement only once the shared plan actually shows it.
 const [pendingReplace,setPendingReplace]=useState(null);
 const replacePlayer=(leavingId,option,info)=>{
  setPendingReplace({leaving:leavingId,id:option.id,team:info.team,leader:info.wasLeader,at:Date.now()});
  runTeamOp({type:'replace',leaving:leavingId,playerId:option.id,to:info.team});
 };
 useEffect(()=>{
  if(!pendingReplace)return;
  const done=registrations[pendingReplace.id]==='join'&&teams[pendingReplace.id]===pendingReplace.team&&registrations[pendingReplace.leaving]!=='join';
  if(done){say((nameMap[pendingReplace.id]||'Player')+' replaces '+(nameMap[pendingReplace.leaving]||'player')+' on '+teamTitle(pendingReplace.team)+'. Other teams are unchanged.'+(pendingReplace.leader?' Choose a new leader.':''));setPendingReplace(null);return}
  const timer=setTimeout(()=>{say('Couldn’t replace that player. The plan changed or a team rule blocks it. Nothing was changed.');setPendingReplace(null)},2500);
  return ()=>clearTimeout(timer);
 },[pendingReplace,registrations,teams]);
 // Leader suggestions use role factors (voice, strategy, reliability, language reach), not simply the strongest player.
 const suggestTeamLeaders=()=>{const named=[];for(const c of colours){if(saved.teamLeaders?.[c])continue;const members=joined.filter(p=>teams[p.id]===c);const pick=suggestLeaders(members,teamworkPreferences.players||{})[0];if(pick){runTeamOp({type:'leader',team:c,playerId:pick.id},named.length);named.push(teamTitle(c)+': '+(nameMap[pick.id]||pick.id))}}say(named.length?'Suggested leaders chosen. '+named.join(' · ')+'. Change them in Teams.':'Choose leaders in Teams.');};
 const [launch,setLaunch]=useState(null);
 // One-click build: once the suggested teams are applied, choose suggested leaders and open the battle plan.
 const [pendingBuilt,setPendingBuilt]=useState(false);
 useEffect(()=>{if(!pendingBuilt||!colours.some(c=>joined.some(p=>teams[p.id]===c)))return;setPendingBuilt(false);suggestTeamLeaders();setView('plan');say('Teams, leaders and building plan are ready. Check the plan, then review.');},[pendingBuilt,saved]);
 // V3: guidance is a personal preference remembered on this device, not a plan decision.
 const [guidance,setGuidance]=usePref('guidance','guided');
 const blocking=planState.items.find(i=>i.blocking)||null;
 // Leaders are the one decision with a one-step fix, offered beside the Teams primary rather than as a banner.
 const nextBar=view==='teams'&&planState.next?.id==='leaders'&&guidance!=='compact'?<NextAction readiness={planState} assist={guidance} onGo={goStage} view="teams" onSuggestLeaders={suggestTeamLeaders}/>:null;
 const footerProps={attention:blocking,onGo:goStage,assist:guidance};
 const plannerMenuItems=[
  {id:'new',label:'Plan next battle',onSelect:()=>setStartSheet('blank')},
  {id:'reuse',label:'Reuse a battle plan',onSelect:()=>setStartSheet('copy')},
  {id:'reset',label:'Start over',danger:true,disabled:!onResetPlanner,onSelect:()=>setResetOpen(true)},
  {id:'archive',label:'Archive battle',disabled:!canArchive,note:canArchive?'':'Available an hour after the start',onSelect:()=>{
    if(!window.confirm('Archive this battle? Its attendance and reliability history is kept.'))return;
    onLifecycle?.(archiveEventAction(screenshotStorage,{kind,alliance:chosen,legion}));setNotice('Battle archived');}},
  ...(isFoundry?[{id:'attendance',label:'Attendance',onSelect:()=>{setView('attendance');onAttendanceView?.(true);}},
   {id:'guidance',label:guidance==='compact'?'Show guidance':'Hide guidance',note:'Only on this device',onSelect:()=>{setGuidance(guidance==='compact'?'guided':'compact');setNotice(guidance==='compact'?'Guidance shown':'Guidance hidden');}}]:[]),
  {id:'history',label:'Event history',onSelect:()=>{onCycle?.(cycles?.find(c=>c.key!==cycleValue)?.key||cycleValue);}}
 ];
 const lifecycle=eventLifecycle(saved,{now:Date.now()});
 const changeSummary=registrationChanges(saved,allianceEntries);
 const teamsAssigned=joined.filter(p=>teams[p.id]&&colours.includes(teams[p.id])).length;
 const stage=planStage({hasTeams:teamsAssigned>0,changes:changeSummary.total>0||Object.keys(saved.teamVacancies||{}).length>0?1:0,foundry:isFoundry,
   unplacedBuildings:isFoundry?joined.filter(p=>teams[p.id]&&!saved.assignments?.[p.id]).length:0});
 const prep=lifecycle==='completed'?'Completed':lifecycle==='archived'?'Archived':!joined.length?'No players yet':stage.key==='create'?'Teams not created':stage.status;
 const battleLabel=start?new Intl.DateTimeFormat('en-GB',{weekday:'short',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZone:'UTC'}).format(new Date(start)).replace(',','')+' UTC':'No battle time';
 const sharedState=syncState==='unsaved'?undefined:syncState;
 const status=saveStatus({local:saveState==='failed'||syncState==='unsaved'?'failed':teamSave==='saving'?'saving':saveState==='saving'?'saving':'saved',shared:sharedState});
 const syncChip=<span className="pc-sync" role="status" aria-live="polite" data-sync-status={status.key} data-tone={status.tone}><i aria-hidden="true"/>{status.label}</span>;
 return <section className="pc-page" data-foundry-view={isFoundry?view:undefined} style={{padding:'10px 16px 110px',background:'var(--pc-page,#101720)',color:'var(--pc-page-text,#eef5fc)'}}>
  <PlannerContextBar title={title} kind={kind} status={prep} battle={battleLabel} sync={status.tone==='ok'?null:syncChip} cycles={cycles||[]} cycleValue={cycleValue} onCycle={onCycle||(()=>{})} onNewEvent={()=>setStartSheet('blank')}
    alliances={alliances} alliance={chosen} onAlliance={tag=>selectPlannerContext(tag,1)} legion={legion} onLegion={number=>selectPlannerContext(chosen,number)}
    presence={organisers} views={isFoundry?[['players','Players'],['strategy','Strategy'],['teams','Teams'],['plan','Plan'],['review','Review']]:[['players','Players'],['teams','Teams'],['attendance','Attendance']]} view={isFoundry&&view==='buildings'?'plan':isFoundry&&view==='attendance'?'review':view}
    onView={id=>{if(isFoundry)hideToast();setView(id);onAttendanceView?.(id==='attendance');}} menu={plannerMenuItems}/>
  {status.detail&&status.tone!=='ok'&&<p className="pc-syncnote" role="status" data-sync-note>{status.detail}{status.retry&&onRetrySync&&<button type="button" className="pc-link" onClick={onRetrySync}>Retry</button>}</p>}
  {impact&&<section role="status" aria-label="Registration changed" style={style}>
   <strong style={{color:'#f5bd5b'}}>Registration changed</strong>
   <p style={{margin:'6px 0',fontSize:14}}>{impact.message}</p>
   {impact.kept&&<small style={{color:'#a9bfd0'}}>{isFoundry?'Other teams and building assignments are kept.':'Other teams are kept.'}</small>}
   <div style={{display:'flex',gap:8,marginTop:8,flexWrap:'wrap'}}>
    {impact.teams.length>0&&<button type="button" style={btn} onClick={()=>{if(impact.teams.length===1)setFocusTeam(impact.teams[0]);setView(isFoundry?'buildings':'teams');setImpact(null);}}>{impact.teams.length===1?'Review '+teamTitle(impact.teams[0])+' team':'Review teams'}</button>}
    <button type="button" style={btn} onClick={()=>setImpact(null)}>Dismiss</button>
   </div></section>}
  {toast&&<div className="pc-toast" role="status" data-toast key={toast.key} onFocus={()=>clearTimeout(toastTimer.current)}><span>{toast.text}</span>{toast.action&&<button type="button" onClick={()=>{const run=toast.action.run;hideToast();run()}}>{toast.action.label}</button>}</div>}
  {resetOpen&&onResetPlanner&&<ResetDraftDialog event={title} cycle={cycles?.find(c=>c.key===cycleValue)?.label||'Current battle'} alliance={chosen} legion={legion} started={eventLifecycle(saved,{now:Date.now()})==='completed'}
    onCancel={()=>setResetOpen(false)} onConfirm={()=>{onResetPlanner(String(legion));setResetOpen(false);setUndo(null);endSelection();setConfirmMove(null);setManaging(null);setNotice('Planner cleared');}}/>}
  {startSheet&&onLifecycle&&<StartCycleSheet kind={kind} storage={screenshotStorage||{}} players={players} alliances={alliances} alliance={chosen} startWithCopy={startSheet==='copy'}
    onStart={onLifecycle} onOpen={(tag,number)=>{setUndo(null);endSelection();setConfirmMove(null);setManaging(null);selectPlannerContext(tag,number);setNotice('Battle planned');}} onClose={()=>setStartSheet(null)}/>}
  {isFoundry&&nextBar}
  {isFoundry&&view==='strategy'&&<StrategyView slot={saved} defs={battleDefs} teamIds={colours} edits={battleEdits} onTeamOp={runTeamOp} library={library} onStrategy={strategyOp} notify={battleNotify} archives={archives} onOpenTeams={action=>{hideToast();setLaunch(action);setView('teams')}} onOpenPlan={()=>setView('plan')} {...footerProps}/>}
  {isFoundry&&view==='plan'&&<><PlanView slot={saved} defs={battleDefs} teamIds={colours} edits={battleEdits} names={nameMap} memberCounts={memberCounts} notify={battleNotify} onReview={()=>setView('review')} {...footerProps}/>
    <p style={{maxWidth:1280,margin:'12px auto'}}><button type="button" className="fb-link" onClick={()=>setView('buildings')}>Player positions within teams</button></p></>}
  {isFoundry&&view==='review'&&<ReviewView slot={saved} defs={battleDefs} teamIds={colours} edits={battleEdits} names={nameMap} readiness={planState} entries={allianceEntries} prefs={teamworkPreferences} traits={teamworkPreferences.players||{}}
    title={title} alliance={chosen} legion={legion} kind={kind} onGo={goStage} onReplace={replacePlayer} notify={battleNotify} memberCounts={memberCounts} assist={guidance} attention={blocking}
    legacy={<details className="fb-card"><summary className="fb-muted">Player positions and announcements</summary><button type="button" className="fb-link" onClick={()=>setView('buildings')}>Open player positions and earlier share messages</button></details>}/>}
  {view==='attendance'&&<PlannerAttendance key={saved.occurrenceId} kind={kind} alliance={chosen} legion={legion}
    plan={saved} players={attendancePlayers} attendanceRevision={attendanceRevision} operations={screenshotStorage?.attendanceOperations} onAttendance={onAttendance} onOpenPlayerProfile={onOpenPlayerProfile}/>}
  {view==='players'&&<>
   {confirmMove&&<div className="legion-move-overlay"><div role="dialog" aria-modal="true" aria-label="Move players" className="legion-bulk-dialog legion-move-dialog"
     onKeyDown={event=>{if(event.key==='Escape')setConfirmMove(null)}}>
     <h2 style={{margin:'0 0 6px',fontSize:18}}>Move {confirmMove.changes.filter(change=>change.moveFrom).length===1?'player':'players'}?</h2>
     <ul>{confirmMove.changes.filter(change=>change.moveFrom).map(change=><li key={change.id}>
       <strong>{entries.find(player=>player.id===change.id)?.name||change.id}</strong>
       <div>From {change.moveFrom.alliance} · Legion {change.moveFrom.legion} {roleTitle(change.moveFrom.role)}</div>
       <div>To {chosen} · Legion {legion} {roleTitle(change.role)}</div>
     </li>)}</ul>
     {confirmMove.changes.some(change=>!change.moveFrom)&&<p>{confirmMove.changes.filter(change=>!change.moveFrom).length} other selected {confirmMove.changes.filter(change=>!change.moveFrom).length===1?'player':'players'} will also be updated.</p>}
     {confirmMove.error&&<p role="alert">{confirmMove.error}</p>}
     <div className="legion-bulk-buttons">
       <button type="button" autoFocus style={btn} onClick={()=>setConfirmMove(null)}>Keep as is</button>
       <button type="button" data-role-feedback style={{...btn,background:'#f5ad38',color:'#101b28'}} onClick={()=>{
         if(confirmMove.changes.some(change=>!entries.some(p=>p.id===change.id&&p.matched))){setNotice('Select a player from the list.');setConfirmMove(null);return;}
         const result=onChangeRoles(confirmMove.changes);
         if(result.error){setConfirmMove({...confirmMove,error:result.error});return}
         onRoleFeedback?.();
         setConfirmMove(null);setUndo(null);setManaging(null);endSelection();setNotice('Registration changed');
       }}>Move</button>
     </div>
   </div></div>}
   <div style={{...style,display:'grid',gridTemplateColumns:'repeat(3,minmax(0,1fr))',gap:8,background:'#142335'}}>
     {[['join','Combatants',joined.length],['sub','Substitutes',subs.length]].map(([role,label,count])=><button key={role} type="button" aria-pressed={roleFilter===role} onClick={()=>{setRoleFilter(roleFilter===role?'all':role)}} style={{...btn,textAlign:'left',minHeight:60,background:'transparent',borderColor:roleFilter===role?'#a3cbef':'transparent',padding:'4px'}}>
       <strong style={{display:'block',fontSize:19,color:role==='join'?'#9ce0c3':'#b4d8f7'}}>{count}/{limits[role]}</strong><small>{label}</small><div role="progressbar" aria-label={label+' registration'} aria-valuemin={0} aria-valuemax={limits[role]} aria-valuenow={count} style={{height:4,background:'#30465c',borderRadius:4,marginTop:8}}><div style={{height:4,width:Math.min(100,count/limits[role]*100)+'%',background:role==='join'?'#9ce0c3':'#b4d8f7',borderRadius:4}}/></div>
     </button>)}
     <div style={{fontSize:12,color:'#adc2d6',padding:4,minWidth:0}}><strong data-testid="combatant-power" style={{display:'block',fontSize:19,color:'#eef5fc',overflowWrap:'anywhere'}}>{joined.length===missingPower.length?'—':format(total(joined))}</strong>Troop power{missingPower.length>0&&<span> · {missingPower.length} not recorded</span>}</div>
     {joined.length>0&&joined.length<limits.join&&<p style={{gridColumn:'1 / -1',margin:0,padding:'0 4px',fontSize:13,color:'#adc2d6'}}>{limits.join-joined.length} combatant {limits.join-joined.length===1?'place':'places'} available. You can prepare teams now.</p>}
   <PlannerSchedule plan={saved}
    onSchedule={(date,time)=>update({date,time},'Battle time saved')} onNewEvent={()=>{setUndo(null);onNewEvent();}} card={{gridColumn:"1 / -1",borderTop:"1px solid #30465c",padding:"12px 4px 4px",marginTop:4}} button={btn}/>
   </div>


   <div style={{margin:'9px 0'}}>
     <div style={{display:'flex',justifyContent:'space-between',alignItems:'center'}}><h2 style={{fontSize:16,margin:0}}>Players</h2><small>{joined.length+subs.length}</small></div>
     <div className="planner-registration-actions">
       {!hasRoster&&<div style={{width:'100%',padding:'12px 0',textAlign:'center'}}><strong>Register your players</strong><p>Add players from your alliance or import registrations.</p></div>}
       {hasRoster||hasRegistrationDraft?<button type="button" style={isFoundry&&!hasRegistrationDraft?btn:{...btn,background:'#f5ad36',color:'#101b29'}} onClick={beginRegistration}>{hasRegistrationDraft?'Resume registration':'Edit players'}</button>:
         <button type="button" aria-expanded={rosterAction==='add'} style={{...btn,background:'#f5ad36',color:'#101b29'}} onClick={beginRegistration}>Add players</button>}
       {<button type="button" aria-expanded={rosterAction==='add'} style={btn} onClick={()=>toggleRosterAction('add')}>Import players</button>}
       {!hasRoster&&onLifecycle&&<button type="button" className="pc-link" onClick={()=>setStartSheet('copy')}>Reuse a previous battle plan</button>}
       {hasRoster&&<button type="button" aria-expanded={rosterAction==='power'} style={btn} onClick={()=>toggleRosterAction('power')}>Update troop power</button>}
     </div>
   </div>
   <RosterScreenshotImport actionMode={powerOpen?'':rosterAction} key={chosen} kind={kind} title={title} alliance={chosen} activeLegion={legion} storage={screenshotStorage} players={entries.filter(p=>p.matched)} preferredIds={allianceEntries.filter(p=>p.matched).map(p=>p.id)}
     occurrenceIds={{[legion]:saved.occurrenceId,[otherLegion]:otherPlan.occurrenceId}} onSave={onSaveScreenshotPowers} saver={importSaver} onRememberOcrAlias={onRememberOcrAlias} extractionInstructions={extractionInstructions} onSaveExtractionInstructions={onSaveExtractionInstructions} onContinueTeams={()=>setView('teams')}>
     {rosterAction==='add'&&!hasRoster&&!hasRegistrationDraft&&<button type="button" style={btn} onClick={beginRegistration}>Select players</button>}
     {rosterAction==='power'&&!powerOpen&&<button type="button" style={btn} onClick={()=>{setPowerOpen(true);setPowerDraft({});setPowerSearch('');setPowerFilter('all')}}>Enter troop power</button>}
   </RosterScreenshotImport>
   {rosterAction==='power'&&powerOpen&&<button type="button" style={{...btn,width:'100%'}} onClick={()=>setPowerOpen(false)}>Cancel</button>}
   {powerOpen&&<section aria-label="Independent troop power" style={{...style,display:'grid',gap:10}}>
     <strong>Troop power · {chosen}</strong><small>Registration and legions won’t change.</small>
     <input type="search" aria-label="Search power candidates" placeholder="Search players" value={powerSearch} onChange={e=>setPowerSearch(e.target.value)} style={btn}/>
     <select aria-label="Filter power candidates" style={btn} value={powerFilter} onChange={e=>setPowerFilter(e.target.value)}>{[['all','All'],['join','Combatants'],['sub','Substitutes'],['out','Not participating'],['missing','Power not recorded']].map(([v,l])=><option key={v} value={v}>{l}</option>)}</select>
     <div style={{maxHeight:420,overflowY:'auto',display:'grid',gap:8}}>{entries.filter(p=>p.matched&&p.alliance===chosen&&(!powerSearch.trim()||fields(p).some(f=>norm(f).includes(norm(powerSearch))))&&(powerFilter==='all'||(powerFilter==='missing'?!p.hasPower:powerFilter==='out'?!(eventRegistrations.get(p.id)||[]).some(x=>isParticipant(x.role)):(eventRegistrations.get(p.id)||[]).some(x=>x.alliance===chosen&&x.role===powerFilter)))).map(p=><label key={p.id} style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:8}}><span>{p.name}</span><input aria-label={'Independent power for '+p.name} inputMode="numeric" style={{...btn,width:'45%'}} value={powerDraft[p.id]??(p.hasPower?String(p.power):'')} onChange={e=>setPowerDraft(old=>({...old,[p.id]:e.target.value}))}/></label>)}</div>
     <button type="button" style={{...btn,background:'#d4a64c',color:'#171b22'}} disabled={!Object.values(powerDraft).some(v=>v!=='')||Object.values(powerDraft).some(v=>v!==''&&(!/^\d+$/.test(v)||!Number.isSafeInteger(Number(v))))} onClick={()=>{const powers=entries.filter(p=>p.matched&&p.alliance===chosen&&powerDraft[p.id]!==undefined&&powerDraft[p.id]!=='').map(p=>({id:p.id,value:Number(powerDraft[p.id])}));const result=onChangeRoles([],powers);if(result?.error){setNotice(result.error);return;}setPowerOpen(false);setPowerDraft({});setNotice('Troop power saved');}}>Save troop power</button>
   </section>}
   {registrationOpen&&<RegistrationWorkspace kind={kind} title={title} alliance={chosen} legion={legion} draftKey={draftKey}
     entries={entries} localIds={localIds} registrations={registrations} limits={limits} elsewhereFor={elsewhereFor}
     assignmentLabel={assignmentLabel} avatarFor={avatarFor} renderNoShow={()=> <NoShow/>}
     onFeedback={onRoleFeedback} onValidate={onValidateRegistration} onSave={async(...args)=>{const result=await onSaveRegistration(...args);if(!args[1]&&!result?.error)showImpact(result?.after);return result;}} started={registrationStarted}
     onClose={(saved,message)=>{
       setRegistrationOpen(false);setRosterAction(!saved&&!hasRoster?'add':'');
       if(saved){setParticipantsOnly(true);setRoleFilter('all');setRosterSearch('');setNotice('Registration saved');}
       if(message)setNotice(message);
     }}/>}
   <div style={{...style,padding:12}}>
     <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:8}}>
       {(joined.length+subs.length>0||!participantsOnly)&&<button type="button" style={{...btn,background:bulkMode?'#344c63':'#21354b'}} aria-pressed={bulkMode} onClick={()=>{if(bulkMode)endSelection();else{setEditingPower(null);setManaging(null);setBulkMode(true)}}}>{bulkMode?'Done':'Select'}</button>}
     </div>
     {(joined.length+subs.length>0||!participantsOnly)&&<div className="legion-roster-tools">
       <input type="search" aria-label="Search roster" placeholder="Search roster" style={btn} value={rosterSearch} onChange={e=>setRosterSearch(e.target.value)}/>
       <select aria-label="Sort roster" value={rosterSort} onChange={e=>setRosterSort(e.target.value)} style={btn}>
         <option value="power">Highest power</option><option value="name">Name A–Z</option><option value="rank">Rank, then power</option>
       </select>
       <select aria-label="Roster filter" style={btn} value={participantsOnly?'participants':'all'} onChange={e=>{setParticipantsOnly(e.target.value==='participants');setRoleFilter('all')}}><option value="participants">Registered players</option><option value="all">Everyone in alliance</option></select>
       {roleFilter!=='all'&&<button type="button" style={btn} onClick={()=>{setRoleFilter('all')}}>Clear role filter</button>}
     </div>}
     {bulkMode&&<div className="legion-bulk-actions" aria-label="Bulk player actions">
       <PlannerSelectionCount as="strong" count={bulkSelected.length}/>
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
     {sortedRoster.length===0&&!(participantsOnly&&joined.length+subs.length===0)&&<p style={{color:'#adc2d6'}}>{rosterSearch?'No matching players.':'No players in this view.'}</p>}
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
   {isFoundry&&joined.length>0&&<WorkspaceFooter view="players" {...footerProps} primary={{label:'Continue to strategy',onClick:()=>setView('strategy')}}/>}
  </>}
  {(view==='teams'||view==='buildings')&&<>
   {view==='buildings'&&<div style={{...style,padding:12}}>
    <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:10}}><strong>Team balance</strong><span style={{fontSize:12,color:'#a9bfd0'}}>{assignedCount}/{joined.length} assigned</span></div>
    <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(68px,1fr))',gap:7}}>{orderedTeams.map(c=><button key={c} type="button" draggable aria-pressed={focusTeam===c}
     aria-label={teamTitle(c)+' · '+buildings[c].join(', ')}
     onDragStart={e=>{teamDrag.current=c;e.dataTransfer.setData('text/plain',c);e.dataTransfer.effectAllowed='move';}}
     onDragEnd={()=>{teamDrag.current=null;}}
     onDragOver={e=>{if(teamDrag.current)e.preventDefault();}}
     onDrop={e=>{if(teamDrag.current){e.preventDefault();exchange(teamDrag.current,c);}}}
     onClick={()=>{if(swapping)return exchange(focusTeam,c);setMoving(null);setSelected(null);setFocusTeam(c)}} style={{...btn,minWidth:0,padding:'10px 3px',borderColor:focusTeam===c?teamColour(c):'#40546a',background:focusTeam===c?'#263b50':'#1a2b40'}}><div style={{height:4,background:teamColour(c),borderRadius:4,marginBottom:8}}/><div style={{fontSize:11}}>{teamTitle(c)}</div><div style={{fontSize:13,marginTop:3}}>{teamTotals[c]?format(teamTotals[c]):'—'}</div></button>)}</div>
    <div style={{fontSize:12,color:'#a9bfd0',marginTop:10}}>{!assignedCount?'Create teams to compare them':buildingCompare.comparable?'Difference '+formatPowerDifference(buildingCompare.difference,kind)+(buildingCompare.fraction!==null?' · '+formatPercentage(buildingCompare.fraction)+' of the strongest team':'')+(buildingCompare.missing?' · '+buildingCompare.missing+' unrecorded':''):'Record troop power to compare teams'}</div>
    <button type="button" style={{...btn,marginTop:10,width:'100%',minHeight:44}} onClick={()=>setSwapping(!swapping)}>{swapping?'Cancel swap':'Swap buildings with '+teamTitle(focusTeam)}</button>
    <div role="status" style={{fontSize:12,color:'#bdd7ee',marginTop:6}}>{swapping?'Choose another team above to exchange buildings with '+teamTitle(focusTeam)+'. Players stay on their teams.':'Drag one team onto another to swap buildings.'}</div>
   </div>}
   {view==='teams'&&joined.length===0&&<section style={{...style,textAlign:'center'}} aria-label="No combatants yet">
    <h3 style={{margin:'0 0 6px'}}>No combatants yet</h3><p style={{margin:'0 0 12px',color:'#adc2d6'}}>Add players to prepare your teams.</p>
    <button type="button" style={{...btn,background:'#f5ad36',color:'#101b29'}} onClick={()=>{setView('players');setRosterAction('add');}}>Add players</button>
   </section>}
   {view==='teams'&&joined.length>0&&<TeamsWorkspace suggestLeaders={isFoundry&&planState.next?.id==='leaders'?suggestTeamLeaders:null} launch={launch} consumeLaunch={()=>setLaunch(null)} people={players} savePrefs={onSaveTeamworkPreferences} kind={kind} isFoundry={isFoundry} saved={saved} joined={joined} allEntries={allianceEntries} chosen={chosen} legion={legion}
     buildingsFor={buildingsFor} teamworkPreferences={teamworkPreferences} preferencesEnabled={preferencesEnabled} setPreferencesEnabled={setPreferencesEnabled}
     start={start} onSavePower={onSaveTroopPower} onOpenProfile={onOpenPlayerProfile} elsewhereFor={elsewhereFor} title={title+' battle plan'} notify={notifyTeams} onSaveState={setTeamSave}
     onOp={(teamOp,teamBuildings)=>onTeamOp(teamOp,teamBuildings)} onOpenBuildings={()=>{setView(isFoundry?'plan':'buildings');}} onBuilt={isFoundry?()=>setPendingBuilt(true):null} battleWeights={isFoundry?battleState.strength||{}:{}} coverage={isFoundry&&<details className="fv-teams-map"><summary>Building coverage</summary><BattleMap resolved={battleResolved} defs={battleDefs} phase="opening" mode="coverage"/></details>}/>}
   {view==='buildings'&&isFoundry&&<>
    <p style={{fontSize:12,color:'#9ab1c3',margin:'0 0 12px'}}>Drag a player into a building, or select their name and choose a destination.</p>
    <h2 style={{fontSize:19,color:teamColour(focusTeam),margin:'0 0 12px'}}>{teamTitle(focusTeam)} · opening assignments</h2>
    {buildings[focusTeam].map(b=>{const list=active.filter(p=>teams[p.id]===focusTeam&&validAssignments[p.id]===b);return <div key={b} data-foundry-building={b} onDragOver={e=>{if(dragging)e.preventDefault()}} onDrop={e=>{e.preventDefault();if(dragging){move(dragging,b);setDragging(null)}}} style={{...style,borderColor:dragging?teamColour(focusTeam):selected?teamColour(focusTeam):'#30465a'}}><div style={{display:'flex',justifyContent:'space-between',gap:8,alignItems:'center'}}><strong>{b}</strong><span style={{fontSize:12,color:'#a9bfd0'}}>{list.length} players · {format(total(list))}</span></div><div style={{display:'flex',gap:7,flexWrap:'wrap',marginTop:12}}>{list.map(p=><button key={p.id} draggable onDragStart={e=>{setDragging(p.id);e.dataTransfer.setData('text/plain',p.id)}} onDragEnd={()=>setDragging(null)} onClick={()=>setSelected(selected===p.id?null:p.id)} style={{...btn,padding:'8px 10px',userSelect:'none',WebkitUserSelect:'none',touchAction:'manipulation',borderColor:selected===p.id?teamColour(focusTeam):'#40546a'}}><span aria-hidden="true" onPointerDown={e=>{if(e.pointerType==='touch'){e.stopPropagation();touchDrag.current={id:p.id,building:b};e.currentTarget.setPointerCapture(e.pointerId);setDragging(p.id)}}} onPointerUp={e=>{if(e.pointerType==='touch'){e.stopPropagation();finishTouchDrag(e)}}} onPointerCancel={()=>{touchDrag.current=null;setDragging(null)}} style={{display:'inline-block',padding:'3px 7px',touchAction:'none',cursor:'grab',userSelect:'none',WebkitUserSelect:'none'}}>⠿</span> {p.name}</button>)}</div>{selected&&active.some(p=>p.id===selected&&validAssignments[p.id]!==b)&&<button style={{...btn,width:'100%',marginTop:10}} onClick={()=>move(selected,b)}>Move selected player here</button>}</div>})}
    {joined.some(p=>!validAssignments[p.id])&&<div style={style}><strong>Unassigned players</strong><div style={{display:'flex',gap:6,flexWrap:'wrap',marginTop:10}}>{joined.filter(p=>!validAssignments[p.id]).map(p=><button key={p.id} style={{...btn,padding:'8px',borderColor:selected===p.id?teamColour(focusTeam):'#40546a'}} onClick={()=>setSelected(p.id)}>{p.name}</button>)}</div></div>}
    <div style={style}><h2 style={{fontSize:18,margin:'0 0 8px'}}>Share assignments</h2><p style={{fontSize:12,color:'#a9bfd0'}}>Messages for alliance chat.</p>{shareMessages.map(([label,message],index)=>{const stats=messageStats(message);return <div key={label} style={{borderTop:'1px solid #30465a',padding:'12px 0'}}><div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:8}}><strong>Message {index+1} · {label}</strong><button style={btn} onClick={()=>copyShare(message)}>Copy</button></div>{index===2&&<label style={{display:'block',fontSize:12,color:'#a9bfd0',marginTop:10}}>Edit instructions<textarea aria-label="Foundry instructions" value={instructions} onChange={e=>setInstructions(e.target.value)} onBlur={e=>saveInstructions(e.target.value)} rows={3} style={{...btn,width:'100%',boxSizing:'border-box',marginTop:5,resize:'vertical'}}/></label>}<pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere',fontFamily:'inherit',fontSize:12,lineHeight:1.65,background:'#0d1b2c',padding:12,borderRadius:10}}>{message}</pre><div style={{fontSize:12,color:'#a9bfd0',textAlign:'right'}}>{stats.characters} characters · {stats.lines} lines</div></div>})}</div>
   </>}
   {(isFoundry?view==='buildings':view==='teams'&&joined.length>0)&&<PlanReview plan={saved} kind={kind} start={start} conflicts={conflicts(saved,teamworkPreferences).length+joined.filter(p=>elsewhereFor(p.id).length).length} title={EVENT_NAMES[kind]} alliance={chosen} legion={legion} teams={colours.map(c=>({name:teamTitle(c),players:joined.filter(p=>teams[p.id]===c).map(p=>p.name)})).filter(t=>t.players.length)} onGo={v=>setView(v)} style={style} btn={btn}/>}
  </>}
 </section>;
}
