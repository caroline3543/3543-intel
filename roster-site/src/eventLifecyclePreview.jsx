import {useEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {applyAttendanceOperation} from '../../src/services/eventAttendance.js';
import {plannerKey,plannerSlot,updateEventPlanner} from '../../src/services/eventPlanner.js';
import {eventLifecycle,LIFECYCLE_LABELS} from '../../src/services/eventLifecycle.js';
import {EventPlanner} from './foundry/EventPlanner.jsx';
import {EventCommandCentre} from './events/EventCommandCentre.jsx';
import {mergeEventWorkspace} from './sharedWorkspace.js';

// Synthetic data only: nothing here reads or writes the live workspace.
const DAY = 86_400_000;
const names = ['Northvale','Juniper','Solace','Ember','Tides','Kite','Lumen','Cypress','Aster','Wren'];
const players = names.map((username,index) => ({id:'sample-'+index,username,fid:String(357301200+index),allianceTag:'ARC',allianceRank:'R3',furnaceLevel:'FC6',
  lastFoundryTroopPower:9000-index*300,lastCanyonClashTroopPower:1520000000-index*135000000}));
const eventCards = [
  {id:'canyon',label:'Canyon Clash',description:'Team planning and attendance',available:true,icon:'m3 20 6-15 4 7 4-5 5 13H3Z'},
  {id:'foundry',label:'Foundry',description:'Team planning and assignments',available:true,icon:'M3 21V11l6-4v5l6-4v5l6-4v12H3Zm4-4h2m3 0h2m3 0h2M4 9V3h3v4'},
  {id:'castle',label:'Castle Battle',description:'Joiner finder',available:true,icon:'M4 21V9H2V4h3v3h3V4h3v5H9v3h6V9h-2V4h3v3h3V4h3v5h-2v12H4Zm6 0v-4h4v4'},
];
const params = new URLSearchParams(location.search);
const storageKey = '3573-event-lifecycle-preview-v1';
const snapshotKey = storageKey + ':device-snapshot';
const iso = ms => new Date(ms).toISOString();

function plan(kind,alliance,legion,occ,startOffset,roles,teams,results,now) {
  const key = plannerKey(kind,alliance,legion), occurrenceId = key + ':' + occ;
  const start = now + startOffset, date = iso(start).slice(0,10), time = iso(start).slice(11,16);
  const startAt = iso(Date.parse(date + 'T' + time + ':00Z'));
  const registrations = Object.fromEntries(roles.map(([id,role]) => ['sample-' + id,role]));
  return {key,occurrenceId,startAt,plan:{occurrenceId,date,time,teamCount:4,registrations,
    registeredUnder:Object.fromEntries(Object.keys(registrations).map(id => [id,alliance])),
    teams:Object.fromEntries(teams.map(([id,team]) => ['sample-' + id,team])),assignments:{}},
    records:Object.fromEntries(roles.map(([id,role]) => ['sample-' + id,{kind,alliance,legion,role,startAt,
      result:results[id] || '',...(results[id] ? {markedAt:iso(Date.parse(startAt) + 2 * 3_600_000)} : {}),...(role === 'sub' ? {calledUp:false} : {})}]))};
}
function seed() {
  const now = Date.now();
  const rows = [
    plan('foundry','ARC',1,'wk1',-3 * DAY,[[0,'join'],[1,'join'],[2,'join'],[3,'join'],[4,'sub']],[[0,'Blue'],[1,'Blue'],[2,'Yellow'],[3,'Yellow']],{0:'attended',1:'attended',2:'no-show',3:'attended'},now),
    plan('foundry','ARC',2,'wk1',2 * DAY,[[5,'join'],[6,'join'],[7,'join'],[8,'sub']],[[5,'Blue'],[6,'Blue'],[7,'Yellow']],{},now),
    plan('canyon','ARC',1,'wk1',-9 * DAY,[[0,'join'],[1,'join'],[2,'join']],[],{0:'attended',1:'no-show',2:'no-show'},now),
  ];
  const eventPlans = {}, eventArchives = {};
  const withAttendance = players.map(player => ({...player,plannerAttendance:Object.fromEntries(rows.flatMap(row => row.records[player.id] ? [[row.occurrenceId,row.records[player.id]]] : []))}));
  // The Canyon Clash legion 1 event is already archived history; the other two are current.
  for (const row of rows) {
    const [kind,alliance,legion] = JSON.parse(row.key);
    if (kind === 'canyon') eventArchives[row.occurrenceId] = {kind,alliance,legion,archivedAt:iso(now - 8 * DAY),reason:'archived',plan:row.plan};
    else eventPlans[row.key] = row.plan;
  }
  eventPlans[plannerKey('canyon','ARC',1)] = {...plannerSlot(null,'canyon','ARC',1),occurrenceId:plannerKey('canyon','ARC',1) + ':now'};
  return {players:withAttendance,events:[],customRoles:[],settings:{stateId:'3573'},foundry:{eventPlans,eventArchives}};
}
function load() {
  if (params.get('fresh') === '1') {
    sessionStorage.removeItem(storageKey);
    sessionStorage.removeItem(snapshotKey);
    // Only the first load re-seeds, so a reload keeps the state under test.
    history.replaceState(null,'',location.pathname);
  }
  try { return JSON.parse(sessionStorage.getItem(storageKey)) || seed(); } catch { return seed(); }
}

function SyncLab({workspace,apply,report}) {
  const [snapshot,setSnapshot] = useState(() => { try { return JSON.parse(sessionStorage.getItem(snapshotKey)); } catch { return null; } });
  const slot = plannerKey('foundry','ARC',1);
  const take = () => { sessionStorage.setItem(snapshotKey,JSON.stringify(workspace)); setSnapshot(structuredClone(workspace)); report('Stale device snapshot saved. Now reset, archive or start an event, then sync the stale device.'); };
  const describe = (label,result) => {
    const current = result.data.foundry.eventPlans[slot];
    report(label + ': Foundry ARC Legion 1 is ' + LIFECYCLE_LABELS[eventLifecycle(current)] + ' · ' + Object.keys(current.registrations).length + ' registered · ' +
      result.conflicts.length + ' conflicts' + (result.superseded?.some(item => item.edited) ? ' · stale edits were not applied' : '') + '.');
    apply(() => result.data);
  };
  function staleEdit() {
    if (!snapshot) return report('Take a stale device snapshot first.');
    const mine = structuredClone(snapshot), edited = mine.foundry.eventPlans[slot];
    edited.registrations['sample-9'] = 'join';
    edited.registeredUnder['sample-9'] = 'ARC';
    edited.teamNames = {Blue:'Stale edit'};
    describe('Stale device came back online with an edit to the old event',mergeEventWorkspace(snapshot,mine,workspace));
  }
  function restoreOlder() {
    if (!snapshot) return report('Take a stale device snapshot first.');
    describe('Older device copy restored',mergeEventWorkspace(null,snapshot,workspace));
  }
  return <details className="lifecycle-lab"><summary>Cross-device sync lab</summary>
    <p>Reproduces the stale-snapshot scenario with this tab as the shared workspace.</p>
    <div><button type="button" onClick={take}>1 · Take stale device snapshot</button>
      <button type="button" onClick={staleEdit}>2 · Sync stale device edit</button>
      <button type="button" onClick={restoreOlder}>3 · Restore older copy</button></div>
  </details>;
}

function Preview() {
  const [workspace,setWorkspace] = useState(load);
  const current = useRef(workspace);
  const [target,setTarget] = useState(null);
  const [message,setMessage] = useState('');
  const [view,setView] = useState({id:'events'});
  useEffect(() => { current.current = workspace; try { sessionStorage.setItem(storageKey,JSON.stringify(workspace)); } catch {} },[workspace]);
  const commit = next => { current.current = next; setWorkspace(next); };
  const apply = change => { const next = change(current.current); if (next === current.current) return {changed:false}; commit(next); return {changed:true}; };
  const open = (id,next) => { if (!['foundry','canyon'].includes(id)) { setMessage('Only the Foundry and Canyon Clash planners are part of this preview.'); return; } setMessage(''); setTarget(next); setView({id,key:Math.random()}); window.scrollTo(0,0); };
  return <main>
    <p className="lifecycle-banner">Interactive design concept · Synthetic data · No live data modified · <a href="?fresh=1">Reset sample data</a></p>
    {message && <p role="status" className="lifecycle-banner">{message}</p>}
    {view.id === 'events'
      ? <EventCommandCentre workspace={workspace} players={workspace.players} eventCards={eventCards} onPlanner={open} onProfile={() => {}}
          onLifecycle={action => apply(prev => updateEventPlanner(prev,action))}
          onPastSave={() => setMessage('Recording past events is not saved in this preview.')} pastActor="Preview"/>
      : <>
        <button type="button" className="lifecycle-back" onClick={() => {setView({id:'events'});setTarget(null);}}>‹ Back to Events</button>
        <EventPlanner sharedStore="sandbox" key={view.key} kind={view.id} players={workspace.players} attendancePlayers={workspace.players} storage={workspace.foundry}
          attendanceTarget={target} onUpdate={action => apply(prev => updateEventPlanner(prev,action))}
          onAttendanceUpdate={action => { const result = applyAttendanceOperation(current.current,action,'preview-session'); if (result.workspace) commit(result.workspace); return result; }}
          onRoleFeedback={() => {}} teamworkPreferences={{}} onSaveTeamworkPreferences={() => {}} onOpenPlayerProfile={() => {}}/>
      </>}
    <SyncLab workspace={workspace} apply={change => apply(change)} report={setMessage}/>
  </main>;
}
createRoot(document.getElementById('root')).render(<Preview/>);
