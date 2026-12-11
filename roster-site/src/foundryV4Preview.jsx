import {useEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {updateEventPlanner} from '../../src/services/eventPlanner.js';
import {applyAttendanceOperation} from '../../src/services/eventAttendance.js';
import {EventPlanner} from './foundry/EventPlanner.jsx';
import {PresenceRow} from './foundry/PlannerContextBar.jsx';
import {v4Workspace} from './foundryV4Fixture.js';

// Public, password-free design and QA preview. Synthetic data only. Nothing here reads or writes the live workspace:
// the planner runs against `sharedStore="sandbox"`, so every edit stays in this browser tab's sessionStorage.
const params = new URLSearchParams(location.search);
const SYNC = {
  synced:{joined:true,online:true,dirty:false,syncing:false,conflicts:[]},
  syncing:{joined:true,online:true,dirty:true,syncing:true,conflicts:[]},
  'saved-locally':{joined:true,online:false,dirty:true,syncing:false,conflicts:[]},
  'review-required':{joined:true,online:true,dirty:true,syncing:false,conflicts:[{}]},
  'sync-failed':{joined:true,online:true,dirty:true,syncing:false,conflicts:[],issue:'x'},
};
const stateOf = c => c.conflicts?.length ? 'conflict' : c.issue ? 'failed' : c.syncing ? 'syncing' : c.dirty ? 'pending' : c.joined ? 'synced' : undefined;
const storageKey = 'foundry-v4-preview-v1';
try { localStorage.setItem('caroline3573_foundry_alliance', 'HOT'); } catch {}
const fresh = () => v4Workspace({empty:params.get('scenario') === 'empty'});
function load() {
  if (params.get('fresh') === '1' || params.get('scenario')) { try { sessionStorage.removeItem(storageKey); } catch {} if (params.get('fresh') === '1') history.replaceState(null, '', location.pathname); }
  try { return JSON.parse(sessionStorage.getItem(storageKey)) || fresh(); } catch { return fresh(); }
}

function Preview() {
  const [workspace, setWorkspace] = useState(load);
  const current = useRef(workspace);
  const [syncMode, setSyncMode] = useState(params.get('sync') || 'synced');
  useEffect(() => { current.current = workspace; try { sessionStorage.setItem(storageKey, JSON.stringify(workspace)); } catch {} }, [workspace]);
  const commit = next => { current.current = next; setWorkspace(next); };
  const apply = change => { const next = change(current.current); if (next === current.current) return {changed:false}; commit(next); return {changed:true}; };
  return <main className="v4-root">
    <p className="v4-banner">Foundry V4 preview · Synthetic data only · Nothing is saved to the live workspace ·
      <label>Sync <select aria-label="Preview sync state" value={syncMode} onChange={event => setSyncMode(event.target.value)}>{Object.keys(SYNC).map(id => <option key={id}>{id}</option>)}</select></label>
      <a href="?fresh=1">Reset sample data</a></p>
    <header className="v4-appbar"><span><strong>3573 · Caroline</strong><small>Foundry</small></span></header>
    <EventPlanner sharedStore="sandbox" kind="foundry" players={workspace.players} attendancePlayers={workspace.players} storage={workspace.foundry}
      syncState={stateOf(SYNC[syncMode])} onRetrySync={() => { setSyncMode('syncing'); setTimeout(() => setSyncMode('synced'), 400); }}
      onUpdate={action => apply(prev => updateEventPlanner(prev, action))}
      onAttendanceUpdate={action => { const result = applyAttendanceOperation(current.current, action, 'preview', Date.now(), {name:'Preview organiser'}); if (result.workspace) commit(result.workspace); return result; }}
      renderOrganisers={() => <PresenceRow assigned={[{name:'Preview organiser'}]} active={[{name:'Preview organiser'}]} live="live"/>}
      onRoleFeedback={() => {}} teamworkPreferences={{}} onSaveTeamworkPreferences={() => {}} onOpenPlayerProfile={() => {}}/>
    <nav className="v4-tabbar" aria-label="Application"><span>Members</span><span className="on">Events</span><span>Compare</span><span>Changes</span><span>Intelligence</span></nav>
  </main>;
}
createRoot(document.getElementById('root')).render(<Preview/>);
