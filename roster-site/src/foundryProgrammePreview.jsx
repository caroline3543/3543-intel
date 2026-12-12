// Foundry programme isolated preview. Synthetic, non-sensitive fixture players only; no network, no credentials,
// no shared workspace. Every change runs through the same updateEventPlanner/applyTeamOp code as the live site and
// is kept in this browser tab (sessionStorage). Scenarios: ?scenario=fresh (first-time organiser, default) ·
// planned (strategy, teams and shared instructions in place) · conflict (contradictory must-stay-together rule) ·
// incomplete (23 combatants).
import {useState} from 'react';
import {createRoot} from 'react-dom/client';
import {EventPlanner} from './foundry/EventPlanner.jsx';
import {plannerKey, plannerSlot, updateEventPlanner} from '../../src/services/eventPlanner.js';
import {applyAttendanceOperation} from '../../src/services/eventAttendance.js';
import {setGroup, setRelationship, separate} from '../../src/services/foundry/relationships.js';
import {applyPreset, emptyBattle, resolve} from '../../src/services/foundry/strategy.js';
import {balanceEventSquads} from './foundry/balanceEventSquads.js';
import {planSnapshot} from '../../src/services/foundry/instructions.js';
import {planFingerprintFull} from '../../src/services/foundry/plan.js';
import {eventPowerKey} from '../../src/services/eventPower.js';

const NAMES = ['Aurelia', 'Brackwater', 'Cinder', 'Dovetail', 'Ember Fox', 'Fjord', 'Gale', 'Harbour', 'Isla', 'Juniper', 'Kestrel', 'Lumen', 'Marlow', 'Nimbus', 'Onyx', 'Pippin',
  'Quill', 'Rowan', 'Saffron', 'Tamsin', 'Umber', 'Vesper', 'Willow', 'Xanthe', 'Yarrow', 'Zephyr', 'Alder', 'Briar', 'Calla', 'Dune', 'Elowen', 'Flint', 'Garnet', 'Hollis',
  'Ivo', 'Jett', 'Kai', 'Linden', 'Moss', 'Nell', 'Orrin', 'Pax', 'Reed', 'Sable'];
const LANGS = [['English'], ['English'], ['Korean'], ['English', 'Spanish'], ['Turkish', 'English'], ['English'], ['Arabic'], ['English', 'Korean'], ['Russian', 'English'], ['English']];
const params = new URLSearchParams(location.search);
const scenario = params.get('scenario') || 'fresh';
const key = 'foundry-programme-preview-v1:' + scenario;

