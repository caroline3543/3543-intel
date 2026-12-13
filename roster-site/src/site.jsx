import {startSave} from './saveFeedback.js';
import './saveFeedback.css';
import {StateSpaces} from './StateSpaces.jsx';
import {PlanOrganisers} from './components/PlanOrganisers.jsx';
import {PlannerPresence} from './foundry/PlannerPresence.jsx';
import {displayedPlanAttribution} from './confirmedPlanAttribution.js'
import {BetaBadge} from './components/BetaBadge.jsx';
import {SoftDarkProfile} from '../../src/components/players/SoftDarkProfile.jsx';
import {GlobalSearchButton} from './components/GlobalSearchButton.jsx';
import {prepareQuickRegistration} from './components/globalPlayerSearch.js';
import {usePriorityPlayerRefresh} from './usePriorityPlayerRefresh.js';
import {ProfileSettings, ProfileSettingsButton, UnlinkedProfileCard} from './components/OrganiserProfile.jsx';
import {AttendanceExtension} from '../../src/components/players/SoftDarkProfile.jsx';
import {PastProfile} from './events/PastProfile.jsx';
import {applyPast} from './events/history.js';
import {useOrganiserProfile} from './organiserProfile.js';
import {useCastleReadiness} from './castle/useCastleReadiness.js';
import {sameWorkspaceValue} from '../shared/workspace.js';
import {readEventDraft,writeEventDraft,discardEventDraft,prepareDraftRecovery,recoverStoredEventDraft} from './temporaryEventDraft.js';
import {loadTemporaryRosters,saveTemporaryRosters} from './temporaryRosters.js';
import {preparePriorityRefresh} from '../server/priorityRosterRefresh.js';
import {CastleJoinerFinder} from './castle/CastleJoinerFinder.jsx';
import {castleBoard,castleRecords} from '../../src/services/castleJoiners.js';
import {EventCommandCentre} from './events/EventCommandCentre.jsx';
import {workspaceRequest} from './sharedWorkspace.js';
import {playerSearchFields} from '../../src/services/playerNames.js';
import {useMembershipRefresh} from './useMembershipRefresh.js';
import {membershipScheduleSummary} from '../../src/services/membershipSummary.js';
import {applyTalBulk} from './tal/bulkActions.js';
import {applyTalSheetSnapshot} from './tal/sheetSync.js';
import {BattlePlanner} from './battle/BattlePlanner.jsx';
import {EventPlanner} from './foundry/EventPlanner.jsx';
import {EVENT_NAMES,updateEventPlanner,plannerKey,plannerSlot} from '../../src/services/eventPlanner.js';
import {SvsComparison} from './svs/SvsComparison.jsx';
import {INTENT_EVENT} from './compare/state.js';
import {applyBattleAction} from './battle/model.js';
import {withAutomaticRoles} from './tal/autoRoles.js';
import {createImportSaver,sharedWorkspaceAdapters} from './importSave/importSaver.js';
import {inspectImportOperation} from '../../src/services/importOperations.js';
import {renameFormerAlliances} from '../../src/services/formerAllianceNames.js';
import {applyTroopChanges,troopsVerified} from '../../src/services/troopPoll.js';
import {fetchMightpulsePlayer} from '../../src/services/mightpulseService.js';
import {WorkspaceOptions} from './components/WorkspaceOptions.jsx';
import {describeWorkspace,relativeTime,syncIndicator} from './components/workspaceState.js';
import {publicFailure,systemMessage} from '../shared/systemMessages.js';
import {usePlayerSpreadsheet} from './usePlayerSpreadsheet.js';
import {plannedMemberIds} from '../../src/services/talRosterService.js';
import {useSharedWorkspace} from './useSharedWorkspace.js';
import {normalizeRankings,rankingProfileUpdates} from '../../src/services/stateRankingsService.js';
import {BottomNav} from './components/BottomNav.jsx';
import {NameChanges} from './components/NameChanges.jsx';
import {mightpulseRequest} from '../../src/services/mightpulseService.js';
import {applyPlayerDetails} from '../../src/services/playerDetailsService.js';
import {lazy,Suspense,useCallback,useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {TalTab} from './tal/TalTab.jsx';
import {newPlan} from './tal/planner.js';
import {AllianceSetup,DEFAULT_ALLIANCES} from './components/AllianceSetup.jsx';
import {QuickTour} from './components/QuickTour.jsx';
import {readPreferences,savePreferences,tapFeedback} from './preferences.js';
import {C} from '../../src/utils/constants.js';
import {PlayerAvatar} from '../../src/components/players/PlayerAvatar.jsx';
import {RosterTab} from '../../src/components/players/RosterTab.jsx';
import {AllianceImportPanel} from '../../src/components/workspaces/AllianceImportPanel.jsx';
import {DeleteConfirmModal} from '../../src/components/common/DeleteConfirmModal.jsx';
import {loadFromStorage,saveToStorage} from '../../src/services/exportImportService.js';
import {mergeAllianceProfiles,reconcileAllianceMembership} from '../../src/services/allianceImportService.js';
import {withBuiltinRole} from '../../src/utils/roles.js';
import {addRecordedLanguage,withGameLanguage} from '../../src/services/gameLanguageService.js';
const NO_ORGANISER_NAME='Add your organiser name in Profile settings before assigning organisers.';
const IntelligenceWorkspace=lazy(()=>import('./intelligence/ui/IntelligenceWorkspace.jsx').then(module=>({default:module.IntelligenceWorkspace})));
const GlobalPlayerSearch=lazy(()=>import('./components/GlobalPlayerSearch.jsx').then(module=>({default:module.GlobalPlayerSearch})));
const button={minHeight:44,padding:'10px 14px',fontSize:14,fontWeight:600,borderRadius:10,border:`1px solid ${C.border}`,background:C.section,color:C.icy,cursor:'pointer'};
const eventCards=[
  {id:'canyon',label:'Canyon Clash',description:'Team planning and attendance',available:true,
    icon:'m3 20 6-15 4 7 4-5 5 13H3Z'},
  {id:'foundry',label:'Foundry',description:'Team planning and assignments',available:true,
    icon:'M3 21V11l6-4v5l6-4v5l6-4v12H3Zm4-4h2m3 0h2m3 0h2M4 9V3h3v4'},
  {id:'castle',label:'Castle Battle',description:'Joiner finder',available:true,
    icon:'M4 21V9H2V4h3v3h3V4h3v5H9v3h6V9h-2V4h3v3h3V4h3v5h-2v12H4Zm6 0v-4h4v4'},
  {id:'tal',label:'Tundra Arms League',description:'Under development',available:true,
    icon:'M8 21h8m-4-4v4M7 4h10v7a5 5 0 0 1-10 0V4Zm0 2H3v2a4 4 0 0 0 4 4m10-6h4v2a4 4 0 0 1-4 4'},
];
const empty={players:[],events:[],customRoles:[],settings:{stateId:'3573'}};
export function relativeRefreshAge(timestamp,now=Date.now()){
  const ms=Date.parse(timestamp||'');
  if(!Number.isFinite(ms)||ms>now+60000)return 'Never refreshed';
  const elapsed=Math.max(0,now-ms);
  if(elapsed<60000)return 'Just now';
  const minutes=Math.floor(elapsed/60000);
  if(minutes<60)return minutes+' min ago';
  const hours=Math.floor(minutes/60);
  if(hours<24)return hours+' hr'+(hours===1?'':'s')+' ago';
  const days=Math.floor(hours/24);
  return days+' day'+(days===1?'':'s')+' ago';
}

export function SiteApp(){
  const [preferences,setPreferences]=useState(()=>readPreferences());
  function updatePreferences(patch){setPreferences(savePreferences(patch));}
  useEffect(()=>{
    const feedback=event=>{const target=event.target.closest?.('button,[role="button"],input[type="checkbox"],input[type="radio"]');if(target&&!target.disabled&&!target.hasAttribute('data-role-feedback')&&target.getAttribute('aria-disabled')!=='true')tapFeedback(preferences.haptics);};
    document.addEventListener('click',feedback,true);
    return()=>document.removeEventListener('click',feedback,true);
  },[preferences.haptics]);
  const interactionStyles=<style>{`
    @media (prefers-reduced-motion: no-preference) {
      button, [role="button"], input[type="checkbox"], input[type="radio"] { transition: background-color 140ms ease, border-color 140ms ease, color 140ms ease, transform 110ms ease, opacity 140ms ease; }
      button:not(:disabled):active, [role="button"]:not([aria-disabled="true"]):active { transform: scale(.975); }
      [draggable="true"]:active { opacity:.86; }
    }
    button:focus-visible, [role="button"]:focus-visible, input:focus-visible, select:focus-visible { outline: 2px solid #E6BF7B; outline-offset: 2px; }
    @media (prefers-reduced-motion: reduce) { *, *::before, *::after { scroll-behavior:auto !important; animation-duration:.01ms !important; transition-duration:.01ms !important; } }
  `}</style>;
  const [organiser,setOrganiser]=useState('');
  const [access,setAccess]=useState('checking'),[password,setPassword]=useState(''),[remember,setRemember]=useState(false),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  useEffect(()=>{fetch('/api/session',{credentials:'same-origin'}).then(r=>r.json()).then(data=>{setOrganiser(data.organiser||'');setAccess(data.authenticated?'open':'locked');if(data.error)setError(systemMessage('offline').description);}).catch(()=>{setAccess('locked');setError('Unable to check access. Try again.');});const lock=()=>{saveTemporaryRosters(sessionStorage,null);setAccess('locked');setError(systemMessage('expired').description);};window.addEventListener('roster:locked',lock);return()=>window.removeEventListener('roster:locked',lock);},[]);
  async function login(event){event.preventDefault();setBusy(true);setError('');try{const response=await fetch('/api/session',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({password,remember,organiser})});const data=await response.json();if(!response.ok)throw Object.assign(Error('Sign in failed'),{status:response.status});setOrganiser(data.organiser||'');setPassword('');setAccess('open');}catch(e){setError(e.status===401?systemMessage('password').description:e.status===429?'Too many sign-in attempts. Try again in 15 minutes.':publicFailure(e));}finally{setBusy(false);}}
  async function logout(){try{const r=await fetch('/api/session',{method:'DELETE',credentials:'same-origin',headers:{'Content-Type':'application/json'}});if(!r.ok)throw new Error();setAccess('locked');}catch{setError('Unable to sign out. Try again.');}}
  if(access==='checking')return <>{interactionStyles}<p style={{padding:24,color:C.icy}}>Checking access…</p></>;
  if(access==='open')return <>{interactionStyles}<StateSpaces onLogout={logout}>{picker=><Members picker={picker} onLogout={logout} error={error} preferences={preferences} onPreferencesChange={updatePreferences}/>}</StateSpaces></>;
  return <>{interactionStyles}<main style={{maxWidth:420,margin:'12vh auto 0',padding:24}}><div style={{color:C.gold,fontSize:14,fontWeight:700}}>STATE 3573</div><h1 style={{fontSize:30,margin:'10px 0'}}>Caroline’s roster</h1><p style={{fontSize:16,color:C.icy,lineHeight:1.6}}>Enter the leader password to open the shared roster.</p><form onSubmit={login}><label htmlFor="organiser" style={{fontSize:14,color:C.icy}}>Your name or in-game name</label><input id="organiser" required maxLength={60} autoComplete="nickname" value={organiser} onChange={e=>setOrganiser(e.target.value)} style={{...button,width:'100%',margin:'8px 0 12px',fontSize:16,color:C.white}}/><label htmlFor="password" style={{fontSize:14,color:C.icy}}>Site password</label><input id="password" type="password" autoComplete="current-password" required value={password} onChange={e=>setPassword(e.target.value)} style={{...button,width:'100%',margin:'8px 0 12px',fontSize:16,color:C.white}}/><label style={{display:'flex',alignItems:'center',gap:10,margin:'4px 0 14px',fontSize:14,color:C.icy,minHeight:44,cursor:'pointer'}}><input type="checkbox" checked={remember} onChange={e=>setRemember(e.target.checked)} style={{width:20,height:20,accentColor:C.gold,flexShrink:0}}/><span>Remember me for 30 days</span></label>{error&&<p role="alert" style={{color:C.red}}>{error}</p>}<button disabled={busy} style={{...button,width:'100%',background:C.gold,color:C.bg}}>{busy?'Opening…':'Open roster'}</button></form><p style={{fontSize:13,color:C.icy,lineHeight:1.5,marginTop:20}}>Game lookups use Caroline’s API allowance. Your browser can save your password for autofill. Remember me keeps this device signed in using a secure session. Anyone with the leader password can edit the shared roster. Organiser names are self-declared and used for coordination.</p></main></>;
}
function Members({picker,onLogout,error,preferences,onPreferencesChange}){
  const [tab,setTab]=useState('members');
  const [transferEvents,setTransferEvents]=useState([]);
  useEffect(()=>{
    let active=true;
    let refreshing=false;
    async function refreshTransfers(){
      if(refreshing)return;
      refreshing=true;
      try{
        const events=[];
        let cursor=null;
        do {
          const path=cursor===null?'/api/transfers':'/api/transfers?before='+encodeURIComponent(cursor);
          const response=await fetch(path,{credentials:'same-origin',cache:'no-store'});
          if(!response.ok||!active)return;
          const result=await response.json();
          const next=result.nextCursor??null;
          if(!Array.isArray(result.events)||(next!==null&&
            (typeof next!=='string'||!/^[1-9]\d{0,18}$/.test(next)||(cursor!==null&&BigInt(next)>=BigInt(cursor)))))return;
          events.push(...result.events);
          cursor=next;
        } while(cursor!==null);
        if(active)setTransferEvents(events);
      }catch{/* Preserve last successful transfer feed when offline. */}
      finally{refreshing=false;}
    }
    refreshTransfers();
    const timer=setInterval(()=>{if(document.visibilityState!=='hidden')refreshTransfers();},60_000);
    return ()=>{active=false;clearInterval(timer);};
  },[]);

  const [playerSearchOpen,setPlayerSearchOpen]=useState(false);
  const [searchProfile,setSearchProfile]=useState(null);
  const searchOpener=useRef(null);
  const [workspaceOpen,setWorkspaceOpen]=useState(false);
  const workspaceOpener=useRef(null);
  function openWorkspace(event){
    workspaceOpener.current=event.currentTarget;
    setWorkspaceOpen(true);
  }
  const [profileOpen,setProfileOpen]=useState(false);
  const [profileNotice,setProfileNotice]=useState('');
  useEffect(()=>{
    if(!profileNotice)return;
    const timer=setTimeout(()=>setProfileNotice(''),3500);
    return ()=>clearTimeout(timer);
  },[profileNotice]);
  const organiserProfile=useOrganiserProfile();
  const lastAttention=useRef(null);
  const [initialPlayerId,setInitialPlayerId]=useState(null);
  const [returnToPlanner,setReturnToPlanner]=useState(null);
  const foundryScroll=useRef(0);
  const [legionRefresh,setLegionRefresh]=useState(null);
  const [refreshingLab,setRefreshingLab]=useState(false);
  const labBusy=useRef(false);
  const refreshing=useRef(false),stopRefresh=useRef(false);
  const [attendanceTarget,setAttendanceTarget]=useState(null);
  const memberBrowsing=useRef(null);
  const tabScroll=useRef({});
  const scrollOnNextTab=useRef(null);
  function navigate(id,target=null){
    const next=id==='teams'?'tal':id;
    setAttendanceTarget(target);
    setReturnToPlanner(null);
    if(next===tab){window.scrollTo?.({top:0,behavior:'instant'});return;}
    tabScroll.current[tab]=window.scrollY||0;
    scrollOnNextTab.current=target?0:(tabScroll.current[next]||0);
    setTab(next);
  }
  // Members, Intelligence and Events can ask to open Compare with sources already chosen.
  useEffect(()=>{const open=()=>navigate('svs');window.addEventListener(INTENT_EVENT,open);return()=>window.removeEventListener(INTENT_EVENT,open);});
  useLayoutEffect(()=>{
    if(scrollOnNextTab.current===null)return;
    const top=scrollOnNextTab.current;
    scrollOnNextTab.current=null;
    window.scrollTo?.({top,behavior:'instant'});
  },[tab]);
  function openPlannerProfile(kind,id){foundryScroll.current=window.scrollY||0;setReturnToPlanner(kind);setInitialPlayerId(id);setTab('members');window.scrollTo?.({top:0,behavior:'instant'});}
  function backToPlanner(){setTab(returnToPlanner);setReturnToPlanner(null);requestAnimationFrame(()=>window.scrollTo?.({top:foundryScroll.current,behavior:'instant'}));}
  useEffect(()=>()=>{stopRefresh.current=true;},[]);
  const [tourOpen,setTourOpen]=useState(!preferences.tutorialSeen);
  const [exporting,setExporting]=useState(false);
  const filteredRoster=useRef(null);
  const receiveVisiblePlayers=useCallback(rows=>{filteredRoster.current=rows;},[]);
  const localInitial=useRef(null);if(!localInitial.current)localInitial.current=loadFromStorage(empty);
  const {data,saveTransfer,setData:setSharedData,sync,receiveAttendance,publish,join,retry,resolve,recoverDraft,syncAndWait,inspect,flush}=useSharedWorkspace(localInitial.current);
  const [pendingRosterSnapshots,updatePendingRosterSnapshots]=useState(()=>loadTemporaryRosters(sessionStorage));
  const pendingSnapshots=useRef(pendingRosterSnapshots);
  function setPendingRosterSnapshots(value){
    pendingSnapshots.current=value;
    updatePendingRosterSnapshots(value);
  }
  const pendingCandidate=useMemo(()=>pendingRosterSnapshots?preparePriorityRefresh(data,pendingRosterSnapshots):null,[data,pendingRosterSnapshots]);
  const pendingRoster=pendingCandidate?.succeeded?.length?pendingCandidate:null;
  const [pendingView,setPendingView]=useState('members');
  const [temporaryPlan,setTemporaryPlan]=useState(null);
  const [draftScope,setDraftScope]=useState(null);
  const [castleScope,setCastleScope]=useState(null);
  const canEditCastle=Boolean(castleScope&&sync.joined&&!sync.conflicts?.length);
  const castleSync=useCastleReadiness({board:castleBoard(sync.base||data),revision:sync.revision,canEdit:canEditCastle,draftScope:castleScope});
  const [storedDraft,setStoredDraft]=useState(null);
  const [draftNotice,setDraftNotice]=useState('');
  const draftRef=useRef(null);
  const recoveryBusy=useRef(false);
  const draftWriteQueue=useRef(Promise.resolve());
  const savedDraftRef=useRef(null);
  const [recoveringDraft,setRecoveringDraft]=useState(false);
  useEffect(()=>{
    let active=true;
    fetch('/api/session',{credentials:'same-origin',cache:'no-store'}).then(r=>r.json()).then(result=>{
      if(!active||!result.authenticated||!result.draftScope)return;
      setCastleScope(typeof result.draftScope==='string'?result.draftScope:result.draftScope.principal);
      if(typeof result.draftScope==='string')return;
      let saved;try{saved=readEventDraft(window.localStorage,result.draftScope);}catch{saved={status:'unavailable'};}
      if(saved.status==='available'){savedDraftRef.current=saved.draft;setStoredDraft(saved.draft);}
      else if(saved.status!=='empty'){setDraftNotice('Your saved event plan could not be opened on this device.');return;}
      setDraftScope(result.draftScope);
    }).catch(()=>{if(active)setDraftNotice('Device draft saving is unavailable.');});
    return()=>{active=false;};
  },[]);
  async function editTemporaryPlan(action){
    if(recoveryBusy.current){setDraftNotice('Please wait for shared recovery to finish before editing.');return {error:true};}
    if(!draftScope){setDraftNotice('Checking access to your saved event plans. Try again shortly.');return {error:true};}
    if(!navigator.locks){setDraftNotice('This browser cannot safely save temporary event plans. Use an updated browser before editing offline.');return {error:true};}
    if(storedDraft&&!draftRef.current){setDraftNotice('Recover or discard your existing event plan before starting another.');return {error:true};}
    const previous=draftRef.current;
    const source=pendingRoster?.workspace||data;
    const input={...source,foundry:previous?.plan?.foundry||source.foundry};
    const next=updateEventPlanner(input,action);
    if(next===input||!next.foundry)return {changed:false};
    const draft={id:previous?.id||crypto.randomUUID(),revision:previous?.revision??sync.revision,base:previous?.base||{foundry:structuredClone(sync.base?.foundry||data.foundry||{})},plan:{foundry:next.foundry}};
    draftRef.current=draft;
    setTemporaryPlan(draft.plan);
    setDraftNotice('Saving your event plan on this device…');
    draftWriteQueue.current=draftWriteQueue.current.catch(()=>{}).then(async()=>{
     let saved=false;try{const write=()=>writeEventDraft(window.localStorage,draftScope,draft,savedDraftRef.current);saved=navigator.locks?await navigator.locks.request('3573:event-draft:'+JSON.stringify(draftScope),write):false;}catch{}
     if(saved){savedDraftRef.current=draft;setStoredDraft(draft);}
     if(draftRef.current===draft)setDraftNotice(saved?'Your event plan is saved on this device.':'Your event plan could not be saved on this device. Another tab may have changed it. Keep this tab open.');
     return saved?{changed:true,deviceOnly:true}:{error:true};
    });
    return draftWriteQueue.current;
  }
  async function discardTemporaryPlan(){
    if(recoveryBusy.current)return;
    if(!window.confirm('Discard your unsaved temporary event plan?'))return;
    recoveryBusy.current=true;
    try{await draftWriteQueue.current;
    const storedDraft=savedDraftRef.current;
    if(storedDraft){let removed=false;try{const discard=()=>discardEventDraft(window.localStorage,draftScope,storedDraft);removed=navigator.locks?await navigator.locks.request('3573:event-draft:'+JSON.stringify(draftScope),discard):false;}catch{}if(!removed){setDraftNotice('Your saved plan could not be discarded.');return;}}
    draftRef.current=null;setStoredDraft(null);setTemporaryPlan(null);setDraftNotice('');savedDraftRef.current=null;
    }finally{recoveryBusy.current=false;}
  }
  async function saveRecoveredDraft(){
    if(recoveryBusy.current||!draftScope)return;
    const draft=draftRef.current||storedDraft;
    if(!draft||!window.confirm('Save this event plan to the shared workspace?'))return;
    recoveryBusy.current=true;setRecoveringDraft(true);
    try{
      await draftWriteQueue.current;
      if(!navigator.locks){setDraftNotice('Use an updated browser to safely recover this plan. Your draft is kept.');return;}
      const outcome=await recoverStoredEventDraft(window.localStorage,draftScope,draft,navigator.locks,reviewed=>recoverDraft((shared,revision)=>prepareDraftRecovery(reviewed,shared,revision)));
      if(!['saved','already-shared'].includes(outcome?.status)){
        setDraftNotice(outcome?.status==='local-conflict'?'Your device plan changed or could not be saved. Keep this tab open and review the saved plan before recovering.':outcome?.status==='cleanup-failed'?'Shared saving was confirmed, but the device draft could not be removed. Check it before trying again.':outcome?.status==='conflict'?'Another organiser changed this event plan. Your draft is kept. Shared saving needs review.':outcome?.status==='blocked'?'Some event changes cannot be safely shared yet. Your draft is kept.':'Shared saving could not be confirmed. Your draft is kept. Try again.');
        return;
      }
      draftRef.current=null;setStoredDraft(null);setTemporaryPlan(null);
      savedDraftRef.current=null;setDraftNotice('Your event plan is saved to the shared workspace.');
    }catch{setDraftNotice('Shared saving could not be confirmed. Your draft is kept.');}
    finally{recoveryBusy.current=false;setRecoveringDraft(false);}
  }
  const temporaryBlocked=()=>{setMessage('This action requires shared saving. Your saved records are unchanged.');return {error:'Shared saving is unavailable.'};};
  useEffect(()=>{if(!pendingRosterSnapshots||temporaryPlan)return;const timer=setTimeout(()=>{saveTemporaryRosters(sessionStorage,null);setPendingRosterSnapshots(null);},3600000);return ()=>clearTimeout(timer);},[pendingRosterSnapshots,temporaryPlan]);
  const pastAttempt=useRef(null);
  async function savePast(event){
    // Retrying an unconfirmed write must reuse its version, even after an optimistic local edit.
    const prior=pastAttempt.current;
    const content=({version,audit,...rest})=>rest;
    const repeated=prior && sameWorkspaceValue(content(prior.event),content(event));
    if(repeated)event=prior.event;
    else if(prior && inspect(s=>s.local.foundry?.pastEvents?.[prior.event.id]?.version===prior.event.version) && prior.event.id===event.id && prior.event.baseVersion===event.baseVersion)
      event={...event,baseVersion:prior.event.version};
    const attempt=pastAttempt.current=repeated?prior:{event,local:false};
    const ui=startSave('attendance');
    try{
    if(!sync.joined||sync.conflicts?.length)throw Error('Reconnect and resolve shared changes first. Your draft is kept.');
    const result=await setSharedData(prev=>applyPast(prev,event));
    if(result?.error)throw Error(result.error);
    if(!result?.changed && !attempt.local)await flush();
    attempt.local=true;
    ui.change('local');
    ui.change('syncing');
    await syncAndWait();
    const confirmed=inspect(s=>!s.conflicts?.length&&s.base?.foundry?.pastEvents?.[event.id]?.version===event.version);
    if(!confirmed)throw Error('Shared save unconfirmed. Check workspace sync and reopen the event before retrying.');
    pastAttempt.current=null;
    ui.change('synced');
    return 'Attendance saved and shared.';
    }catch(error){
      if(inspect(s=>s.conflicts.length)||!sync.joined){ui.close();throw error;}
      ui.change(attempt.local?'offline':'failed',ui.resubmit);
      throw error;
    }
  }
  async function saveAttendance(attendance){
    window.dispatchEvent(new CustomEvent('3573:planner-edit',{detail:{kind:tab,section:'attendance'}}));
    if(!sync.joined||sync.conflicts?.length)return {error:'Connect to the shared workspace before recording attendance.'};
    const ui=startSave('attendance');
    try{
      const result=await workspaceRequest('POST',{attendance});
      if(result.error){ui.change('failed');void retry();return {error:'Attendance could not be confirmed. Tap Retry to check the same save.'};}
      else {
        receiveAttendance(result);
        if(Number.isSafeInteger(result.revision)&&result.patch?.receipt&&result.patch.operationId===attendance.operationId)ui.change('synced');
        else ui.close();
      }
      return result;
    }
    catch(error){
      ui.change('failed');
      if(['TimeoutError','AbortError'].includes(error.name))return {error:'Save could not be confirmed. Tap Retry to check or complete the same save.'};
      return {error:publicFailure(error,'offline')};
    }
  }
  function setData(value,label){return setSharedData(prev=>{const next=withAutomaticRoles(typeof value==='function'?value(prev):value);latest.current=next;return next;},typeof label==='string'?()=>startSave(label):undefined);}
  async function rememberOcrAlias(id,reading,previousAlias=null){
    const alias=String(reading??'').trim().normalize('NFC');
    const remove=reading===null&&typeof previousAlias==='string';
    if(!remove&&(!alias||alias.length>128))return {error:'Enter a valid OCR spelling.'};
    if(!sync.ready||!sync.joined||sync.conflicts?.length)return {error:'Connect to the shared workspace before saving a spelling.'};
    const key=value=>String(value??'').normalize('NFKC').toLowerCase().replace(/[Ξξ=]/gu,'e').replace(/ı/gu,'i').replace(/¥/gu,'y').normalize('NFD').replace(/[\p{P}\p{S}\p{M}\s\u200B\u200E\u200F\u202A-\u202E\u2060\u2066-\u2069\uFEFF]/gu,'').replace(/0/g,'o').replace(/[1l]/g,'i');
    if(!remove&&!key(alias))return {error:'Enter a spelling containing letters or numbers.'};
    let rejected='';
    const result=await setSharedData(prev=>{
      const player=prev.players.find(p=>String(p.id)===String(id));
      if(!player){rejected='Player no longer exists.';return prev;}
      const aliases=Array.isArray(player.ocrAliases)?player.ocrAliases:[];
      if(previousAlias!==null&&!aliases.includes(previousAlias)){rejected='This spelling already changed. Reopen the player profile.';return prev;}
      if(!remove&&prev.players.some(p=>p!==player&&[p.username,p.name,p.nickname,p.fid,p.id,...playerSearchFields(p),...(Array.isArray(p.ocrAliases)?p.ocrAliases:[])].some(value=>key(value)===key(alias)))){
        rejected='This spelling conflicts with another player. Choose a different spelling.';return prev;
      }
      const next=aliases.filter(value=>value!==previousAlias);
      if(!remove)next.push(alias);
      return {...prev,players:prev.players.map(p=>p===player?{...p,ocrAliases:[...new Set(next)]}:p)};
    });
    if(rejected||result?.error)return {error:rejected||result.error};
    const deadline=Date.now()+35000;
    while(Date.now()<deadline){
      const state=await retry();
      if(state?.conflicts?.length||state?.issue)break;
      const player=state?.base?.players?.find(p=>String(p.id)===String(id));
      const aliases=player?.ocrAliases??[];
      if(player&&(remove||aliases.includes(alias))&&(previousAlias===null||!remove&&previousAlias===alias||!aliases.includes(previousAlias)))return {verified:true};
      await new Promise(resolve=>setTimeout(resolve,500));
    }
    return {error:'Spelling save not verified. Check workspace sync.'};
  }
  // Troop poll: confirmed changes are applied to the latest workspace (so concurrent edits are detected, not overwritten),
  // saved on this device first, and only reported as synced once the shared workspace returns them.
  async function applyTroopPoll(changes){
    let outcome={applied:[],stale:[],missing:[]};
    const result=await setData(prev=>{outcome=applyTroopChanges(prev,changes,new Date().toISOString());return outcome.data;});
    if(result?.error)return {error:result.error};
    return {applied:outcome.applied,stale:outcome.stale,missing:outcome.missing};
  }
  async function verifyTroopPoll(applied){
    if(!sync.joined)return {unavailable:true};
    const deadline=Date.now()+20000;
    while(Date.now()<deadline){
      const state=await retry();
      if(state&&state.joined===false)return {unavailable:true};
      if(state?.conflicts?.length||state?.issue)return {error:true};
      if(troopsVerified(state?.base,applied))return {verified:true};
      await new Promise(resolve=>setTimeout(resolve,500));
    }
    return {error:true};
  }
  // Imports go through one saver with explicit, bounded states (see importSave/importSaver.js). It works from the device
  // copy first, so a save never depends on shared storage being reachable.
  const sharedControls=useRef(null);sharedControls.current={setSharedData,syncAndWait,inspect,flush};
  const importSaver=useMemo(()=>createImportSaver(sharedWorkspaceAdapters({
    apply:value=>sharedControls.current.setSharedData(value),
    flush:()=>sharedControls.current.flush(),
    readLocal:()=>sharedControls.current.inspect(state=>state.local),
    shared:()=>sharedControls.current.inspect(state=>({available:state.joined&&state.mode==='active',base:state.base,revision:state.revision,conflicts:state.conflicts.length,issue:state.issue,issueKind:state.issueKind??null})),
    syncNow:ms=>sharedControls.current.syncAndWait({maxWaitMs:ms}),
    blocked:()=>sharedControls.current.inspect(state=>state.conflicts.length?'blocked-conflict':state.mode==='join'?'choose-copy':null),
  })),[]);
  async function saveScreenshotImport(action,{verifyOnly=false,purpose='import',prepare}={}){
    if(!verifyOnly)window.dispatchEvent(new CustomEvent('3573:planner-edit',{detail:{kind:action.kind,section:'registration'}}));
    if(!sync.ready||!sync.joined||sync.conflicts?.length)return {error:purpose==='registration'?'Connect to the shared workspace and resolve sync conflicts before saving registration.':'Connect to the shared workspace and resolve sync conflicts before importing.'};
    if(!verifyOnly){
    let blocked;
    const result=await setSharedData(prev=>{
      if(prepare){
        const checked=prepare(prev);
        if(checked.error){blocked=checked.error;return prev;}
        action=checked.action;
      }
      return updateEventPlanner(prev,action);
    });
    if(blocked)return {error:blocked};
    if(result?.error)return {error:purpose==='registration'?'We couldn’t save registration on this device. Try again.':result.error};
    if(!result?.changed)return {error:purpose==='registration'?'The roster or event changed. Review registration again.':'The roster or event changed. Review the import again.'};
    }
    // Verified against the shared snapshot the server acknowledged, on the event's own values. The profile's "last known"
    // power is deliberately not compared: any later event overwrites it, which used to leave this check failing forever.
    const deadline=Date.now()+35000;
    while(Date.now()<deadline){
      const view=inspect(state=>({conflicts:state.conflicts.length,issue:state.issue,revision:state.revision,applied:state.base?inspectImportOperation(state.base,action).state==='applied':false}))||{};
      if(view.conflicts)return {error:'Shared save has a conflict. Resolve workspace conflicts before checking this save again.',pending:true};
      if(view.applied)return {message:'Shared roster changes verified.',verified:true,revision:view.revision};
      if(view.issue)break;
      await syncAndWait({maxWaitMs:Math.max(500,Math.min(8000,deadline-Date.now()))});
    }
    return {error:'Shared confirmation is pending. Check workspace sync before checking this save again.',pending:true};
  }

  useEffect(()=>{if(sync.ready&&sync.joined&&!sync.conflicts?.length){const normalized=renameFormerAlliances(withAutomaticRoles(data));if(normalized!==data)setSharedData(normalized);}},[data,sync.ready,sync.joined,sync.conflicts?.length]);
  const membership=useMembershipRefresh(sync.ready&&sync.joined);
  const [membershipReview,setMembershipReview]=useState(0);
  const [importing,setImporting]=useState(false),[deleting,setDeleting]=useState(null),[message,setMessage]=useState('');
  // Successful confirmations: compact, dismiss themselves, never move the page and never follow you to another tab.
  // Errors and messages that need action stay in the message banner.
  const [confirmation,setConfirmation]=useState(''),confirmTimer=useRef(null);
  const confirmSaved=text=>{clearTimeout(confirmTimer.current);setConfirmation(text);confirmTimer.current=setTimeout(()=>setConfirmation(''),2600);};
  useEffect(()=>{clearTimeout(confirmTimer.current);setConfirmation('');},[tab]);
  useEffect(()=>()=>clearTimeout(confirmTimer.current),[]);
  // Verified roster snapshots go through the same pipeline as every other organiser
  // edit: merged into this device's workspace (preparePriorityRefresh never deletes
  // players, never marks anyone transferred and never overwrites manual notes), saved
  // to the device cache, and synced later if shared storage is unavailable now.
  async function mergeSnapshotsLocally(snapshots){
    if(!sync.ready)return null;
    const verified=preparePriorityRefresh(latest.current,snapshots);
    if(!verified.succeeded.length)return null;
    const outcome=await setSharedData(prev=>preparePriorityRefresh(prev,snapshots).workspace??prev);
    if(outcome?.error&&outcome.changed===false)return null;
    saveTemporaryRosters(sessionStorage,null);setPendingRosterSnapshots(null);
    return {merged:true,deviceSaved:!outcome?.error,found:verified.found};
  }
  const {rosterRefreshing,refreshResult,refreshNotice,refreshProgress,refreshLog,refreshTimes,localStatus,refreshAction,refreshPriorityRosters}=
    usePriorityPlayerRefresh({sync,retry,blocked:!!legionRefresh||!sync.ready,mergeLocal:mergeSnapshotsLocally,retainSnapshots(snapshots){
      const combined=new Map([...(pendingSnapshots.current||[]),...snapshots]);
      const retained=saveTemporaryRosters(sessionStorage,combined);
      setPendingRosterSnapshots(combined);
      setPendingView('members');
      return retained;
    }});
  const sheet=usePlayerSpreadsheet(workspaceOpen,sync,retry);
  const {dirty}=sync;
  const syncStatus=describeWorkspace(sync,{},false,sheet.fallback,dirty);
  const indicator=syncIndicator(sync,sheet.fallback);
  const syncLabel=indicator?indicator.label:({healthy:'Synced',updating:'Syncing…',pending:'Saved on this device',fallback:'Spreadsheet data'})[syncStatus.kind]||'Saved on this device';
  const syncColor=indicator?indicator.color:syncStatus.kind==='healthy'?'#9DDDC6':syncStatus.kind==='updating'?C.icy:C.gold;
  const syncAge=relativeTime(sync.updatedAt);
  const latest=useRef(data);latest.current=data;
  const pendingTalSync=useRef({active:false,sawDirty:false});
  useEffect(()=>{
   const p=pendingTalSync.current;
   if(!p.active)return;
   if(sync.dirty)p.sawDirty=true;
   if(sync.issue||sync.conflicts?.length){
    setMessage(systemMessage(sync.savedOnDevice?'pending':'unsaved').description);
   }else if(p.sawDirty&&!sync.dirty&&!sync.syncing&&sync.joined&&sync.mode==='active'){
    p.active=false;
    confirmSaved('TAL changes synced');
   }
  },[sync.dirty,sync.syncing,sync.issue,sync.conflicts?.length,sync.joined,sync.mode]);
  function saveTalPlan(talPlan){
    window.dispatchEvent(new CustomEvent('3573:planner-edit',{detail:{kind:'tal',section:'teams'}}));
   const recordedAt = new Date().toISOString();
   pendingTalSync.current={active:true,sawDirty:false};
   setData(prev=>{
    const previous=new Map((prev.talPlan?.teams||[]).flatMap(t=>(t.members||[]).map(m=>[t.id+':'+String(m.id),m])));
    const teams=(talPlan.teams||[]).map(t=>({...t,members:(t.members||[]).map(m=>{
     const old=previous.get(t.id+':'+String(m.id));if(!old)return m;
     return {...m,
      ...(old.registrationLocked&&m.registrationLocked!==false?{registered:old.registered}:{}),
      ...(old.roleLocked&&m.roleLocked!==false?{role:old.role}:{})
     };
    })}));
    const records = Object.fromEntries(Object.entries(talPlan.records || {}).map(([id,record]) => {
      const old = prev.talPlan?.records?.[id];
      const power = record.troopPower;
      if (power === '' || power == null) {
        if (!record.troopPowerRecordedAt) return [id, record];
        const cleared = {...record};
        delete cleared.troopPowerRecordedAt;
        return [id, cleared];
      }
      if (String(power) === String(old?.troopPower)) return [id, record];
      return [id, {...record,troopPowerRecordedAt:recordedAt}];
    }));
    return {...prev,talPlan:{...talPlan,records,teams,autoRoles:false}};
   },'TAL plan');
  }
  function resetTalLegion(teamId,kinds){
    const choices=Array.isArray(kinds)?kinds:[kinds];
    if(!teamId||!choices.some(k=>['teams','roles','registration'].includes(k)))return;
    pendingTalSync.current={active:true,sawDirty:false};
    setData(prev=>{
      const plan=prev.talPlan;
      if(!plan?.teams?.some(t=>t.id===teamId))return prev;
      const nextTeams=plan.teams.map(t=>t.id!==teamId?t:{...t,members:(t.members||[]).map(m=>({
        ...m,
        ...(choices.includes('roles')&&!m.roleLocked?{role:'pending'}:{}),
        ...(choices.includes('registration')&&!m.registrationLocked?{registered:false}:{})
      }))});
      const existing=prev.talTeamPreferences||{};
      const drafts={...(existing.drafts||{})};
      if(choices.includes('teams'))for(const key of Object.keys(drafts)){
        if(!key.startsWith(String(teamId)+':'))continue;
        const draft=drafts[key]||{};
        drafts[key]={...draft,groups:[],assignment:{},confirmed:false,absentIds:[],copyDraft:'',copySource:'',updatedAt:new Date().toISOString()};
      }
      return {...prev,talPlan:{...plan,teams:nextTeams,autoRoles:false},talTeamPreferences:{...existing,drafts}};
    });
    setMessage('Selected allocations cleared on this device · syncing…');
  }
  const requiredAction=sync.conflicts?.length?'conflict':['join','unpublished'].includes(sync.mode)?sync.mode:null;
  useEffect(()=>{if(requiredAction&&requiredAction!==lastAttention.current)setWorkspaceOpen(true);else if(!requiredAction&&lastAttention.current)setWorkspaceOpen(false);lastAttention.current=requiredAction;},[requiredAction]);
  const players=data.players||[];
  const searchReadOnly=Boolean(pendingRoster||temporaryPlan||sheet.fallback||!sync.joined||sync.conflicts?.length);
  const searchablePlayers=pendingRoster?.workspace?.players||(sheet.fallback?sheet.players:players);
  const rosterCastleRecords=useMemo(()=>castleRecords(castleSync.current),[castleSync.current]);
  const viewsKey=castleScope?'caroline3573-roster-views:'+castleScope:null;
  const searchedPlayer=searchProfile&&searchablePlayers.find(p=>p.id===searchProfile.id);
  async function addSearchedPlayer(playerId,destination,role){
    if(searchReadOnly||sync.issue)return {error:'Shared saving is unavailable. Reopen search after sync recovers.'};
    const prepare=workspace=>prepareQuickRegistration(workspace,playerId,destination,role);
    const result=prepare(latest.current);
    if(result.error)return result;
    return saveScreenshotImport(result.action,{purpose:'registration',prepare});
  }
  const activePlayers=useMemo(()=>players.filter(p=>p.membershipStatus!=='transferred_out'),[players]);
  const membershipMinute=Math.floor(Date.now()/60000);
  const membershipSchedule=useMemo(()=>membershipScheduleSummary(players),[players,membershipMinute]);
  useEffect(()=>{saveToStorage(data);},[data]);
  useEffect(()=>{const fail=()=>setMessage('Unable to save. Export a backup before closing this page.');window.addEventListener('app:storage-full',fail);return()=>window.removeEventListener('app:storage-full',fail);},[]);
  async function save(player){
    const next=withGameLanguage({...player,profileLastUpdated:new Date().toISOString()});
    const result=await setData(prev=>({...prev,players:prev.players.map(p=>p.id===next.id?next:p)}),'player');
    if(result?.error)setMessage(systemMessage('unsaved').description);
    else if(result?.changed)setMessage('Player changes saved on this device.');
  }
  function update(updated){const byId=new Map(updated.map(p=>[p.id,p]));setData(prev=>({...prev,players:prev.players.map(p=>byId.get(p.id)||p)}));}
  function importRoster(rows,{reconcileTag=null,assessment=null}={}){
    const result=mergeAllianceProfiles(latest.current.players||[],rows,'3573');
    setData(prev=>({...prev,players:reconcileTag?reconcileAllianceMembership(mergeAllianceProfiles(prev.players,rows,'3573').players,rows,reconcileTag,new Date().toISOString(),assessment):mergeAllianceProfiles(prev.players,rows,'3573').players,settings:{...prev.settings,lastApiRefresh:{at:new Date().toISOString(),scope:'Alliance roster',count:rows.length}}}));return {updated:result.updated.length,added:result.added.length};
  }
  async function syncNow(){setMessage('Syncing shared workspace…');const result=await retry();setMessage(result?.issue?result.issue:result?.conflicts?.length?'Edits need review.':result?.dirty||result?.syncing?'Changes are still syncing.':'Synced. All shared changes are up to date.');}
  async function refreshLab(){
    if(labBusy.current)return;labBusy.current=true;setRefreshingLab(true);
    try{
      const response=await mightpulseRequest('rankings',{state:3573,board:'labyrinth',limit:100});
      const result=normalizeRankings(response,'3573','labyrinth');
      const updates=rankingProfileUpdates(latest.current.players,result,'3573');
      setData(prev=>{const byId=new Map(rankingProfileUpdates(prev.players,result,'3573').map(p=>[p.id,p]));return {...prev,players:prev.players.map(p=>byId.get(p.id)||p),settings:{...prev.settings,lastApiRefresh:{at:new Date().toISOString(),scope:'Labyrinth',count:updates.length}}};});
      setMessage(`Labyrinth updated for ${updates.length} players. Only returned leaderboard entries were updated; other saved ranks were kept.`);
      return latest.current.players;
    }catch(e){setMessage(publicFailure(e,'provider'));return null;}
    finally{labBusy.current=false;setRefreshingLab(false);}
  }
  async function refreshLegion(team){
    if(refreshing.current)return;
    const ids=[...plannedMemberIds(team)];
    const members=ids.map(id=>latest.current.players.find(p=>p.id===id)).filter(Boolean);
    refreshing.current=true;stopRefresh.current=false;
    let done=0,failed=0,skipped=0,reason='';
    setLegionRefresh({done:0,total:members.length});
    try{
      for(const member of members){
        if(stopRefresh.current)break;
        if(!/^[1-9]\d{3,14}$/.test(String(member.fid||''))){skipped++;done++;setLegionRefresh({done,total:members.length});continue;}
        try{
          const response=await mightpulseRequest('player_details',{state:3573,fid:String(member.fid)});
          const current=latest.current.players.find(p=>p.id===member.id);
          if(current){
            setData(prev=>({...prev,players:prev.players.map(p=>p.id===member.id?applyPlayerDetails(p,response,'3573'):p),settings:{...prev.settings,lastApiRefresh:{at:new Date().toISOString(),scope:`${team.host} Legion ${team.number}`,count:done+1}}}));
          }
        }catch(error){failed++;if([401,403,429].includes(error.status)||[401,403,429].includes(error.providerStatus)){done++;setLegionRefresh({done,total:members.length});reason=publicFailure(error,'provider');break;}}
        done++;setLegionRefresh({done,total:members.length});
      }
      setMessage(`${done-failed-skipped} refreshed${failed?` · ${failed} failed`:''}${skipped?` · ${skipped} need a valid player ID`:''}${stopRefresh.current?' · Stopped':''}. ${reason||'Names and alliance checks updated.'}`);
    }finally{refreshing.current=false;setLegionRefresh(null);}
  }
  async function backup(scope='all',alliance=''){
    if(exporting)return;
    setExporting(true);
    try{
      if(scope==='tal'){
        const {exportTalWorkbook}=await import('./tal/export.js');
        exportTalWorkbook({...newPlan(),...data.talPlan},players);
      }else{
        const {exportWorkbook}=await import('../../src/services/exportXlsx.js');
        const exported=scope==='filtered'?filteredRoster.current||[]:scope==='alliance'?players.filter(p=>p.allianceTag===alliance):players;
        exportWorkbook({...data,players:exported},{includeEvents:false,includePlans:false});
      }
      confirmSaved('Excel file ready. Check your downloads.');
      setWorkspaceOpen(false);
    }catch{setMessage('Couldn’t download the roster. Try again.');}
    finally{setExporting(false);}
  }
  if(!sync.ready)return <p role="status" style={{padding:24,color:C.icy}}>Opening shared workspace…</p>;
  return <AttendanceExtension.Provider value={id=><PastProfile workspace={data} id={id}/>}> <main data-caroline-app="" className={'caroline-shell '+(['foundry','canyon'].includes(tab)?'caroline-event-main':['events','castle'].includes(tab)?'caroline-command-main':'caroline-main')}>
    <div data-workspace-content="" inert={workspaceOpen?'':undefined} aria-hidden={workspaceOpen?'true':undefined}>
    {!pendingRoster&&!temporaryPlan&&!sheet.fallback&&<BottomNav tab={tab} onChange={navigate}/>}
    <div className="caroline-content">
    <header style={{padding:'13px 16px 8px'}}>
      <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:10}}>
        <div style={{minWidth:0}}><h1 style={{margin:0,fontSize:19,letterSpacing:'-.025em',fontWeight:750}}>{picker(Boolean((dirty&&!sync.savedOnDevice&&(sync.joined||players.length))||sync.syncing||temporaryPlan))}</h1><p style={{margin:'3px 0 0',fontSize:12,color:C.icy}}>{tab==='members'?activePlayers.length+' active players':({tal:'TAL',changes:'Name Changes',battle:'Battle planner',canyon:'Canyon Clash',foundry:'Foundry',castle:'Castle Battle',events:'Events',intelligence:'Opponent intelligence'})[tab]||'SvS comparison'}</p></div>
        <div className="caroline-header-controls">
          <GlobalSearchButton onClick={event=>{searchOpener.current=event.currentTarget;setPlayerSearchOpen(true);}}/>
          <button type="button" aria-label={"Workspace sync status and details: "+syncLabel} title={indicator?.title} data-sync-state={indicator?.kind} onClick={openWorkspace} style={{background:'transparent',border:0,color:syncColor,minHeight:44,padding:'5px 2px',fontSize:12,display:'flex',alignItems:'center',gap:5}}>
            <span aria-hidden="true" style={{width:7,height:7,borderRadius:'50%',background:syncColor}}/>
            <span style={{display:'grid',textAlign:'left',gap:2}}><span>{syncLabel}</span>{syncAge&&<span className="caroline-header-sync-age" style={{fontSize:10,color:C.icy,whiteSpace:'nowrap'}}>{syncAge}</span>}</span>
          </button>
          {tab==='members'&&<button type="button" className="ws-members-refresh" aria-label="Refresh player data from Members"
            disabled={refreshAction.disabled} onClick={refreshPriorityRosters}>↻</button>}
          <ProfileSettingsButton profile={organiserProfile} onOpen={()=>setProfileOpen(true)}/>
          <button type="button" aria-label="More workspace actions" style={{...button,border:0,minWidth:44,padding:0,fontSize:22}} onClick={openWorkspace}>⋯</button>
        </div>
      </div>
      {error&&<p role="alert" style={{fontSize:12,color:C.gold,margin:'8px 0 0'}}>{error}</p>}
    </header>
    {confirmation&&<div role="status" style={{position:'fixed',left:'50%',bottom:'max(16px, env(safe-area-inset-bottom))',transform:'translateX(-50%)',zIndex:400,maxWidth:'calc(100vw - 32px)',padding:'8px 14px',borderRadius:12,background:'#263344',color:'#e4edf7',font:'500 13px system-ui, sans-serif',boxShadow:'0 6px 18px #0007',pointerEvents:'none'}}>{confirmation}</div>}
    {message&&<div role="status" style={{margin:'12px 20px 0',padding:10,color:C.icy,background:C.section,borderRadius:10,display:'flex',alignItems:'center',justifyContent:'space-between',gap:8}}>{message}<button style={button} onClick={()=>setMessage('')} aria-label="Dismiss message">✕</button></div>}
    {tab==='members'&&(rosterRefreshing||refreshNotice)&&!workspaceOpen&&<p className="ws-members-receipt" role="status">
      {rosterRefreshing?'Checking player data · '+Object.values(refreshProgress).filter(state=>state!=='Checking').length+' of '+Object.keys(refreshProgress).length+' alliances responded':refreshNotice}</p>}
    {profileNotice&&<p role="status" className="profile-save-notice">{profileNotice}</p>}
    {tab==='members'&&organiserProfile.status==='unlinked'&&<UnlinkedProfileCard onOpen={()=>setProfileOpen(true)}/>}
    {(storedDraft||temporaryPlan||draftNotice)&&<section className="ws-fallback" aria-label="Temporary event plan recovery">
      <h2>Temporary event plan</h2><p role="status">{draftNotice||'An unsaved event plan is available on this device.'}</p>
      {storedDraft&&!temporaryPlan&&<button type="button" onClick={()=>{draftRef.current=storedDraft;setTemporaryPlan(storedDraft.plan);setPendingView('foundry');}}>Recover event plan</button>}
      {(storedDraft||temporaryPlan)&&<><button type="button" disabled={recoveringDraft} onClick={saveRecoveredDraft}>{recoveringDraft?'Checking shared save…':'Save plan to shared workspace'}</button><button type="button" disabled={recoveringDraft} onClick={discardTemporaryPlan}>Discard event plan</button></>}
    </section>}
    {(pendingRoster||temporaryPlan)&&<section className="ws-fallback" aria-label="Temporary game data">
      <h2>Fresh game data · not synced</h2>
      <p>These alliance observations are temporary. Your saved player records are unchanged. Missing players still need verification. Refresh again when cloud saving returns.</p>
      <button type="button" onClick={()=>{if(temporaryPlan){setDraftNotice('Recover or discard your temporary event plan before closing this view.');return;}saveTemporaryRosters(sessionStorage,null);setPendingRosterSnapshots(null);}}>Close temporary view</button>
      <div role="group" aria-label="Temporary data views" style={{display:'flex',flexWrap:'wrap',gap:8}}>{[['members','Members'],['compare','Compare'],['foundry','Foundry'],['canyon','Canyon Clash']].map(([id,label])=><button key={id} type="button" aria-pressed={pendingView===id} onClick={()=>setPendingView(id)}>{label}<BetaBadge kind={id}/></button>)}</div>
      {pendingView==='members'&&<RosterTab players={pendingRoster?.workspace?.players||data.players||[]} events={data.events||[]} roles={withBuiltinRole(data.customRoles||[])} enable3573Tracking onSavePlayer={temporaryBlocked} onUpdatePlayers={temporaryBlocked} onDeletePlayer={temporaryBlocked} onSaveCustomRoles={temporaryBlocked} onRememberOcrAlias={temporaryBlocked} onSaveTeamworkPreferences={temporaryBlocked} onLoadAlliance={temporaryBlocked} onRefreshLegion={temporaryBlocked} showToast={setMessage} teamworkPreferences={data.talTeamPreferences||{players:{},pairs:[]}}/>}
      {pendingView==='compare'&&<SvsComparison players={pendingRoster?.workspace?.players||data.players||[]} lastLabSummary={null} onLabSummary={()=>{}}/>}
      {['foundry','canyon'].includes(pendingView)&&<><p>Temporary planning only. Changes are not saved to the shared workspace. Check the device-save message before closing this tab; game data may become outdated while you plan. Attendance and player edits are unavailable.</p><EventPlanner key={pendingView} kind={pendingView} players={(pendingRoster?.workspace?.players||data.players||[]).filter(p=>p.membershipStatus!=='transferred_out')} attendancePlayers={pendingRoster?.workspace?.players||data.players||[]} storage={(temporaryPlan||pendingRoster?.workspace||data).foundry} onUpdate={editTemporaryPlan} onScreenshotUpdate={temporaryBlocked} onAttendanceUpdate={temporaryBlocked} onRememberOcrAlias={temporaryBlocked} onSaveExtractionInstructions={temporaryBlocked} onSaveTeamworkPreferences={temporaryBlocked} onUpdatePlayerLanguage={temporaryBlocked} onOpenPlayerProfile={()=>setPendingView('members')} teamworkPreferences={data.talTeamPreferences||{}}/></>}
    </section>}
    {sheet.fallback&&<section className="ws-fallback" aria-label="Read-only player spreadsheet">
      <h2>{systemMessage('fallback').title}</h2>
      <p>{systemMessage('fallback').description}</p>
      <p>Use Google Sheets to record player edits. Event planning and attendance will be available when the main database reconnects.</p>
      {sheet.url&&<a href={sheet.url} target="_blank" rel="noopener noreferrer">Open player spreadsheet</a>}
      <FallbackRoster players={sheet.players}/>
    </section>}
    {legionRefresh&&<div role="status" style={{padding:'12px 20px',color:C.icy}}>Refreshing players: {legionRefresh.done} of {legionRefresh.total}<button style={{...button,marginLeft:8}} onClick={()=>{stopRefresh.current=true;}}>Stop after this player</button></div>}
    {!pendingRoster&&!temporaryPlan&&!sheet.fallback&&sync.mode!=='join'&&!sync.conflicts?.length&&<div>
    {tab==='members'&&!DEFAULT_ALLIANCES.every(tag=>players.some(p=>p.allianceTag===tag))&&<AllianceSetup players={players} onLoad={importRoster}/>}
    {returnToPlanner&&tab==='members'&&<div style={{position:'sticky',top:0,zIndex:10,padding:'10px 16px',background:'#142438',borderBottom:'1px solid #40546a'}}><button type="button" style={button} onClick={backToPlanner}>← Back to {EVENT_NAMES[returnToPlanner]||'Events'}</button></div>}
    {tab==='members'&&players.length>0&&<RosterTab enable3573Tracking adaptiveLayout viewsKey={viewsKey} castleRecords={rosterCastleRecords} membershipReviewRequest={membershipReview} browseState={memberBrowsing} onVisiblePlayers={receiveVisiblePlayers} transferEvents={transferEvents} teamworkPreferences={data.talTeamPreferences||{players:{},pairs:[]}} onSaveTeamworkPreferences={prefs=>{return setData(prev=>({...prev,talTeamPreferences:prefs}),'relationships');}} initialPlayerId={initialPlayerId} onInitialPlayerOpened={()=>setInitialPlayerId(null)} legionPlan={data.talPlan||newPlan()} onRefreshLegion={refreshLegion} legionRefresh={legionRefresh} players={players} events={data.events||[]} roles={withBuiltinRole(data.customRoles||[])} onSaveCustomRoles={customRoles=>setData(prev=>({...prev,customRoles}))} onSavePlayer={save} onRememberOcrAlias={rememberOcrAlias} onUpdatePlayers={update} onApplyTroopPoll={applyTroopPoll} onVerifyTroopPoll={verifyTroopPoll} troopPollSync={{joined:Boolean(sync.joined),conflicts:sync.conflicts?.length||0}} onDeletePlayer={setDeleting} onLoadAlliance={()=>setImporting(true)} showToast={setMessage}/>}
    {(tab==='events'||returnToPlanner==='events')&&<div hidden={tab!=='events'}><EventCommandCentre
      historyTarget={attendanceTarget} workspace={data} pastActor={organiserProfile.current?.name} onPastSave={savePast} prefsScope={castleScope} syncPending={Boolean(sync.dirty)} onLifecycle={action=>setData(prev=>updateEventPlanner(prev,action),'event')}
      players={players} eventCards={eventCards} onPlanner={navigate} onProfile={id=>openPlannerProfile('events',id)}/>
    </div>}
    {['foundry','castle','canyon','tal'].includes(tab)&&<button type="button" onClick={()=>navigate('events')} style={{...button,margin:'6px 16px 2px',minHeight:44,padding:'5px 10px',background:'transparent',border:0}}>‹ Back to Events</button>}
    {tab==='tal'&&sync.joined&&<LiveOrganisers key={tab} kind={tab} players={players}/>}
    {tab==='tal'&&<div className="tal-plan-organisers"><PlanOrganisers onFeedback={()=>tapFeedback(preferences.haptics)} players={players} attribution={displayedPlanAttribution(data.talPlan,sync.base?.talPlan,players,organiserProfile.current)} cached={Boolean(sync.issue)} pending={!sameWorkspaceValue(data.talPlan,sync.base?.talPlan)} onRestore={sync.joined&&!sync.dirty&&!sync.syncing?async request=>{const result=await recoverDraft(shared=>!sameWorkspaceValue(shared.talPlan,data.talPlan)?{status:'conflict'}:{status:'ready',data:{...shared,talPlan:{...shared.talPlan,restoreVersion:request}}});window.alert(result.status==='saved'?'Previous version restored.':'Restoration not confirmed. Review the latest shared plan before trying again.');}:null} onAssign={data.talPlan&&sync.joined?request=>{if(!organiserProfile.current?.name){setMessage(NO_ORGANISER_NAME);return;}window.dispatchEvent(new CustomEvent('3573:planner-edit',{detail:{kind:'tal',section:'organisers'}}));return setSharedData(prev=>({...prev,talPlan:{...prev.talPlan,organiserAssignment:request}}),()=>startSave('organisers'));}:null}/></div>}
    {tab==='intelligence'&&<Suspense fallback={<p role="status" style={{padding:16,color:C.icy}}>Opening intelligence…</p>}><IntelligenceWorkspace request={mightpulseRequest} actor={organiserProfile.current?.name||'Organiser'}/></Suspense>}
    {tab==='svs'&&<SvsComparison players={players} plan={data.talPlan||null} lastLabSummary={data.settings?.compareLabTop100||null} onLabSummary={summary=>setData(prev=>({...prev,settings:{...prev.settings,compareLabTop100:summary}}))}/>}
    {tab==='castle'&&<CastleJoinerFinder players={players} sync={castleSync} workspace={sync.base||data}
      initialAlliance={attendanceTarget?.alliance} canEdit={canEditCastle} haptic={()=>tapFeedback(preferences.haptics)}/>}
    {['foundry','canyon'].filter(kind=>tab===kind||returnToPlanner===kind).map(kind=><div key={kind} style={{display:tab===kind?'block':'none'}}>
      <EventPlanner onHistory={target=>navigate('events',target)} attendanceRevision={sync.revision} attendanceTarget={attendanceTarget} onAttendanceUpdate={saveAttendance} extractionInstructions={data.settings?.rosterExtractionInstructions} onSaveExtractionInstructions={value=>setSharedData(prev=>({...prev,settings:{...prev.settings,rosterExtractionInstructions:value}}))} kind={kind} players={activePlayers} attendancePlayers={players} storage={data.foundry}
        onUpdate={action=>{window.dispatchEvent(new CustomEvent('3573:planner-edit',{detail:{kind:tab,section:action.roleChanges?'registration':action.assignments?'assignments':action.teams||action.teamOp?'teams':'overview'}}));return setData(prev=>updateEventPlanner(prev,action),action.assignments||action.teams||action.teamOp?'teams':action.strategy?'strategy':kind==='foundry'?'Foundry plan':'Canyon plan');}} syncState={sync.conflicts?.length?'conflict':sync.issue&&sync.issueKind==='unsaved'&&!sync.savedOnDevice?'unsaved':sync.issue?'failed':sync.syncing?'syncing':sync.dirty?'pending':sync.joined?'synced':undefined} saveState={sync.saving?'saving':undefined} onRetrySync={()=>retry()} onScreenshotUpdate={saveScreenshotImport} importSaver={importSaver} onRememberOcrAlias={rememberOcrAlias} teamworkPreferences={data.talTeamPreferences||{}}
        onRoleFeedback={()=>tapFeedback(preferences.haptics,navigator,14)}
        onSaveTeamworkPreferences={prefs=>setData(prev=>({...prev,talTeamPreferences:prefs}),'relationships')}
        onUpdatePlayerLanguage={(ids,language)=>{
          const selected=new Set(ids.map(String)),at=new Date().toISOString();
          setData(prev=>({...prev,players:prev.players.map(p=>{
            if(!selected.has(String(p.id??p.fid)))return p;
            const next=addRecordedLanguage(p,language);
            return next===p?p:{...next,profileLastUpdated:at};
          })}));
        }}
        renderOrganisers={(alliance,legion)=>{
          const key=plannerKey(kind,alliance,legion);
          const plan=data.foundry?.eventPlans?.[key];
          if(!plan)return null;
          const confirmed=sync.base?.foundry?.eventPlans?.[key];
          return <PlannerPresence key={key+':'+plan.occurrenceId} kind={kind} players={players} sync={sync.joined} attribution={displayedPlanAttribution(plan,confirmed,players,organiserProfile.current)}><PlanOrganisers players={players} key={key+':'+plan.occurrenceId} onFeedback={()=>tapFeedback(preferences.haptics)} label={alliance+' · Legion '+legion} attribution={displayedPlanAttribution(plan,confirmed,players,organiserProfile.current)} cached={Boolean(sync.issue)} pending={!sameWorkspaceValue(plan,confirmed)} attendanceActivity={Object.entries(sync.base?.foundry?.attendanceOperations||{}).filter(([,receipt])=>receipt.occurrenceId===plan.occurrenceId&&receipt.organiser?.name).map(([id,receipt])=>({...receipt,id}))} onRestore={sync.joined&&!sync.dirty&&!sync.syncing?async request=>{const result=await recoverDraft(shared=>{const current=shared.foundry?.eventPlans?.[key];if(!sameWorkspaceValue(current,plan))return {status:'conflict'};return {status:'ready',data:{...shared,foundry:{...shared.foundry,eventPlans:{...shared.foundry.eventPlans,[key]:{...current,restoreVersion:request}}}}};});window.alert(result.status==='saved'?'Previous version restored.':'Restoration not confirmed. Review the latest shared plan before trying again.');}:null} onAssign={sync.joined?request=>{if(!organiserProfile.current?.name){setMessage(NO_ORGANISER_NAME);return;}window.dispatchEvent(new CustomEvent('3573:planner-edit',{detail:{kind:tab,section:'organisers'}}));return setSharedData(prev=>{const current=prev.foundry?.eventPlans?.[key];if(!current||current.occurrenceId!==plan.occurrenceId)return prev;return {...prev,foundry:{...prev.foundry,eventPlans:{...prev.foundry.eventPlans,[key]:{...current,organiserAssignment:request}}}};});}:null}/></PlannerPresence>;
        }}
        onOpenPlayerProfile={id=>openPlannerProfile(kind,id)}/>
    </div>)}
    {tab==='battle'&&<BattlePlanner onOpenMemberProfile={id=>{setInitialPlayerId(id);navigate('members');}} events={data.events||[]} players={activePlayers} plan={data.talPlan||newPlan()} sharedTeamPreferences={data.talTeamPreferences||{players:{},pairs:[]}} onSaveTeamPreferences={prefs=>{return setData(prev=>({...prev,talTeamPreferences:prefs}),'relationships');}} onMessage={setMessage} onUpdate={action=>{try{setData(prev=>({...prev,events:applyBattleAction(prev.events||[],action)}),'strategy');return {ok:true};}catch(e){setMessage(e.message);return {ok:false,error:e.message};}}}/>}
    {tab==='changes'&&<NameChanges players={players} plan={data.talPlan||newPlan()} onOpen={id=>{setInitialPlayerId(id);navigate('members');}}/>}
    {tab==='tal'&&<section aria-label="Tundra Arms League under development" style={{minHeight:'60vh',display:'flex',alignItems:'center',justifyContent:'center',padding:'32px 20px',textAlign:'center'}}><div style={{maxWidth:320}}><div style={{width:64,height:64,display:'grid',placeItems:'center',borderRadius:20,background:'#203449',margin:'0 auto 18px',color:C.icy}}><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg></div><h2 style={{fontSize:22,margin:'0 0 8px'}}>Tundra Arms League</h2><p style={{color:C.icy,fontSize:14,margin:'0 0 8px'}}>Under development</p><p style={{color:'#B8C8D5',fontSize:14,lineHeight:1.5,margin:0}}>TAL planning is temporarily unavailable while improvements are being made.</p></div></section>}
    </div>}
    </div>
    </div>
    {playerSearchOpen&&!workspaceOpen&&<Suspense fallback={<p role="status">Opening player search…</p>}><GlobalPlayerSearch players={searchablePlayers} plan={data.talPlan||newPlan()} storage={data.foundry}
      cached={Boolean(sync.issue||sheet.fallback)} canEdit={!searchReadOnly} canRegister={!searchReadOnly&&!sync.issue}
      onClose={()=>setPlayerSearchOpen(false)} onAdd={addSearchedPlayer}
      onProfile={(id,edit)=>{setPlayerSearchOpen(false);setSearchProfile({id,edit});}}/></Suspense>}
    {searchedPlayer&&!workspaceOpen&&<SoftDarkProfile key={searchedPlayer.id} player={searchedPlayer} players={players}
      events={data.events||[]} editIdentity={searchProfile.edit&&!searchReadOnly} onSave={searchReadOnly?undefined:save}
      canFetchEquipment={false} returnFocus={searchOpener.current} onClose={()=>setSearchProfile(null)}/>}
    {profileOpen&&<ProfileSettings profile={organiserProfile} players={data.players||[]} cached={!!sync.issue}
      onClose={()=>setProfileOpen(false)} onSaved={playerId=>{setProfileOpen(false);setProfileNotice(playerId?'Your player profile is linked.':'Profile settings saved.');}}/>}
    {workspaceOpen&&<WorkspaceOptions saveTransfer={saveTransfer} updateWorkspace={setSharedData} sync={sync} data={data} status={describeWorkspace(sync,{},false,false,dirty)} membership={membership} schedule={membershipSchedule}
      action={refreshAction} refreshNotice={refreshNotice} progress={refreshProgress} refreshResult={refreshResult} refreshLog={refreshLog} refreshTimes={refreshTimes} localStatus={localStatus}
      refreshing={rosterRefreshing} sheet={sheet} onSheetSync={sheet.syncNow} onRefresh={refreshPriorityRosters}
      onReview={()=>{setWorkspaceOpen(false);navigate('members');setMembershipReview(n=>n+1);}} onExport={backup} exporting={exporting} canExportFiltered={tab==='members'&&!sheet.fallback} canExportTal={tab==='tal'}
      onPublish={publish} onJoin={join} onRetry={syncNow} onResolve={resolve} returnFocus={workspaceOpener.current} onClose={()=>setWorkspaceOpen(false)} onLogout={()=>{saveTemporaryRosters(sessionStorage,null);onLogout();}}
      onAlliance={()=>{setWorkspaceOpen(false);setImporting(true);}} onHelp={()=>{setWorkspaceOpen(false);setTourOpen(true);}}/>}
    {tourOpen&&!workspaceOpen&&!profileOpen&&!playerSearchOpen&&!searchProfile&&!sheet.fallback&&!sync.issue&&<QuickTour haptics={preferences.haptics} onHapticsChange={haptics=>onPreferencesChange({haptics})} onClose={()=>{onPreferencesChange({tutorialSeen:true});setTourOpen(false);}}/>}
    {importing&&<AllianceImportPanel stateId="3573" players={players} onImport={(rows,assessment)=>importRoster(rows,{reconcileTag:assessment?.authoritative?rows[0]?.allianceTag:null,assessment})} onClose={()=>setImporting(false)}/>}
    {deleting&&<DeleteConfirmModal message="Remove this player from the roster? Their game account is unaffected." onCancel={()=>setDeleting(null)} onConfirm={()=>{setData(prev=>({...prev,players:prev.players.filter(p=>p.id!==deleting)}));setDeleting(null);}}/>}
  </main></AttendanceExtension.Provider>;
}

