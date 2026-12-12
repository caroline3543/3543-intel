import {timeline as battleTimeline} from '../../../src/services/foundry/plan.js';
import {BUILDING} from '../../../src/services/foundry/battlefield.js';
import {teamIntelligence} from '../../../src/services/foundry/intelligence.js';
import {powerTargets} from '../../../src/services/foundry/solver.js';
import {Relationships} from '../../../src/components/players/Relationships.jsx'
import {components,conflicts,participants} from '../../../src/services/relationships.js'
import {Library} from './TeamLibrary.jsx'
import {useEffect,useMemo,useRef,useState} from 'react';
import {TEAM_NAMES} from '../../../src/services/eventPlanner.js';
import {applyTeamOp,balancePreview,previewFromResult,unmetPairs,teamDefs,teamRevision,teamTotals,
  registrationChanges,planReadiness,announcement,planFingerprint,validateTeamName,validateTeamColour,projectAssignments,previewImpact,combatantFingerprint,
  TEAM_SWATCHES,swatchName,TEAM_NAME_LIMIT} from '../../../src/services/teamPlanning.js';
import {formatTroopPower,formatPowerDifference,formatPercentage,compareTeams,languageChips,languageText,languageTitle,planStage} from '../../../src/services/troopPower.js';
import {PlayerAvatar} from '../../../src/components/players/PlayerAvatar.jsx';
import {newOperationId} from '../../../src/services/importOperations.js';
import {balanceEventSquads} from './balanceEventSquads.js';
import {copyPlannerText} from '../planner/copyPlannerText.js';
import './teamsWorkspace.css';

const REASONS={
  'stale-revision':'Another organiser updated this plan. Review the changes before continuing.',
  'stale-preview':'The plan changed after this preview. Preview again.',
  'leader-needs-resolution':'This player leads a team. Choose what happens to the leader seat first.',
  'locked':'Locked players stay where they are. Unlock them first.',
  'locked-on-removed-team':'Unlock the players on the removed teams first.',
  'same-team':'Those players are already on that team.',
  'not-a-combatant':'Only registered combatants can join a team.',
  'changed-since':'Those players were changed after this action, so it was left as it is.',
  'already-undone':'That change was already undone.',
  'event-changed':'The event changed. Reopen the planner and try again.',
};
const reasonText=result=>result.message||REASONS[result.reason]||'That change couldn’t be made.';
const plural=(n,one,many=one+'s')=>n+' '+(n===1?one:many);

