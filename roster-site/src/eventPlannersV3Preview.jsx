import {ProfileTeamwork} from '../../src/components/players/ProfileTeamwork.jsx'
import {useEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {applyAttendanceOperation} from '../../src/services/eventAttendance.js';
import {updateEventPlanner} from '../../src/services/eventPlanner.js';
import {EventPlanner} from './foundry/EventPlanner.jsx';
import {EventCommandCentre} from './events/EventCommandCentre.jsx';
import {syncIndicator} from './components/workspaceState.js';
import {PresenceRow} from './foundry/PlannerContextBar.jsx';
import {v3Workspace,v31Workspace} from './v3Fixture.js';

// Synthetic data only: nothing here reads or writes the live workspace. Every organiser has their own
// personal preferences scope; the shared workspace below is the only shared state.
const eventCards = [
  {id:'canyon',label:'Canyon Clash',description:'Team planning and attendance',available:true,icon:'m3 20 6-15 4 7 4-5 5 13H3Z'},
  {id:'foundry',label:'Foundry',description:'Team planning and assignments',available:true,icon:'M3 21V11l6-4v5l6-4v5l6-4v12H3Zm4-4h2m3 0h2m3 0h2M4 9V3h3v4'},
  {id:'castle',label:'Castle Battle',description:'Joiner finder',available:true,icon:'M4 21V9H2V4h3v3h3V4h3v5H9v3h6V9h-2V4h3v3h3V4h3v5h-2v12H4Zm6 0v-4h4v4'},
];
const ORGANISERS = [['leadera','Leader A · State coordinator'],['leaderb','Leader B · HOT primary'],['leaderc','Leader C · HOT supporting'],['leaderd','Leader D · BAD (RKG) organiser']];
const SYNC = {
  synced:{joined:true,realtime:'live',online:true,dirty:false,syncing:false,conflicts:[]},
  syncing:{joined:true,realtime:'live',online:true,dirty:true,syncing:true,conflicts:[]},
  'saved-locally':{joined:true,realtime:'live',online:false,dirty:true,syncing:false,conflicts:[]},
  'review-required':{joined:true,realtime:'live',online:true,dirty:true,syncing:false,conflicts:[{}]},
  'sync-failed':{joined:true,realtime:'live',online:true,dirty:true,syncing:false,conflicts:[],issue:'x',issueKind:'storage'},
};
const params = new URLSearchParams(location.search);
// ?at=<ISO UTC> views the dashboard as at that moment, so each clearance state can be inspected.
if (params.get('at') && Number.isFinite(Date.parse(params.get('at')))) {
  const fixed = Date.parse(params.get('at')), real = Date.now.bind(Date), start = real();
  Date.now = () => fixed + (real() - start);
}
const scenario = params.get('scenario');
const initial = () => scenario === 'v31' ? v31Workspace({upcoming:params.get('upcoming') === '1'}) : v3Workspace();
const storageKey = '3573-planners-v3-preview-v1';
function load() {
  if (params.get('fresh') === '1') { sessionStorage.removeItem(storageKey); history.replaceState(null,'',location.pathname + (params.get('as') ? '?as=' + params.get('as') : '')); }
  if (scenario) return initial();
  try { return JSON.parse(sessionStorage.getItem(storageKey)) || v3Workspace(); } catch { return v3Workspace(); }
}

function Preview() {
  const [profile,setProfile]=useState(null)
  const [workspace,setWorkspace] = useState(load);
  const current = useRef(workspace);
  const [organiser,setOrganiser] = useState(params.get('as') || 'leadera');
  const [syncMode,setSyncMode] = useState(params.get('sync') || 'synced');
  const [target,setTarget] = useState(null);
  const [view,setView] = useState({id:'events'});
  const [syncPanel,setSyncPanel] = useState(false);
  useEffect(() => { current.current = workspace; try { sessionStorage.setItem(storageKey,JSON.stringify(workspace)); } catch {} },[workspace]);
  const commit = next => { current.current = next; setWorkspace(next); };
  const apply = change => { const next = change(current.current); if (next === current.current) return {changed:false}; commit(next); return {changed:true}; };
  const open = (id,next) => { if (!['foundry','canyon'].includes(id)) return; setTarget(next); setView({id,key:Math.random()}); window.scrollTo(0,0); };
  const indicator = syncIndicator(SYNC[syncMode]);
  const person=workspace.players.find(p=>p.id===profile)
  return <main>
    {person&&<dialog className="rel-dialog" ref={e=>{if(e&&!e.open)e.showModal()}} onCancel={()=>setProfile(null)}><button onClick={()=>setProfile(null)}>Done</button><h2>{person.username}</h2><ProfileTeamwork softDark player={person} players={workspace.players} preferences={workspace.talTeamPreferences||{}} onSavePreferences={prefs=>apply(prev=>({...prev,talTeamPreferences:prefs}))}/></dialog>}
    <p className="v3-banner">Foundry preview · Sample players · Simulated sync ·
      <label>Organiser <select aria-label="Preview organiser" value={organiser} onChange={event => setOrganiser(event.target.value)}>{ORGANISERS.map(([id,label]) => <option key={id} value={id}>{label}</option>)}</select></label>
      <label>Sync <select aria-label="Preview sync state" value={syncMode} onChange={event => setSyncMode(event.target.value)}>{Object.keys(SYNC).map(id => <option key={id}>{id}</option>)}</select></label>
      <a href="?fresh=1">Reset sample data</a></p>
    <header className="v3-appbar"><span><strong>3573 · Caroline</strong><small>State coordination</small></span>
      <button type="button" className="v3-sync" data-sync-state={indicator.kind} title={indicator.title} aria-label={'Workspace sync status: ' + indicator.label} aria-expanded={syncPanel} onClick={() => setSyncPanel(open => !open)}><i style={{background:indicator.color}}/><span style={{color:indicator.color}}>{indicator.label}</span></button></header>
    {syncPanel && <section className="v3-syncpanel" aria-label="Sync states"><div className="v3-syncpanel-head"><strong>Sync states</strong><button type="button" aria-label="Close" onClick={() => setSyncPanel(false)}>×</button></div>
      {Object.keys(SYNC).map(id => <label key={id}><input type="radio" name="sync" checked={syncMode === id} onChange={() => setSyncMode(id)}/> {syncIndicator(SYNC[id]).label}</label>)}
      <small>Saved locally does not mean shared with other organisers.</small></section>}
    {view.id === 'events'
      ? <EventCommandCentre workspace={workspace} players={workspace.players} eventCards={eventCards} onPlanner={open} onProfile={() => {}}
          prefsScope={organiser} syncPending={indicator.state === 'saved-locally'}
          onLifecycle={action => apply(prev => updateEventPlanner(prev,action))}/>
      : <>
        <button type="button" className="v3-back" onClick={() => {setView({id:'events'});setTarget(null);}}>‹ Events</button>
        <EventPlanner sharedStore="sandbox" key={view.key} kind={view.id} players={workspace.players} attendancePlayers={workspace.players} storage={workspace.foundry}
          attendanceTarget={target} syncState={(c=>c.conflicts?.length?'conflict':c.issue?'failed':c.syncing?'syncing':c.dirty?'pending':c.joined?'synced':undefined)(SYNC[syncMode])} onRetrySync={()=>{setSyncMode('syncing');setTimeout(()=>setSyncMode('synced'),400)}} onUpdate={action => apply(prev => updateEventPlanner(prev,action))}
          onAttendanceUpdate={action => { const result = applyAttendanceOperation(current.current,action,organiser,Date.now(),{name:ORGANISERS.find(([id]) => id === organiser)?.[1]}); if (result.workspace) commit(result.workspace); return result; }}
          renderOrganisers={() => <PresenceRow assigned={[{name:'Leader B'},{name:'Leader C'}]} active={[{name:'Leader B'},{name:'Leader C'}]} live="live"/>} onRoleFeedback={() => {}} teamworkPreferences={workspace.talTeamPreferences||{}} onSaveTeamworkPreferences={prefs=>apply(prev=>({...prev,talTeamPreferences:prefs}))} onOpenPlayerProfile={id=>setProfile(id)}/>
      </>}
    <nav className="v3-tabbar" aria-label="Application"><span>Members</span><span className="on">Events</span><span>Compare</span><span>Changes</span><span>Intelligence</span></nav>
  </main>;
}
createRoot(document.getElementById('root')).render(<Preview/>);