function FallbackRoster({players}){
  const [search,setSearch]=useState('');
  const [limit,setLimit]=useState(25);
  const matching=players.filter(player=>[player.username,player.allianceTag].some(value=>String(value??'').toLowerCase().includes(search.toLowerCase())));
  return <><label>Search players <input type="search" value={search} onChange={event=>{setSearch(event.target.value);setLimit(25);}}/></label>
    <ul>{matching.slice(0,limit).map(p=><li key={p.id}><strong>{p.username}</strong><span>{[p.allianceTag,p.allianceRank,p.furnaceLevel,p.cityPower].filter(Boolean).join(' · ')}</span></li>)}</ul>
    {limit<matching.length&&<button type="button" onClick={()=>setLimit(n=>n+25)}>Show more players</button>}</>;
}

function TemporaryAllianceSummary({players}){
 const groups=new Map();
 for(const p of players){if(p.membershipStatus==='transferred_out')continue;const tag=p.allianceTag||'No alliance';const g=groups.get(tag)||{count:0};g.count++;groups.set(tag,g);}
 return <table><thead><tr><th>Alliance</th><th>Players</th></tr></thead><tbody>{[...groups].sort(([a],[b])=>a.localeCompare(b)).map(([tag,g])=><tr key={tag}><td>{tag}</td><td>{g.count}</td></tr>)}</tbody></table>;
}