const Icon=({children,size=18})=><svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">{children}</svg>;
const ChevronIcon=()=><Icon size={16}><path d="m6 9 6 6 6-6"/></Icon>;
const PencilIcon=()=><Icon><path d="M4 20h4L19 9l-4-4L4 16v4Z"/><path d="m13.5 6.5 4 4"/></Icon>;
const MoveIcon=()=><Icon><path d="M4 8h13M13 4l4 4-4 4M20 16H7M11 12l-4 4 4 4"/></Icon>;
const CrownIcon=()=><svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" fill="currentColor"><path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5z"/></svg>;
const LockIcon=({locked})=><Icon>{locked?<><rect x="5" y="11" width="14" height="9" rx="2" fill="currentColor" fillOpacity=".18"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></>:<><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 7.5-1.9"/></>}</Icon>;
const DotsIcon=()=><Icon><circle cx="5" cy="12" r="1.3" fill="currentColor"/><circle cx="12" cy="12" r="1.3" fill="currentColor"/><circle cx="19" cy="12" r="1.3" fill="currentColor"/></Icon>;
const InfoIcon=()=><Icon size={16}><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></Icon>;

// Closes a popover on Escape or an outside press.
function useDismiss(active,onClose){
  const ref=useRef(null);
  useEffect(()=>{
    if(!active)return;
    const key=event=>{if(event.key==='Escape'){onClose();ref.current?.querySelector('[data-menu-trigger]')?.focus()}};
    const press=event=>{if(ref.current&&!ref.current.contains(event.target))onClose()};
    document.addEventListener('keydown',key);document.addEventListener('pointerdown',press);
    return()=>{document.removeEventListener('keydown',key);document.removeEventListener('pointerdown',press)};
  },[active,onClose]);
  return ref;
}

// A compact overflow menu. The trigger is an invisible 44px target around a 18px icon.
function ActionMenu({label,items,open,onOpen,onClose,align='right'}){
  const ref=useDismiss(open,onClose);
  useEffect(()=>{if(open)ref.current?.querySelector('[role=menuitem]:not(:disabled)')?.focus()},[open]);// eslint-disable-line
  return <div className="tw-menuwrap" ref={ref}>
    <button type="button" className="tw-icon" data-menu-trigger aria-label={label} aria-haspopup="menu" aria-expanded={open} onClick={()=>open?onClose():onOpen()}><DotsIcon/></button>
    {open&&<div className="tw-popover" role="menu" aria-label={label} data-align={align}
      onKeyDown={event=>{
        if(!['ArrowDown','ArrowUp'].includes(event.key))return;
        const buttons=[...event.currentTarget.querySelectorAll('[role=menuitem]:not(:disabled)')];
        const at=buttons.indexOf(document.activeElement);
        buttons[(at+(event.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length]?.focus();event.preventDefault();
      }}>
      {items.filter(Boolean).map(item=><button key={item.id} type="button" role="menuitem" className="tw-menuitem" disabled={item.disabled} data-danger={item.danger||undefined}
        onClick={()=>{onClose();item.onSelect()}}>{item.label}{item.note&&<small>{item.note}</small>}</button>)}
    </div>}
  </div>;
}

function Help({label,children}){
  const [open,setOpen]=useState(false);
  const ref=useDismiss(open,()=>setOpen(false));
  return <span className="tw-helpwrap" ref={ref}>
    <button type="button" className="tw-icon tw-icon-sm" data-menu-trigger aria-label={label} aria-expanded={open} onClick={()=>setOpen(v=>!v)}><InfoIcon/></button>
    {open&&<span className="tw-help" role="note">{children}</span>}
  </span>;
}

// Individual rows: full language names, no counts. Team summaries: full names with counts. Unknown languages are omitted.
function LanguageChips({members,limit=4,counts=false}){
  const summary=useMemo(()=>languageChips(members),[members]);
  const chips=summary.chips.filter(chip=>chip.code!=='unknown');
  if(!chips.length)return null;
  const shown=chips.slice(0,limit),hidden=chips.length-shown.length;
  return <span className="tw-chips" role="group" aria-label={'Languages. '+chips.map(c=>c.name+(counts?' '+c.count:'')).join(', ')} title={languageTitle(summary)} data-tw-languages>
    {shown.map(chip=><span className="tw-chip" key={chip.code}>{chip.name}{counts?' '+chip.count:''}</span>)}
    {hidden>0&&<span className="tw-chip">+{hidden}</span>}
  </span>;
}

export function TeamsWorkspace({suggestLeaders,launch,consumeLaunch,people,savePrefs,kind,isFoundry,saved,joined,allEntries,chosen,legion,buildingsFor,teamworkPreferences,preferencesEnabled,setPreferencesEnabled,
  start,onOp,onSavePower,onOpenBuildings,onOpenProfile,elsewhereFor=()=>[],title='Battle plan',notify=()=>{},onSaveState=()=>{},battleWeights={},coverage=null,onBuilt=null}){
  const format=value=>formatTroopPower(value,kind);
  const issues=conflicts(saved,teamworkPreferences)
  const groups=components(participants(saved),teamworkPreferences).group
  const libraryKey=kind+':'+chosen
  const library=teamworkPreferences?.libraries?.[libraryKey]||{}
  const updateLib=patch=>savePrefs({...teamworkPreferences,libraries:{...teamworkPreferences.libraries,[libraryKey]:{...library,...patch}}})
  const preset=library.setups?.[library.defaultId]
  const rev=teamRevision(saved);
  const defs=teamDefs(saved);
  const ids=defs.map(d=>d.id);
  const def=Object.fromEntries(defs.map(d=>[d.id,d]));
  const teams=saved.teams||{},leaders=saved.teamLeaders||{},locks=saved.teamLocks||{};
  const eligible=joined.filter(p=>!elsewhereFor(p.id).length);
  const assigned=joined.filter(p=>teams[p.id]&&ids.includes(teams[p.id]));
  const unassigned=joined.filter(p=>!teams[p.id]);
  const missing=joined.filter(p=>!p.hasPower);
  const totals=useMemo(()=>teamTotals(saved,joined),[saved,joined]);
  const slotKey=kind+':'+chosen+':'+legion;
  const storeKey='3573:teams-open:'+slotKey;
  const targetKey='3573:teams-targets:'+slotKey+(isFoundry?':'+saved.occurrenceId:'');
  const readStore=(key,fallback)=>{try{return JSON.parse(localStorage.getItem(key)||'null')??fallback}catch{return fallback}};
  const writeStore=(key,value)=>{try{value==null?localStorage.removeItem(key):localStorage.setItem(key,JSON.stringify(value))}catch{}};
  const [open,setOpen]=useState(()=>readStore(storeKey,{}));
  const [targets,setTargets]=useState(()=>readStore(targetKey,null));
  useEffect(()=>{setOpen(readStore(storeKey,{}));setTargets(readStore(targetKey,null))},[storeKey]);// eslint-disable-line
  const setExpansion=next=>{setOpen(next);writeStore(storeKey,next)};
  const toggle=id=>setExpansion({...open,[id]:!open[id]});

  const [feedback,setFeedback]=useState(''),[pending,setPending]=useState([]);
  const runRef=useRef(null);const autoBuild=useRef(false);
  const [chosenSetup,chooseSetup]=useState(null);
  const [settingsOpen,setSettingsOpen]=useState(false),[mode,setMode]=useState('even'),[count,setCount]=useState(!Object.keys(teams).length&&preset?preset.items.length:saved.teamCount||4);
  const [weights,setWeights]=useState({}),[useSizes,setUseSizes]=useState(!!Object.keys(saved.teamCaps||{}).length),[sizes,setSizes]=useState(saved.teamCaps||{}),[onlyNew,setOnlyNew]=useState(false);
  const [preview,setPreview]=useState(null),[leaderPick,setLeaderPick]=useState([]),[swapPair,setSwapPair]=useState(['','']);
  const [menu,setMenu]=useState(null),[panel,setPanel]=useState(null),[editingPower,setEditingPower]=useState(null);
  const [select,setSelect]=useState(false),[picked,setPicked]=useState([]),[bulkTo,setBulkTo]=useState('');
  const [editing,setEditing]=useState(null),[teamsMenu,setTeamsMenu]=useState(false);
  const [reviewOpen,setReviewOpen]=useState(false),[reviewed,setReviewed]=useState(false),[style,setStyle]=useState('compact'),[draft,setDraft]=useState(null);
  const changesRef=useRef(null),reviewRef=useRef(null);
  const buildingMap=n=>isFoundry?buildingsFor(n):undefined;

  // A change is confirmed only when its operation shows up in the plan we were given back. Until then it is "saving".
  useEffect(()=>{
    if(!pending.length)return;
    const have=new Set((saved.teamHistory||[]).map(entry=>entry.id));
    const done=pending.filter(item=>have.has(item.id));
    if(done.length){
      for(const item of done)if(!item.quiet)notify(item.label,{undo:item.type==='undo'?null:()=>runRef.current({type:'undo',target:item.id})});
      const rest=pending.filter(item=>!have.has(item.id));
      setPending(rest);if(!rest.length)onSaveState('saved');
      return;
    }
    const timer=setTimeout(()=>{
      setPending(current=>{
        if(current.some(item=>!have.has(item.id)))setFeedback(REASONS['stale-revision']);
        return [];
      });
      onSaveState('saved');
    },2500);
    return ()=>clearTimeout(timer);
  },[pending,saved.teamHistory]);// eslint-disable-line

  function run(partial,{quiet=false}={}){
    const op={id:newOperationId(),...(['undo','identity','reset-identity'].includes(partial.type)?{}:{expectedRevision:rev}),...partial};
    const ctx={prefs:teamworkPreferences,buildings:buildingMap(saved.teamCount||4)};
    const result=applyTeamOp(saved,op,ctx);
    if(result.status!=='applied'){setFeedback(reasonText(result));return result}
    setFeedback('');
    if(result.entry){setPending(current=>[...current,{id:op.id,label:result.entry.label==='Teams applied'||/^(Player moved|Players? swapped|Moved|Swapped)/.test(result.entry.label)?'Team updated':result.entry.label.startsWith('Undid')?'Change undone':result.entry.label,type:op.type,quiet}]);onSaveState('saving')}
    onOp(op,ctx.buildings);
    return result;
  }
  runRef.current=run;
  const nameOf=id=>joined.find(p=>p.id===id)?.name||id;

  // --- balancing preview ------------------------------------------------------------------------------------
  const buildPreview=(overrides={})=>{
    const useMode=overrides.mode??mode,useCount=overrides.count??count;
    if(useMode==='manual')return;
    const base={mode:useMode,count:useCount,onlyUnassigned:onlyNew,leaderIds:[...new Set([...Object.values(leaders),...leaderPick])]};
    if(useMode==='custom')base.weights=Object.fromEntries(TEAM_NAMES.slice(0,useCount).map(t=>[t,Number(weights[t]??1)]));
    // Foundry programme: relative strength from Strategy (standard building team = 1) shapes even balancing too.
    else if(Object.values(battleWeights).some(Boolean))base.weights=Object.fromEntries(TEAM_NAMES.slice(0,useCount).map(t=>[t,Number(battleWeights[t]||1)]));
    if(useSizes){
      const list=TEAM_NAMES.slice(0,useCount),remaining=list.filter(t=>sizes[t]==null||sizes[t]==='')
      let spare=joined.length-list.reduce((sum,t)=>sum+Number(sizes[t]||0),0)
      base.sizes=Object.fromEntries(list.map(t=>[t,!remaining.includes(t)?Number(sizes[t]):Math.floor(spare/remaining.length)+Number(remaining.indexOf(t)<spare%remaining.length)]))
    }
    const map=buildingMap(useCount);
    let result;
    if(useMode==='even'&&!useSizes&&!onlyNew&&!Object.keys(teamworkPreferences?.rules||{}).length){
      const pool=joined.filter(p=>!elsewhereFor(p.id).length);
      const raw=balanceEventSquads({players:pool,count:useCount,leaderIds:base.leaderIds.filter(id=>pool.some(p=>p.id===id)),plan:saved,preferences:teamworkPreferences||{},preserveAll:false,preferencesEnabled,weights:base.weights||{}});
      if(raw.error)result={mode:useMode,baseRevision:rev,infeasible:[raw.error],changed:[],before:totals,after:null,unassigned:[],missingPower:missing.length,result:null};
      else{
        const alloc={...saved.assignments};
        if(map)for(const [colour,members] of Object.entries(raw.members)){
          const spots=map[colour],load=spots.map(()=>0);
          for(const player of members){
            const prev=teams[player.id]===colour?spots.indexOf(saved.assignments?.[player.id]):-1;
            const index=prev>=0?prev:load.indexOf(Math.min(...load));
            alloc[player.id]=spots[index];load[index]+=player.power||0;
          }
        }
        result=previewFromResult(saved,joined,{count:useCount,teams:raw.teams,leaders:raw.leaders,assignments:alloc,mode:useMode});
        result.keepLocks=raw.locks;result.explanation=raw.explanation;
      }
     }else result=balancePreview(saved,eligible,{...base,prefs:{...teamworkPreferences,pairs:preferencesEnabled?teamworkPreferences.pairs:[]}},{buildings:map});
    const appearance=chosenSetup||(isFoundry&&Object.keys(saved.teamMeta||{}).length?null:preset);
    if(result.result&&appearance&&!assigned.length&&appearance.items.length===useCount)result.result.appearance=Object.fromEntries(appearance.items.map(({id,...meta})=>[id,meta]));
    if(result.result&&!useSizes)result.result.caps={}
    if(result.result)result.unmet=unmetPairs(result.result.teams,teamworkPreferences);
    result.joinedKey=combatantFingerprint(saved);
    result.weights=useMode==='custom'?base.weights:null;
    setPreview(result);
    requestAnimationFrame(()=>document.querySelector('[data-tw-preview]')?.scrollIntoView?.({block:'nearest'}));
  };
  useEffect(()=>{
    if(!launch)return;
    consumeLaunch();
    if(launch==='build-all'){autoBuild.current=true;buildPreview({count:saved.teamCount});}
    else if(launch==='generate')buildPreview({count:saved.teamCount});
    else {setSettingsOpen(true);setUseSizes(true);requestAnimationFrame(()=>document.querySelector('[data-tw-settings]')?.scrollIntoView({block:'start'}))}
  },[launch]);
  // One-click build from Strategy: apply the suggested teams straight away when nothing needs a decision.
  useEffect(()=>{
    if(!autoBuild.current||!preview)return;
    autoBuild.current=false;
    if(!preview.result||preview.infeasible?.length||preview.unmet?.length)return notify('Teams need a decision before they can be applied. Review the suggestion below.');
    const result=run({type:'apply-balance',result:preview.result,expectedRevision:preview.baseRevision});
    if(result.status==='applied'){setPreview(null);setSettingsOpen(false);onBuilt?.();}
  },[preview]);
  const stalePreview=!!preview&&(preview.baseRevision!==rev||preview.joinedKey!==combatantFingerprint(saved));
  const impact=useMemo(()=>preview?.result?previewImpact(saved,preview):null,[preview,saved]);
  const applyPreview=()=>{
    if(!preview?.result||stalePreview)return;
    const result=run({type:'apply-balance',result:preview.result,expectedRevision:preview.baseRevision});
    if(result.status==='applied'){
      setTargets(preview.weights);writeStore(targetKey,preview.weights);
      setPreview(null);setSettingsOpen(false);setExpansion(Object.fromEntries(ids.map(id=>[id,false])));
    }
  };

  const changes=useMemo(()=>registrationChanges(saved,allEntries),[saved,allEntries]);
  const readiness=useMemo(()=>planReadiness(saved,joined,{foundry:isFoundry,start}),[saved,joined,isFoundry,start]);
  const fingerprint=planFingerprint(saved);
  const fresh=announcement(saved,joined,{style,title,start}).text;
  const isStale=draft&&draft.fingerprint!==fingerprint;
  const bodyText=draft?draft.text:fresh;
  const copy=async()=>{
    if(issues.length)return setFeedback('Resolve relationship conflicts before sharing.')
    const ok=await copyPlannerText(bodyText);
    notify(ok?'Announcement copied':'Couldn’t copy. Select the text and copy it manually.');
  };

  const hasTeams=assigned.length>0;
  const compare=useMemo(()=>compareTeams(defs,totals,targets),[defs,totals,targets]);
  const withdrawnByTeam=useMemo(()=>{const map={};for(const w of changes.withdrawals)map[w.team]=(map[w.team]||0)+1;return map},[changes]);
  const teamsToReview=new Set([...changes.withdrawals.map(w=>w.team),...Object.values(saved.teamVacancies||{}).map(v=>v.team)].filter(Boolean)).size;
  const reviewCount=changes.total>0||Object.keys(saved.teamVacancies||{}).length>0?Math.max(teamsToReview,changes.newcomers.length?1:0,1):0;
  const unplacedBuildings=isFoundry?joined.filter(p=>teams[p.id]&&!saved.assignments?.[p.id]).length:0;
  const duties=useMemo(()=>isFoundry?battleTimeline(saved).blocks:[],[isFoundry,saved]);
  const intel=useMemo(()=>isFoundry?teamIntelligence(saved,joined,teamworkPreferences?.players):{},[isFoundry,saved,joined,teamworkPreferences]);
  const activeWeights=Object.keys(battleWeights).length?battleWeights:targets||{};
  const goal=powerTargets(joined.map(p=>({power:p.hasPower?p.power:null})),ids,activeWeights);
  const dutyLabel=id=>duties.filter(d=>d.team===id).map(d=>(d.kind==='defend'?BUILDING[d.building].short:d.kind==='looting'?'Loot':'Gather')+(d.start||d.end!==60?' '+d.start+'–'+d.end:'')).join(' · ')||'No duties assigned';
  const stage=planStage({hasTeams,previewReady:!!preview?.result&&!stalePreview,changes:reviewCount,foundry:isFoundry,unplacedBuildings,reviewed:reviewed&&readiness.ready});

  const toggleAll=openAll=>setExpansion(Object.fromEntries(ids.map(id=>[id,openAll])));
  const allOpen=ids.every(id=>open[id]);

  const primary=()=>{
    if(stage.key==='create')return buildPreview();
    if(stage.key==='apply')return applyPreview();
    if(stage.key==='changes')return changesRef.current?.scrollIntoView?.({behavior:'smooth',block:'start'});
    if(stage.key==='buildings'||(isFoundry&&['review','share'].includes(stage.key)))return onOpenBuildings();
    if(stage.key==='review'){setReviewOpen(true);setReviewed(true);requestAnimationFrame(()=>reviewRef.current?.scrollIntoView?.({behavior:'smooth',block:'start'}));return}
    setReviewOpen(true);requestAnimationFrame(()=>reviewRef.current?.scrollIntoView?.({behavior:'smooth',block:'start'}));copy();
  };

  // --- player actions ---------------------------------------------------------------------------------------
  function checkDestination(op){
    const result=applyTeamOp(saved,{id:'check-destination',...op},{prefs:teamworkPreferences})
    return result.status==='rejected'?reasonText(result):''
  }
  const moveTo=(playerId,to,resolveLeader)=>{
    const result=run({type:'move',playerId,to,resolveLeader});
    if(result.status==='applied'){setMenu(null);setPanel(null)}
  };
  const closeRow=()=>{setMenu(null);setPanel(null)};

  const savePower=(player,raw)=>{
    const text=String(raw).replace(/,/g,'').trim();
    if(!text){setEditingPower(null);return}
    const number=Number(text);
    if(!Number.isSafeInteger(number)||number<0){setFeedback('Enter troop power as a whole number.');return}
    setEditingPower(null);
    if(!player.hasPower||number!==player.power){onSavePower?.(player.id,number);notify('Troop power saved')}
  };

  const renderImpact=(proposed,{onConfirm,confirmLabel,onCancel,leaderNote,skipNote})=>{
    const moves=Object.fromEntries(Object.entries(proposed).flatMap(([x,t])=>(groups.get(x)||[x]).map(id=>[id,t])))
    const projection=projectAssignments(saved,joined,moves);
    return <div className="tw-impact" data-tw-impact role="group" aria-label="Projected result">
      <p className="tw-sub">{Object.keys(moves).map(nameOf).join(', ')}</p>
      {projection.teams.map(id=>{
        const b=projection.before[id],a=projection.after[id];
        return <div className="tw-impact-row" key={id}>
          <span className="tw-impact-name"><i className="tw-dot" style={{background:def[id].colour}}/>{def[id].name}</span>
          <span className="tw-num">{format(b.count-b.missing>0?b.power:null)} → {format(a.count-a.missing>0?a.power:null)}</span>
          <span className="tw-sub">{b.count} → {a.count} players</span>
        </div>;
      })}
      {leaderNote}{skipNote}
      <div className="tw-choices">{onConfirm&&<button type="button" className="tw-btn tw-primary" onClick={onConfirm}>{confirmLabel}</button>}<button type="button" className="tw-btn" onClick={onCancel}>Cancel</button></div>
    </div>;
  };

  const renderPlayer=(p,team)=>{
    const isLeader=leaders[team]===p.id;
    const isLocked=!!locks[p.id];
    const rowMenu=menu===p.id;
    const others=ids.filter(t=>t!==team);
    const mine=panel?.id===p.id?panel:null;
    const projectedMove=mine?.type==='move'&&mine.to?{[p.id]:mine.to}:null;
    const swapWith=mine?.type==='swap'&&mine.with?assigned.find(o=>o.id===mine.with):null;
    const moving=mine?.type==='move';
    return <li key={p.id} className="tw-player" data-player={p.id} data-locked={isLocked||undefined}>
      <div className="tw-player-row">
        {select&&<label className="tw-check-hit"><input type="checkbox" className="tw-check" aria-label={'Select '+p.name} checked={picked.includes(p.id)} onChange={e=>setPicked(cur=>e.target.checked?[...cur,p.id]:cur.filter(x=>x!==p.id))}/></label>}
        <span className="tw-avatar" aria-hidden="true"><PlayerAvatar player={{username:p.name,avatarUrl:p.avatarUrl}} size={36}/></span>
        <div className="tw-player-main" data-rel-player={p.id}>
          <span className="tw-name">{p.name}{isLeader&&<span className="tw-crown" data-tw-leader role="img" aria-label="Team leader" title="Team leader"><CrownIcon/></span>}</span>
          <span className="tw-meta"><LanguageChips members={[p]} limit={3}/></span>
          <Relationships id={p.id} people={people} prefs={teamworkPreferences} save={savePrefs} issues={issues}/>
        </div>
        {editingPower===p.id
          ?<input className="tw-power-input" inputMode="numeric" autoFocus aria-label={'Troop power for '+p.name} defaultValue={p.hasPower?String(p.power):''} placeholder="Troop power"
            onBlur={e=>savePower(p,e.target.value)} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();if(e.key==='Escape'){setEditingPower(null)}}}/>
          :<button type="button" className="tw-power" data-missing={!p.hasPower||undefined} aria-label={p.hasPower?'Edit troop power for '+p.name+', '+format(p.power):'Add troop power for '+p.name} onClick={()=>setEditingPower(p.id)}>{p.hasPower?format(p.power):'—'}</button>}
        {isLocked
          ?<span className="tw-lockmark" data-lock role="img" aria-label={p.name+' is locked'} title="Locked"><LockIcon locked/></span>
          :<button type="button" className="tw-icon tw-move" data-move aria-expanded={moving} aria-label={'Move player '+p.name} title="Move player" onClick={()=>moving?closeRow():(setMenu(null),setPanel({id:p.id,type:'move',to:null}))}><MoveIcon/></button>}
        <ActionMenu label={'Actions for '+p.name} open={rowMenu} onOpen={()=>{setMenu(p.id);setPanel(null)}} onClose={()=>setMenu(null)}
          items={[
            {id:'relationships',label:'Relationships',onSelect:()=>document.querySelector('[data-rel-player="'+CSS.escape(String(p.id))+'"] .rel-dialog')?.showModal()},
            {id:'swap',label:'Swap players',disabled:isLocked,note:isLocked?'Unlock first':undefined,onSelect:()=>setPanel({id:p.id,type:'swap',with:null})},
            {id:'lock',label:isLocked?'Unlock player':'Lock player',onSelect:()=>run({type:'lock',playerIds:[p.id],locked:!isLocked})},
            isLeader?{id:'unleader',label:'Remove team leader',onSelect:()=>run({type:'leader',team,playerId:null})}:{id:'leader',label:'Make team leader',onSelect:()=>run({type:'leader',team,playerId:p.id})},
            {id:'power',label:p.hasPower?'Edit troop power':'Add troop power',onSelect:()=>setEditingPower(p.id)},
            onOpenProfile?{id:'profile',label:'Player profile',onSelect:()=>onOpenProfile(p.id)}:null,
          ]}/>
      </div>
      {moving&&<div className="tw-dest" role="group" aria-label={'Move '+p.name}>
        <span className="tw-label">Move {(groups.get(p.id)||[p.id]).map(nameOf).join(', ')} to</span>
        {isLeader&&<p className="tw-alert" role="alert">{p.name} leads {def[team].name}. Moving them clears the leader seat.</p>}
        <div className="tw-pills">{others.map(t=><button type="button" key={t} className="tw-pill" {...(()=>{const r=applyTeamOp(saved,{type:'move',id:'check-destination',playerId:p.id,to:t,resolveLeader:'clear'},{prefs:teamworkPreferences});return r.status==='rejected'?{disabled:true,title:reasonText(r),'aria-label':def[t].name+' · '+reasonText(r)}:{}})()} onClick={()=>moveTo(p.id,t,isLeader?'clear':undefined)}><i className="tw-dot" style={{background:def[t].colour}}/>{def[t].name}</button>)}</div>
      </div>}
      {mine?.type==='swap'&&<div className="tw-sheet" role="group" aria-label={'Swap '+p.name}>
        <label className="tw-label" htmlFor={'swap-'+p.id}>Swap {p.name} with</label>
        <select id={'swap-'+p.id} className="tw-select" value={mine.with||''} onChange={e=>setPanel({...mine,with:e.target.value||null})}>
          <option value="">Choose a player</option>
          {assigned.filter(o=>teams[o.id]!==team&&!locks[o.id]).map(o=>{const reason=checkDestination({type:'swap',a:p.id,b:o.id,resolveLeader:'clear'});return <option disabled={!!reason} key={o.id} value={o.id}>{o.name} · {def[teams[o.id]].name}{reason?' · '+reason:''}</option>})}
        </select>
        {swapWith&&(()=>{
          const swapLeaders=[[p,team],[swapWith,teams[swapWith.id]]].filter(([player,t])=>leaders[t]===player.id);
          return renderImpact({[p.id]:teams[swapWith.id],[swapWith.id]:team},{onCancel:closeRow,confirmLabel:swapLeaders.length?'Swap and clear leader':'Swap',
            leaderNote:swapLeaders.length?<p className="tw-alert" role="alert">{swapLeaders.map(([player,t])=>player.name+' leads '+def[t].name).join('. ')}. Swapping clears the leader seat.</p>:null,
            onConfirm:()=>{const r=run({type:'swap',a:p.id,b:swapWith.id,...(swapLeaders.length?{resolveLeader:'clear'}:{})});if(r.status==='applied')closeRow()}});
        })()}
        {!swapWith&&<div className="tw-choices"><button type="button" className="tw-btn" onClick={closeRow}>Cancel</button></div>}
      </div>}
    </li>;
  };

  // --- bulk -------------------------------------------------------------------------------------------------
  const bulkMovable=[...new Set(picked.flatMap(id=>groups.get(id)||[id]))].filter(id=>!locks[id]&&!Object.values(leaders).includes(id)&&teams[id]&&teams[id]!==bulkTo);
  const bulkHeld=picked.length-picked.filter(id=>!locks[id]&&!Object.values(leaders).includes(id)).length;
  const endSelect=()=>{setSelect(false);setPicked([]);setBulkTo('')};

  return <div className="tw" data-teams-workspace>
    <header className="tw-head">
      <p className="tw-muted" data-tw-counts>{plural(joined.length,'combatant')} · {assigned.length} assigned{unassigned.length?' · '+unassigned.length+' unassigned':''}</p>
    </header>

    {(feedback)&&<p className="tw-alert" role="alert" data-tw-alert>{feedback}</p>}

    <section className="tw-next" aria-label="Next step" data-tw-next data-stage={stage.key}>
      <div className="tw-next-text"><span className="tw-next-status" data-tw-stage>{isFoundry&&hasTeams&&stage.key==='buildings'?'Teams assigned':stage.status}</span>
        {!isFoundry&&missing.length>0&&<span className="tw-sub" data-tw-missing>{missing.length===1?'1 player has':missing.length+' players have'} unrecorded troop power. You can still prepare teams.</span>}
      </div>
      {stage.key!=='apply'&&<button type="button" className="tw-btn tw-primary" data-tw-primary disabled={stage.key==='create'&&eligible.length<count} onClick={suggestLeaders||primary}>{suggestLeaders?'Use suggested leaders':isFoundry&&['buildings','review','share'].includes(stage.key)?'Continue to battle plan':stage.label}</button>}
    </section>

    {saved.powerReview&&hasTeams&&<section className="tw-section" aria-label="Troop power changed" data-tw-power-review>
      <h2 className="tw-h2 tw-warn">Troop power changed for {plural(saved.powerReview.ids.length,'player')}</h2>
      <p className="tw-muted">Teams are unchanged. The gap between teams moved from {Math.round((saved.powerReview.spreadBefore??0)*100)}% to {Math.round((saved.powerReview.spreadAfter??0)*100)}%.</p>
      <button type="button" className="tw-btn" onClick={()=>run({type:'review-power'},{quiet:true})}>Mark as reviewed</button>
    </section>}
    {Object.keys(saved.powerConflicts||{}).length>0&&<section className="tw-section" aria-label="Troop power conflicts" data-tw-power-conflicts>
      <h2 className="tw-h2 tw-warn">Two troop power values found</h2>
      <p className="tw-muted">Choose the right one for each player.</p>
      <ul className="tw-list">{Object.entries(saved.powerConflicts).map(([id,options])=>{const who=joined.find(p=>String(p.id)===id)||allEntries?.find?.(p=>String(p.id)===id);return <li key={id}>{who?.name||id}: {options.map(o=><button key={o.legion} type="button" className="tw-btn" onClick={()=>onSavePower?.(id,o.value)}>{format(o.value)} (Legion {o.legion})</button>)}</li>})}</ul>
    </section>}

    {(changes.total>0||Object.keys(saved.teamVacancies||{}).length>0)&&hasTeams&&<section className="tw-section" aria-label="Registration changes" data-tw-changes ref={changesRef}>
      <h2 className="tw-h2 tw-warn">{plural(reviewCount||1,'team')} {(reviewCount||1)===1?'needs':'need'} review</h2>
      <p className="tw-muted">Other allocations are unchanged.</p>
      <ul className="tw-list">
        {changes.withdrawals.map(w=><li key={w.id}>{w.name} is no longer registered. {def[w.team]?.name||w.team} has a space{w.wasLeader?' and no leader':''}{w.building?' · was at '+w.building:''}.</li>)}
        {changes.newcomers.map(n=><li key={n.id}>{n.name} is registered but has no team.</li>)}
      </ul>
      {Object.keys(saved.teamVacancies||{}).length>0&&<button type="button" className="tw-btn" onClick={()=>run({type:'review-vacancies'})}>Mark as reviewed</button>}
      {changes.substitutes.length>0&&<p className="tw-muted">{plural(changes.substitutes.length,'substitute')} available. Choose who steps in.</p>}
    </section>}

    {issues.length>0&&<p className="tw-alert" role="alert">Review relationships · {issues.map(([x,y])=>nameOf(x)+' and '+nameOf(y)).join(', ')}</p>}
    <section className="tw-section" aria-label="Troop power balance" data-sticky={hasTeams&&!settingsOpen&&!preview} data-tw-balance>
      <div className="tw-row">
        <h2 className="tw-h2">{hasTeams?'Team balance':'Balance settings'}{hasTeams&&<Help label="About troop power">Troop power is shared by both legions for this event. Balance compares recorded troop power only. It doesn’t measure overall readiness.</Help>}</h2>
        <button type="button" className="tw-textbtn" aria-expanded={settingsOpen||!hasTeams} data-tw-settings-toggle onClick={()=>setSettingsOpen(v=>!v)} hidden={!hasTeams}>Balance settings</button>
      </div>
      {hasTeams&&<div className="tw-bars" data-tw-bars>
        {compare.rows.map(row=>{const share=compare.target?.[row.id];
          return <div className="tw-bar-row" key={row.id} data-team-bar={row.id}>
            <span className="tw-bar-name"><i className="tw-dot" style={{background:row.colour}}/>{row.name}</span>
            <div className="tw-bar" role="img" aria-label={row.name+' '+format(row.power)}><i style={{width:row.power===null||!compare.max?'0%':(row.power/compare.max*100)+'%',background:row.colour}}/></div>
            <span className="tw-bar-val tw-num" data-power-value>{row.power===null?<span className="tw-sub" aria-label="Power not recorded">—</span>:format(row.power)}</span>
            {isFoundry&&<div className="fv-duty">
              <span>{dutyLabel(row.id)}</span>
              <span>Target {goal.total||!goal.provisional?format(Math.round(goal.targets[row.id])):'—'} · {Math.round(100*(activeWeights[row.id]||1))}% strength</span>
            </div>}
            {!isFoundry&&share&&<span className="tw-sub tw-target" data-tw-target>Target {Math.round(share.share*100)}%{share.actual!==null?' · now '+Math.round(share.actual*100)+'%':''}</span>}
          </div>})}
        <p className="tw-diff" data-tw-difference>{compare.comparable
          ?<><span className="tw-num">Power difference {formatPowerDifference(compare.difference,kind)}</span>{compare.fraction!==null&&<span className="tw-sub" title="Difference ÷ strongest team"> · {formatPercentage(compare.fraction)} of strongest</span>}{compare.target&&<span className="tw-sub"> · custom targets</span>}</>
          :<span className="tw-sub">Record troop power for at least two teams to compare them.</span>}</p>
        {compare.missing>0&&<p className="tw-sub" data-tw-incomplete>Recorded power excludes {plural(compare.missing,'player')}. Totals and targets are provisional.</p>}
        {isFoundry&&coverage}
      </div>}
      {(!hasTeams||settingsOpen)&&<div className="tw-settings" data-tw-settings>
        <div className="tw-fields">
          <div><label className="tw-label" htmlFor="tw-count">Teams</label>
            <select id="tw-count" className="tw-select" value={count} onChange={e=>{setCount(Number(e.target.value));setPreview(null)}}>{[2,3,4,5,6].map(n=><option key={n} value={n}>{n}</option>)}</select></div>
          <div className="tw-seg" role="radiogroup" aria-label="Balance mode">
            {[['even','Even strength'],['custom','Custom strength'],['manual','Manual']].map(([id,label])=><button type="button" key={id} role="radio" aria-checked={mode===id} onClick={()=>{setMode(id);setPreview(null)}}>{label}</button>)}
          </div>
        </div>
        {mode==='custom'&&<div className="tw-weights">{TEAM_NAMES.slice(0,count).map(t=>{const name=def[t]?.name||t;return <label key={t} className="tw-weight"><span>{name}</span>
          <input type="number" min="1" step="1" inputMode="numeric" aria-label={'Relative weight for '+name} className="tw-input" value={weights[t]??1} onChange={e=>{setWeights(w=>({...w,[t]:e.target.value}));setPreview(null)}}/></label>})}
          <p className="tw-sub tw-wide">Weights are relative. A team weighted 2 aims for twice the troop power of a team weighted 1.</p></div>}
        {mode==='manual'&&<p className="tw-sub">Move players yourself. Nothing is rebalanced.</p>}
        <label className="tw-check-row"><input type="checkbox" checked={preferencesEnabled} onChange={e=>{setPreferencesEnabled(e.target.checked);setPreview(null)}}/> Keep preferred teammates together and mix languages</label>
        <details className="tw-adv" data-tw-advanced><summary>More options</summary>
          <details className="tw-adv" data-tw-leaders><summary>Team leaders · {new Set([...Object.values(leaders),...leaderPick]).size}/{count}</summary>
            <div className="tw-choices" role="group" aria-label="Team leaders">{eligible.map(p=>{const on=leaderPick.includes(p.id)||Object.values(leaders).includes(p.id);const full=!on&&new Set([...Object.values(leaders),...leaderPick]).size>=count;
              return <button type="button" key={p.id} className={'tw-btn'+(on?' tw-on':'')} aria-pressed={on} disabled={full||Object.values(leaders).includes(p.id)} onClick={()=>{setLeaderPick(cur=>cur.includes(p.id)?cur.filter(x=>x!==p.id):[...cur,p.id]);setPreview(null)}}>{p.name}</button>})}</div></details>
          <label className="tw-check-row"><input type="checkbox" checked={useSizes} onChange={e=>{setUseSizes(e.target.checked);setPreview(null)}}/> Set team sizes</label>
          {useSizes&&<div className="tw-weights">{TEAM_NAMES.slice(0,count).map(t=>{const name=def[t]?.name||t;return <label key={t} className="tw-weight"><span>{name}</span>
            <input type="number" min="0" step="1" inputMode="numeric" aria-label={'Players on '+name} className="tw-input" value={sizes[t]??''} onChange={e=>{setSizes(w=>({...w,[t]:e.target.value}));setPreview(null)}}/></label>})}</div>}
          {hasTeams&&<label className="tw-check-row"><input type="checkbox" checked={onlyNew} onChange={e=>{setOnlyNew(e.target.checked);setPreview(null)}}/> Only place unassigned players</label>}
          {hasTeams&&<details className="tw-adv" data-tw-swap-teams><summary>Swap two teams</summary>
            <div className="tw-choices"><select className="tw-select tw-assign" aria-label="First team" value={swapPair[0]} onChange={e=>setSwapPair([e.target.value,swapPair[1]])}><option value="">First team</option>{defs.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select>
              <select className="tw-select tw-assign" aria-label="Second team" value={swapPair[1]} onChange={e=>setSwapPair([swapPair[0],e.target.value])}><option value="">Second team</option>{defs.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select>
              <button type="button" className="tw-btn" disabled={!swapPair[0]||!swapPair[1]||swapPair[0]===swapPair[1]} onClick={()=>{const r=run({type:'swap-teams',a:swapPair[0],b:swapPair[1]});if(r.status==='applied')setSwapPair(['',''])}}>Swap teams</button></div>
            <p className="tw-sub">Players exchange teams. Leaders go with their players. Buildings stay in place.</p></details>}
        </details>
        <p className="tw-sub">Locked players, manual moves and leaders stay where they are.</p>
        {mode!=='manual'&&<div className="tw-choices"><button type="button" className="tw-btn" disabled={eligible.length<count} onClick={()=>buildPreview()}>Preview teams</button></div>}
        {eligible.length<count&&<p className="tw-sub">Add at least {count} combatants to prepare {count} teams.</p>}
      </div>}
      {preview&&<div className="tw-preview" data-tw-preview role="region" aria-label="Team preview">
        {preview.infeasible.length>0?<ul className="tw-list tw-warn">{preview.infeasible.map(m=><li key={m}>{m}</li>)}</ul>:<>
          <p className="tw-muted">Review the proposed changes before applying them.</p>
          <table className="tw-table"><thead><tr><th>Team</th><th className="tw-r">Now</th><th className="tw-r">After</th></tr></thead><tbody>
            {TEAM_NAMES.slice(0,preview.result?.teamCount||count).map(t=>{const b=preview.before?.[t],a=preview.after?.[t];
              return <tr key={t}><td><i className="tw-dot" style={{background:def[t]?.colour}}/>{def[t]?.name||t}</td>
              <td className="tw-r tw-num">{b?<>{format(b.count-b.missing>0?b.power:null)}<span className="tw-sub"> · {b.count}</span></>:'–'}</td>
              <td className="tw-r tw-num">{a?<>{format(a.count-a.missing>0?a.power:null)}<span className="tw-sub"> · {a.count}</span></>:'–'}</td></tr>})}
          </tbody></table>
          <p className="tw-sub" data-tw-preview-summary>{plural(preview.changed.length,'player moves','players move')}{impact?.teamsAffected.length?' · '+plural(impact.teamsAffected.length,'team')+' affected':''}{preview.unassigned.length?' · '+preview.unassigned.length+' unassigned':''}{preview.missingPower?' · '+preview.missingPower+' without power':''}{preview.unmet?' · '+preview.unmet+' preferred '+(preview.unmet===1?'pairing is':'pairings are')+' split':''}</p>
          {preview.changed.length>0&&<ul className="tw-list tw-sub" data-tw-moves>{preview.changed.slice(0,6).map(c=><li key={c.id}>{nameOf(c.id)}: {c.from?def[c.from]?.name||c.from:'No team'} → {def[c.to]?.name||c.to}</li>)}{preview.changed.length>6&&<li>and {preview.changed.length-6} more</li>}</ul>}
          {impact&&(impact.protectedPlayers>0||impact.protectedLeaders>0)&&<p className="tw-sub" data-tw-protected>Staying put: {[impact.protectedPlayers&&plural(impact.protectedPlayers,'locked player'),impact.protectedLeaders&&plural(impact.protectedLeaders,'team leader')].filter(Boolean).join(' · ')}.</p>}
          {impact?.countChanges.length>0&&<p className="tw-sub">Team sizes: {impact.countChanges.map(c=>def[c.team]?.name+' '+c.from+' → '+c.to).join(' · ')}.</p>}
          {preview.explanation?.filter(e=>e.text).map(e=><p className="tw-sub" key={e.kind} data-tw-explain={e.kind}>{e.text}</p>)}
          {preview.weights&&<p className="tw-sub">Aiming for custom targets: {TEAM_NAMES.slice(0,preview.result?.teamCount||count).map(t=>def[t]?.name+' '+preview.weights[t]).join(' : ')}.</p>}
          {isFoundry&&impact?.buildingChanges>0&&<p className="tw-sub tw-warn" data-tw-building-impact>{plural(impact.buildingChanges,'player')} would need a new building.</p>}
        </>}
        {stalePreview&&<p className="tw-alert" role="alert" data-tw-stale-preview>The plan changed after this preview. Preview again.</p>}
        <div className="tw-choices">
          {preview.result&&!stalePreview&&<button type="button" className="tw-btn tw-primary" disabled={!preview.changed.length&&preview.result.teamCount===saved.teamCount} onClick={applyPreview}>Apply teams</button>}
          {stalePreview&&<button type="button" className="tw-btn tw-primary" onClick={()=>buildPreview()}>Preview again</button>}
          <button type="button" className="tw-btn" onClick={()=>setPreview(null)}>Cancel</button>
        </div>
      </div>}
    </section>

    {savePrefs&&<Library {...{saved,library,updateLib,defs,run,hasTeams,setCount,setSettingsOpen,chooseSetup,setPreview}}/>}
    {unassigned.length>0&&hasTeams&&<section className="tw-section" aria-label="Unassigned players" data-tw-unassigned>
      <h2 className="tw-h2">Unassigned <span className="tw-muted">{unassigned.length}</span></h2>
      <ul className="tw-players">{unassigned.map(p=><li className="tw-player" key={p.id}><div className="tw-player-row"><div className="tw-player-main"><span className="tw-name">{p.name}</span></div>
        <span className="tw-power tw-static" data-missing={!p.hasPower||undefined}>{p.hasPower?format(p.power):'—'}</span>
        <select className="tw-select tw-assign" aria-label={'Assign '+p.name+' to a team'} value="" onChange={e=>{if(e.target.value)run({type:'move',playerId:p.id,to:e.target.value})}}><option value="">Assign…</option>{defs.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select></div></li>)}</ul>
    </section>}

    {hasTeams&&<section className="tw-section" aria-label="Teams" data-tw-teams>
      <div className="tw-row"><h2 className="tw-h2">Teams</h2>
        <div className="tw-choices tw-tight">
          <button type="button" className="tw-textbtn" aria-pressed={select} onClick={()=>select?endSelect():setSelect(true)}>{select?'Done':'Select'}</button>
          <ActionMenu label="Team list options" open={teamsMenu} onOpen={()=>setTeamsMenu(true)} onClose={()=>setTeamsMenu(false)}
            items={[{id:'expand',label:'Expand all',disabled:allOpen,onSelect:()=>toggleAll(true)},
              {id:'collapse',label:'Collapse all',disabled:ids.every(id=>!open[id]),onSelect:()=>toggleAll(false)}]}/>
        </div></div>
      {defs.map(d=>{
        const members=assigned.filter(p=>teams[p.id]===d.id).sort((a,b)=>Number(b.hasPower)-Number(a.hasPower)||(b.power||0)-(a.power||0)||a.name.localeCompare(b.name));
        const t=totals[d.id]||{count:0,power:0,missing:0};const leader=leaders[d.id];const isOpen=!!open[d.id];
        const known=t.count-t.missing>0;
        return <div className="tw-panel" style={{'--team':d.colour}} key={d.id} data-team={d.id} data-open={isOpen}>
          <div className="tw-teamhead">
            <button type="button" className="tw-teambtn" aria-expanded={isOpen} aria-controls={'tw-body-'+d.id} onClick={()=>toggle(d.id)}>
              <span className="tw-teamline"><i className="tw-dot" style={{background:d.colour}}/><span className="tw-teamtitle">{d.name}{saved.teamMeta?.[d.id]?.role==='gather'?' · Gathering':saved.teamMeta?.[d.id]?.role==='loot'?' · Looting':''}</span>
                <span className="tw-teamtotal tw-num" data-team-power>{known?format(t.power):'—'}</span><span className="tw-chev" data-open={isOpen}><ChevronIcon/></span></span>
              <span className="tw-sub tw-indent" data-team-summary>{plural(t.count,'player')}{leader?' · Leader '+nameOf(leader):''}{t.missing>0&&known?' · '+t.missing+' power not recorded':''}{withdrawnByTeam[d.id]>0?' · '+withdrawnByTeam[d.id]+' left':''}</span>
              <span className="tw-sub tw-indent tw-line3"><LanguageChips members={members} counts limit={6}/></span>
            </button>
            <button type="button" className="tw-icon" aria-label={'Edit team '+d.name} title="Edit team" onClick={()=>setEditing({id:d.id,name:d.name,colour:d.colour})}><PencilIcon/></button>
          </div>
          {isOpen&&intel[d.id]&&<details className="fv-intel"><summary>Team communication and backup leader</summary>
            <p>{({gap:'Some players need a translator.',bridge:'A teammate can translate.',direct:'Leader matches all recorded languages.',unknown:'Language coverage unknown.',none:'Choose a leader.'})[intel[d.id].language.kind]}</p>
            <p>Backup leader · {nameOf(intel[d.id].backups[0]?.id)||'None recorded'}</p>
            <p>Reliance on key players · {intel[d.id].dependency.share==null?'Unknown':Math.round(100*intel[d.id].dependency.share)+'% of recorded power'}</p>
          </details>}
          {isOpen&&<ul className="tw-players"  id={'tw-body-'+d.id}>{members.length?members.map(p=>renderPlayer(p,d.id)):<li className="tw-sub tw-empty">No players on this team yet.</li>}</ul>}
        </div>;
      })}
    </section>}

    {select&&hasTeams&&<div className="tw-bulk" role="toolbar" aria-label="Selected players" data-tw-bulk>
      <div className="tw-bulk-row">
        <strong className="tw-bulk-count">{picked.length} selected</strong>
        <select className="tw-select" aria-label="Move selected players to" value={bulkTo} disabled={!picked.length} onChange={e=>setBulkTo(e.target.value)}><option value="">Move to…</option>{defs.map(d=>{const reason=checkDestination({type:'bulk-move',playerIds:picked,to:d.id});return <option key={d.id} disabled={!!reason} value={d.id}>{d.name}{reason?' · '+reason:''}</option>})}</select>
        <button type="button" className="tw-btn" disabled={!picked.length} onClick={()=>run({type:'lock',playerIds:picked,locked:true})}>Lock</button>
        <button type="button" className="tw-btn" disabled={!picked.length} onClick={()=>run({type:'lock',playerIds:picked,locked:false})}>Unlock</button>
        <button type="button" className="tw-btn" onClick={endSelect}>Done</button>
      </div>
      {bulkTo&&picked.length>0&&(bulkMovable.length
        ?renderImpact(Object.fromEntries(bulkMovable.map(id=>[id,bulkTo])),{confirmLabel:'Move '+bulkMovable.length,onCancel:()=>setBulkTo(''),
          skipNote:bulkHeld>0?<p className="tw-sub">{plural(bulkHeld,'locked player or team leader','locked players and team leaders')} stay where they are.</p>:null,
          onConfirm:()=>{const r=run({type:'bulk-move',playerIds:picked,to:bulkTo});if(r.status==='applied'){setPicked([]);setBulkTo('')}}})
        :<p className="tw-sub">Nobody selected can move to that team.</p>)}
    </div>}

    {hasTeams&&!isFoundry&&<section className="tw-section" aria-label="Review and share" data-tw-review ref={reviewRef}>
      <div className="tw-row">{(stage.key!=='review'||reviewOpen)?<button type="button" className="tw-textbtn" aria-expanded={reviewOpen} onClick={()=>setReviewOpen(v=>!v)}>{reviewOpen?'Hide plan review':'Review plan'}</button>:<span/>}
        {isFoundry&&stage.key!=='buildings'&&<button type="button" className="tw-textbtn" onClick={onOpenBuildings}>Buildings</button>}</div>
      {reviewOpen&&<div className="tw-review">
        {readiness.blockers.length>0&&<><h3 className="tw-h3">Needs attention</h3><ul className="tw-list" data-tw-blockers>{readiness.blockers.map(b=><li key={b}>{b}</li>)}</ul></>}
        {readiness.warnings.length>0&&<><h3 className="tw-h3">Optional</h3><ul className="tw-list tw-muted" data-tw-warnings>{readiness.warnings.map(b=><li key={b}>{b}</li>)}</ul></>}
        {!issues.length&&readiness.ready&&<p className="tw-ok">Nothing is blocking this plan.</p>}
        <div className="tw-seg" role="radiogroup" aria-label="Announcement format">
          {[['compact','Compact'],['detailed','Detailed']].map(([id,label])=><button type="button" key={id} role="radio" aria-checked={style===id} onClick={()=>{setStyle(id);setDraft(null)}}>{label}</button>)}
        </div>
        {isStale&&<p className="tw-alert" role="alert" data-tw-stale>The plan has changed. Update your announcement before sharing. <button type="button" className="tw-link" onClick={()=>setDraft(null)}>Update message</button></p>}
        <textarea className="tw-text" rows={style==='detailed'?14:9} aria-label="Announcement" value={bodyText} onChange={e=>setDraft({text:e.target.value,fingerprint:draft?.fingerprint??fingerprint})}/>
        <div className="tw-choices"><button type="button" className="tw-btn tw-primary" onClick={copy}>Copy announcement</button></div>
      </div>}
    </section>}

    {editing&&<TeamDialog library={library} updateLib={updateLib} slot={saved} editing={editing} onClose={()=>setEditing(null)} onApply={(name,colour,role)=>{const r=run({type:'identity',role,team:editing.id,name,colour});if(r.status==='applied')setEditing(null);return r}} onReset={()=>{const r=run({type:'reset-identity',team:editing.id});if(r.status==='applied')setEditing(null)}}/>}
  </div>;
}

function TeamDialog({library,updateLib,slot,editing,onClose,onApply,onReset}){
  const ref=useRef(null);
  const [role,setRole]=useState(slot.teamMeta?.[editing.id]?.role||'standard')
  const [keep,setKeep]=useState(false)
  const [tone,setTone]=useState(()=>TEAM_SWATCHES.some(r=>r[2]===String(editing.colour).toUpperCase())?2:1);
  const [name,setName]=useState(editing.name),[colour,setColour]=useState(editing.colour),[hex,setHex]=useState(editing.colour);
  useEffect(()=>{const el=ref.current;if(el&&!el.open){try{el.showModal()}catch{el.setAttribute('open','')}}},[]);
  const nameCheck=validateTeamName(name,slot,editing.id),colourCheck=validateTeamColour(colour,slot,editing.id);
  const pickColour=value=>{setHex(value);const v=validateTeamColour(value,slot,editing.id);if(v.ok)setColour(v.value)};
  const unchanged=nameCheck.ok&&colourCheck.ok&&nameCheck.value===editing.name&&colourCheck.value===editing.colour.toUpperCase();
  return <dialog ref={ref} className="tw-dialog" aria-labelledby="tw-edit-title" onCancel={onClose} onClose={onClose}>
    <h2 className="tw-h2" id="tw-edit-title">Edit team</h2>
    <div className="tw-preview-chip" aria-live="polite"><i className="tw-dot" style={{background:colourCheck.ok?colourCheck.value:'#5b6b7c'}}/>{nameCheck.ok?nameCheck.value:'Team name'}</div>
    <label className="tw-label" htmlFor="tw-name">Team name</label>
    <input id="tw-name" className="tw-input" maxLength={TEAM_NAME_LIMIT} value={name} onChange={e=>setName(e.target.value)} aria-invalid={!nameCheck.ok}/>
    {!nameCheck.ok&&<p className="tw-warn" role="alert">{nameCheck.error}</p>}
    <label className="tw-label">Saved teams<select className="tw-select" value="" onChange={e=>{const item=library.identities[e.target.value];if(item){setName(item.name);pickColour(item.colour);setTone(item.tone)}}}><option value="">Choose a team</option>{Object.entries(library.identities||{}).map(([id,item])=><option key={id} value={id}>{item.name}</option>)}</select></label>
    <label className="tw-label">Role<select className="tw-select" value={role} onChange={e=>setRole(e.target.value)}><option value="standard">Standard</option><option value="gather">Gathering</option><option value="loot">Looting</option></select></label>
    <span className="tw-label" id="tw-colour-label">Team colour</span>
    <div className="tw-seg" role="group" aria-label="Palette">{[[2,'Soft'],[1,'Vibrant']].map(([n,l])=><button type="button" key={n} aria-pressed={tone===n} onClick={()=>{setTone(n);const row=TEAM_SWATCHES.find(r=>r.includes(colour));if(row)pickColour(row[n])}}>{l}</button>)}</div>
    <div className="tw-swatches" role="group" aria-labelledby="tw-colour-label">{TEAM_SWATCHES.map(row=>{const c=row[tone];return <button type="button" key={c} className="tw-swatch" aria-label={'Use colour '+row[0]+(tone===2?' (soft)':'')+' '+c} aria-pressed={colourCheck.ok&&colourCheck.value===c} onClick={()=>pickColour(c)}><span style={{background:c}}/></button>})}
      <input id="tw-colour" className="tw-picker" type="color" aria-label="Choose any colour" value={colourCheck.ok?colourCheck.value.toLowerCase():'#000000'} onChange={e=>pickColour(e.target.value)}/></div>
    <details className="tw-adv"><summary>Custom HEX</summary><label className="tw-label" htmlFor="tw-hex">HEX colour</label><input id="tw-hex" className="tw-input" value={hex} onChange={e=>pickColour(e.target.value)} aria-invalid={!colourCheck.ok}/></details>
    {!colourCheck.ok&&<p className="tw-warn" role="alert">{colourCheck.error}</p>}
    {colourCheck.warnings?.map(w=><p className="tw-warn" key={w}>{w}</p>)}
    <label className="tw-check-row"><input type="checkbox" checked={keep} onChange={e=>setKeep(e.target.checked)}/>Save for future events</label>
    <div className="tw-choices tw-dialog-actions">
      <button type="button" className="tw-btn" onClick={onReset}>Reset to default</button>
      <button type="button" className="tw-btn" onClick={onClose}>Cancel</button>
      <button type="button" className="tw-btn tw-primary" disabled={!nameCheck.ok||!colourCheck.ok||(unchanged&&!keep&&role===(slot.teamMeta?.[editing.id]?.role||'standard'))} onClick={()=>{if(keep)updateLib({identities:{...library.identities,[crypto.randomUUID()]:{name:nameCheck.value,colour:colourCheck.value,tone}}});if(unchanged&&role===(slot.teamMeta?.[editing.id]?.role||'standard'))onClose();else onApply(nameCheck.value,colourCheck.value,role)}}>Apply</button>
    </div>
  </dialog>;
}