function fixture() {
  const players = NAMES.map((username, i) => ({id: 'fx-' + i, username, fid: String(357390100 + i), allianceTag: i < 40 ? 'ARC' : 'LUN',
    allianceRank: ['R5', 'R4', 'R4', 'R3', 'R3', 'R3', 'R2', 'R2', 'R1'][i % 9], furnaceLevel: 'FC' + (3 + i % 5), languages: LANGS[i % LANGS.length]}));
  const combatants = scenario === 'incomplete' ? 23 : 30;
  const registrations = {}, registeredUnder = {};
  players.slice(0, 36).forEach((p, i) => { if (i < combatants || i >= 30) { registrations[p.id] = i < combatants ? 'join' : 'sub'; registeredUnder[p.id] = 'ARC'; } });
  const slot = {...plannerSlot(null, 'foundry', 'ARC', 1), registrations, registeredUnder, teamCount: 4, teams: {}, assignments: {}};
  // (every relationship below goes through the deployed store, which refuses contradictions)
  // Foundry troop power is the exact integer the organiser enters (13,467 stays 13,467). Two are unknown.
  const powers = {};
  players.slice(0, 36).forEach((p, i) => { if (i !== 7 && i !== 22) powers[p.id] = 9000 + ((i * 7919) % 6500) ; });
  powers['fx-0'] = 13467;
  const at = '2026-12-12T00:00:00.000Z';
  const powerFor = plan => ({[eventPowerKey({eventPlans: {[plannerKey('foundry', 'ARC', 1)]: plan}}, 'foundry', 'ARC', 1, plan)]: Object.fromEntries(Object.entries(powers).map(([id, value]) => [id, {value, at}]))});
  const eventPower = powerFor(slot);
  let prefs = setGroup({players: {}, pairs: [['fx-10', 'fx-11']]}, ['fx-3', 'fx-4', 'fx-5'], 'together');
  prefs = separate(prefs, 'fx-1', ['fx-2', 'fx-4']);
  prefs = setRelationship(prefs, 'fx-12', 'fx-13', 'preferred');
  prefs = setRelationship(prefs, 'fx-20', 'fx-40', 'together'); // fx-40 is in another alliance and not registered: never blocks
  prefs.players = {'fx-0': {voice: true, strategy: true, reliable: true}, 'fx-6': {voice: true, reliable: true}, 'fx-14': {strategy: true}, 'fx-21': {voice: true, strategy: true}};
  let workspace = {players, events: [], foundry: {registrations: {}, registeredUnder: {}, teams: {}, assignments: {}, eventPower, eventPlans: {[plannerKey('foundry', 'ARC', 1)]: slot}}, talTeamPreferences: prefs};
  if (scenario === 'planned' || scenario === 'conflict') {
    const current = workspace.foundry.eventPlans[plannerKey('foundry', 'ARC', 1)];
    const pool = Object.keys(registrations).filter(id => registrations[id] === 'join').map(id => ({id, name: id, power: powers[id] ?? null, hasPower: powers[id] != null, languages: players.find(p => p.id === id).languages}));
    const r = balanceEventSquads({players: pool, count: 4, leaderIds: ['fx-0', 'fx-6', 'fx-14', 'fx-21'], plan: current, preferences: prefs});
    let battle = applyPreset(emptyBattle(), 'gathering', ['Blue', 'Yellow', 'Green', 'Pink']);
    const planned = {...current, teams: r.teams, teamLeaders: r.leaders, battle, date: '2026-12-19', time: '12:00'};
    const held = Object.entries(resolve(battle, ['Blue', 'Yellow', 'Green', 'Pink']).expansion).filter(([, row]) => row.team === battle.gather.team).map(([id]) => id);
    battle = {...battle, gather: {...battle.gather, handover: Object.fromEntries(held.map((id, i) => [id, i ? 'undefended' : 'decide']))}};
    delete battle.roles;
    planned.battle = battle;
    const names = Object.fromEntries(players.map(p => [p.id, p.username]));
    planned.battle = {...battle, shared: {fingerprint: planFingerprintFull(planned, names), at, snapshot: planSnapshot(planned)}};
    workspace = {...workspace, foundry: {...workspace.foundry, eventPower: powerFor(planned), eventPlans: {[plannerKey('foundry', 'ARC', 1)]: planned}}};
    // Conflict: a keep-apart rule recorded after teams were made, between two players on the same team.
    if (scenario === 'conflict') {
      const [a, b] = Object.keys(r.teams).filter(id => r.teams[id] === r.teams['fx-12'] && !['fx-3', 'fx-4', 'fx-5'].includes(id)).slice(0, 2);
      workspace.talTeamPreferences = setRelationship(prefs, a, b, 'apart');
    }
  }
  return workspace;
}
const read = () => { try { const v = JSON.parse(sessionStorage.getItem(key) || 'null'); if (v?.players) return v; } catch { /* fresh */ } return fixture(); };

function Preview() {
  const [workspace, setWorkspace] = useState(read);
  const [storageError,setStorageError]=useState(false);
  const persist = next => { try { sessionStorage.setItem(key, JSON.stringify(next)); } catch { queueMicrotask(()=>setStorageError(true)); } return next; };
  const save = next => setWorkspace(prev => persist(typeof next === 'function' ? next(prev) : next));
  const apply = action => { const next = updateEventPlanner(workspace, action); if (next !== workspace) save(next); return next === workspace ? {error: 'That change could not be applied.'} : {message: 'Saved in this tab.'}; };
  return <main>
    <header className="pv-head">
      {storageError && <p role="alert">Changes are in memory only. Reloading may lose them.</p>}
      <p><b>Foundry programme preview</b> · synthetic players · changes stay in this browser tab · not connected to the live site</p>
      <nav aria-label="Preview scenario">{[['fresh', 'First-time'], ['planned', 'Planned'], ['conflict', 'Rule conflict'], ['incomplete', '23 combatants']].map(([id, l]) =>
        <a key={id} href={'?scenario=' + id} aria-current={scenario === id ? 'page' : undefined}>{l}</a>)}
        <button type="button" onClick={() => { save(fixture()); }}>Reset scenario</button></nav>
    </header>
    <EventPlanner sharedStore="sandbox" kind="foundry" players={workspace.players} storage={workspace.foundry} syncState="synced"
      onUpdate={action => save(prev => updateEventPlanner(prev, action))}
      onScreenshotUpdate={apply} onAttendanceUpdate={action => { const r = applyAttendanceOperation(workspace, action, 'preview'); save(r.workspace); return r; }}
      onRememberOcrAlias={() => ({error: 'Not available in the preview.'})} onOpenPlayerProfile={() => {}}
      teamworkPreferences={workspace.talTeamPreferences} onSaveTeamworkPreferences={prefs => save(prev => ({...prev, talTeamPreferences: prefs}))}
      onUpdatePlayerLanguage={() => {}}/>
  </main>;
}
localStorage.setItem('caroline3573_foundry_alliance', 'ARC');
createRoot(document.getElementById('root')).render(<Preview/>);