function LiveOrganisers({kind,players}){
 const [people,setPeople]=useState([]),[unavailable,setUnavailable]=useState(false);
 useEffect(()=>{
  let active=true,busy=false,lastEdit=0,section='overview',retryAt=0,failures=0;
  function edited(event){if(event.detail?.kind===kind){lastEdit=Date.now();section=event.detail.section||'overview';}}
  window.addEventListener('3573:planner-edit',edited);
  async function refresh(){
   if(!active||busy||document.visibilityState!=='visible'||Date.now()<retryAt)return;
   busy=true;
   try{
    const response=await fetch('/api/presence',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind,mode:Date.now()-lastEdit<90000?'editing':'viewing',section:Date.now()-lastEdit<90000?section:'overview'}),signal:AbortSignal.timeout(6000)});
    if(!response.ok)throw Error('Unavailable');
    failures=0;retryAt=0;
    const result=await response.json();
    if(active){setPeople(Array.isArray(result.people)?result.people:[]);setUnavailable(false);}
   }catch{failures++;retryAt=Date.now()+Math.min(3600000,60000*2**Math.min(failures,6));if(active){setPeople([]);setUnavailable(true);}}finally{busy=false;}
  }
  refresh();const timer=setInterval(refresh,45000);
  document.addEventListener('visibilitychange',refresh);
  return()=>{active=false;clearInterval(timer);document.removeEventListener('visibilitychange',refresh);window.removeEventListener('3573:planner-edit',edited);};
 },[kind]);
 return <section aria-label="Live organiser activity" style={{margin:'8px 16px',fontSize:12}}>
 <strong>Organisers active</strong>
 {unavailable?<p>Live activity unavailable. You can still edit your plan.</p>:!people.length?<p>No other organisers currently visible.</p>:people.map(person=><div key={person.actor} style={{display:'flex',alignItems:'center',gap:8}}>{players.find(p=>p.id===person.playerId)&&<PlayerAvatar player={players.find(p=>p.id===person.playerId)} size={28}/>}<span>{person.name} · {person.mode==='editing'?'Editing':'Viewing'} {person.section}</span></div>)}
 </section>;
}
