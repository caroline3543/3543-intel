// Foundry programme R06–R15: Strategy, Plan and Review workspaces over the one shared battle plan.
// Every edit is a guarded field patch (merge-safe); Undo is a guarded inverse patch and never overwrites a newer
// shared edit by another organiser.
import {useMemo, useState, useEffect} from 'react';
import {BUILDINGS, BUILDING, PHASES, WORKSHOPS, theoreticalPoints, openRate} from '../../../../src/services/foundry/battlefield.js';
import {battleOf, emptyBattle, applyPreset, resolve, byTeam, strategyWarnings, coverage, suggestResponsibilities, preserveIntentional, PRESETS, ROLES, STATES,
  strategyForLibrary, strategyCompatibility, applyStrategy, priorityRank, META_ROLE, presetAvailable, defaultPreset} from '../../../../src/services/foundry/strategy.js';
import {timeline} from '../../../../src/services/foundry/plan.js';
import {teamInstructions, fullPlan, changeOnly, planSnapshot, contradictions, messageStats} from '../../../../src/services/foundry/instructions.js';
import {applyBattlePatches, diffPatches, invertPatches} from '../../../../src/services/foundry/battleOps.js';
import {teamIntelligence, replacementOptions} from '../../../../src/services/foundry/intelligence.js';
import {formatTroopPower} from '../../../../src/services/troopPower.js';
import {copyPlannerText} from '../../planner/copyPlannerText.js';
import {teamDefs} from '../../../../src/services/teamPlanning.js';
import {TEAM_NAMES} from '../../../../src/services/eventPlanner.js';
import {alternatives} from '../../../../src/services/foundry/solver.js';
import {constraintContext} from '../../../../src/services/foundry/constraints.js';
import {BattleMap} from './BattleMap.jsx';
import {Timeline} from './Timeline.jsx';
import './battle.css';
import './experience.css';

const opId = () => 'b-' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
const undoStacks = new Map();
const STRENGTH = [[1.3, 'Stronger'], [1, 'Standard'], [0.6, 'Lighter']];

// One commit path for every battle edit.
export function useBattleEdits({slot, onBattleOp, notify}) {
  const battle = battleOf(slot);
  const key = slot.occurrenceId || 'draft';
  const stack = undoStacks.get(key) || []; undoStacks.set(key, stack);
  const send = (patches, label, {undoable = true} = {}) => {
    if (!patches.length) return false;
    const check = applyBattlePatches(slot.battle, patches);
    if (check.status === 'conflict') { notify('Another organiser changed this. Review the latest version first.'); return false; }
    if (check.status !== 'applied') return false;
    onBattleOp({id: opId(), patches});
    if (undoable) { stack.push({patches, label}); if (stack.length > 30) stack.shift(); }
    notify(label, undoable ? undo : null);
    return true;
  };
  const commit = (next, label, opts) => send(diffPatches(battle, next), label, opts);
  const undo = () => {
    const last = stack.pop();
    if (!last) return;
    const inverse = invertPatches(last.patches);
    const check = applyBattlePatches(slot.battle, inverse);
    if (check.status === 'conflict') { notify('This plan has changed since. Undo was not applied, so newer changes are kept.'); return; }
    onBattleOp({id: opId(), patches: inverse});
    notify('Change undone');
  };
  return {battle, commit, send, undo, canUndo: stack.length > 0};
}

function Seg({label, value, options, onChange, small}) {
  return <div className={'fb-seg' + (small ? ' fb-seg-sm' : '')} role="radiogroup" aria-label={label}>
    {options.map(([id, l]) => <button key={String(id)} type="button" role="radio" aria-checked={value === id} onClick={() => onChange(id)}>{l}</button>)}</div>;
}
// Sticky left reference on tablet/desktop; collapsible above the content on phones.
// Map stays visible by default; on phones it collapses on request and that choice is remembered on this device.
function Layout({aside, children, label, asideLabel = 'Battlefield'}) {
  const [phoneOpen, setPhoneOpen] = usePref('map-open-phone', true);
  const [wide, setWide] = useState(() => typeof window === 'undefined' || window.innerWidth >= 768);
  useEffect(()=>{
    const query=window.matchMedia('(min-width:768px)');
    const resize=()=>setWide(query.matches);
    query.addEventListener('change',resize);
    return ()=>query.removeEventListener('change',resize);
  },[]);
  return <div className="fb-layout" aria-label={label}><details className="fb-aside" open={wide || phoneOpen} onToggle={e=>{if(!wide)setPhoneOpen(e.currentTarget.open)}}><summary className="fb-aside-sum">{asideLabel}</summary>{aside}</details><div className="fb-main">{children}</div></div>;
}
function PhasePicker({value, onChange}) {
  return <Seg small label="Phase" value={value} onChange={onChange} options={PHASES.map(p => [p.id, p.start + '–' + p.end])}/>;
}

// V3: one primary action per workspace, in a footer that stays reachable (sticky, above the safe area on phones).
// A blocking decision elsewhere appears beside it as plain text with a secondary link; advisory notes never do.
export function WorkspaceFooter({primary, attention, onGo, view}) {
  const show = attention && attention.blocking && attention.stage !== view && attention.action !== primary?.label;
  if (!primary && !show) return null;
  return <div className="fv-footer" role="region" aria-label="Next step">
    {show && <p className="fv-attention"><span>{attention.text}</span> <button type="button" className="fb-link" onClick={() => onGo(attention.stage, attention)}>{attention.action}</button></p>}
    {primary && <button type="button" className="fb-btn fb-primary" disabled={primary.disabled} onClick={primary.onClick}>{primary.label}</button>}
    {primary?.note && <small className="fb-muted">{primary.note}</small>}
  </div>;
}
// Personal, device-remembered presentation preferences (never shared plan data).
export function usePref(key, fallback) {
  const [value, setValue] = useState(() => { try { const v = localStorage.getItem('foundry:' + key); return v == null ? fallback : JSON.parse(v); } catch { return fallback; } });
  const set = v => { setValue(v); try { localStorage.setItem('foundry:' + key, JSON.stringify(v)); } catch { /* private mode */ } };
  return [value, set];
}

export function NextAction({readiness, onGo, assist = 'guided', view, onSuggestLeaders}) {
  const next = readiness.next;
  if (!next) return <div className="fb-next" data-ready={readiness.ready || undefined} role="status"><span>{readiness.ready ? 'Plan is ready. Copy instructions when you are.' : 'No outstanding decisions.'}</span></div>;
  return <div className="fb-next" role="region" aria-label="Next action" data-compact={assist === 'compact' || undefined}>
    <span className="fb-next-text">{next.text}</span>
    {next.id === 'leaders' && onSuggestLeaders ? <button type="button" className="fb-btn fb-primary" onClick={onSuggestLeaders}>Use suggested leaders</button>
      : next.stage !== view && <button type="button" className="fb-btn fb-primary" onClick={() => onGo(next.stage, next)}>{next.action}</button>}
  </div>;
}

// --- Strategy --------------------------------------------------------------------------------------------------
export function StrategyView({slot, defs, teamIds, edits, onTeamOp, library, onStrategy, notify, archives = [], onOpenTeams, onOpenPlan, assist = 'guided', attention, onGo}) {
  const {battle, commit} = edits;
  const [phase, setPhase] = useState('opening'), [calc, setCalc] = useState({building: 'imperial', start: 0, end: 30, first: false});
  const [name, setName] = useState(''), [selected, setSelected] = useState(null);
  const resolved = useMemo(() => resolve(battle, teamIds), [battle, teamIds]);
  const groups = battle.priorities?.length ? battle.priorities : [BUILDINGS.map(b => b.id)];
  const setGroupOf = (id, index) => {
    const without = groups.map(g => g.filter(x => x !== id));
    if (index >= without.length) without.push([id]); else without[index] = [...without[index], id];
    commit({...battle, preset: battle.preset || 'custom', priorities: without.filter(g => g.length)}, 'Priority changed');
  };
  // Roles are stored once, on the team identity (teamMeta.role), through the deployed setup operation.
  const setRole = (team, role) => onTeamOp({type: 'setup', items: defs.map(d => ({id: d.id, name: d.name, colour: d.colour, role: META_ROLE[d.id === team ? role : battle.roles?.[d.id] || 'building']}))});
  const building=teamIds.filter(id=>!battle.roles[id]);
  const dedicated=teamIds.length-building.length;
  const registered=Object.values(slot.registrations||{}).filter(r=>r==='join').length;
  const preset=presetAvailable(battle.preset,building.length)&&battle.preset?battle.preset:defaultPreset(building.length);
  const initial=()=>Object.keys(battle.responsibilities).length?battle:applyPreset(battle,preset,teamIds);
  const hasTeams=teamIds.some(id=>Object.entries(slot.teams||{}).some(([p,t])=>t===id&&slot.registrations?.[p]==='join'));
  const boiler=resolve(initial(),teamIds).expansion.boiler?.team;
  const incompatible=Object.values(resolved).some(rows=>Object.values(rows).some(row=>row.orphaned || row.team && battle.roles[row.team]));
  const [customOpen, setCustomOpen] = usePref('customise-open', false);
  const generate = () => {
    if (incompatible) {
      if (!window.confirm('Some buildings belong to removed or dedicated teams. Suggest new assignments for those buildings? Other assignments stay in place.')) return;
      const suggested = resolve({...battle, responsibilities: suggestResponsibilities(battle, teamIds)}, teamIds);
      const responsibilities = structuredClone(battle.responsibilities);
      for (const [phase, rows] of Object.entries(responsibilities)) for (const [id, row] of Object.entries(rows))
        if (row.team && (!teamIds.includes(row.team) || battle.roles[row.team])) { const team = suggested[phase][id].team; rows[id] = team ? {state: 'assigned', team} : {state: 'unassigned'}; }
      commit({...battle, responsibilities}, 'Building assignments updated');
    } else if (!Object.keys(battle.responsibilities).length) commit(initial(), 'Starting strategy applied');
    onOpenTeams(hasTeams ? 'generate' : 'build-all');
  };
  const placed = id => Object.entries(slot.teams || {}).some(([p, t]) => t === id && slot.registrations?.[p] === 'join');
  // Dedicated gathering/looting teams are additional teams (total 6 at most), not converted building teams.
  const itemsFor = count => teamDefs({...slot, teamCount: count}).map(d => ({id: d.id, name: d.name, colour: d.colour, role: META_ROLE[battle.roles?.[d.id] || 'building']}));
  const addDedicated = role => {
    const count = teamIds.length + 1, items = itemsFor(count);
    items[count - 1].role = META_ROLE[role];
    onTeamOp({type: 'resize', count}); onTeamOp({type: 'setup', items}, 1);
    notify((role === 'gathering' ? 'Gathering' : 'Looting') + ' team added · ' + count + ' teams');
  };
  const removeDedicated = id => {
    if (placed(id)) { setRole(id, 'building'); return notify('That team has players, so it is now a building team. Move its players before removing it.'); }
    if (id === teamIds.at(-1)) { onTeamOp({type: 'resize', count: teamIds.length - 1}); return notify('Team removed · ' + (teamIds.length - 1) + ' teams'); }
    setRole(id, 'building');
  };
  // Building teams sit before dedicated teams; identities and roles shift so a building team, never a dedicated one, is removed.
  const changeBuilding = delta => {
    const count = teamIds.length + delta;
    if (count < 2 || count > 6) return;
    const dedicatedIds = teamIds.filter(id => battle.roles[id]);
    if (delta > 0 && !dedicatedIds.length) return onTeamOp({type: 'resize', count});
    if (delta < 0 && !dedicatedIds.length) {
      if (placed(teamIds.at(-1))) return notify(defs.at(-1).name + ' has players. Move them first, or change team sizes in Teams.');
      return onTeamOp({type: 'resize', count});
    }
    if (teamIds.some(placed)) return notify('Teams already have players. Change team count in Teams › Balance settings so nobody moves unexpectedly.');
    const current = itemsFor(teamIds.length), keep = current.filter(i => i.role === 'standard'), extra = current.filter(i => i.role !== 'standard');
    const fresh = itemsFor(count)[count - 1];
    const nextBuilding = delta > 0 ? [...keep, {...fresh, role: 'standard'}] : keep.slice(0, -1);
    const order = [...nextBuilding, ...extra];
    const ids = TEAM_NAMES.slice(0, count);
    if (delta > 0) { onTeamOp({type: 'resize', count}); onTeamOp({type: 'setup', items: ids.map((id, i) => ({...order[i], id}))}, 1); }
    else { onTeamOp({type: 'setup', items: [...ids.map((id, i) => ({...order[i], id})), ...current.slice(count).map(i => ({...i, role: 'standard'}))]}); onTeamOp({type: 'resize', count}, 1); }
  };
  const points = theoreticalPoints(calc.building, {start: Number(calc.start), end: Number(calc.end), includeFirst: calc.first});
  return <Layout label="Strategy" aside={<>
    <div className="fb-row"><h3 className="fb-h3">Building points</h3><PhasePicker value={phase} onChange={setPhase}/></div>
    <BattleMap resolved={resolved} defs={defs} phase={phase} mode="points" selected={selected} onSelect={setSelected} caption={<>Open buildings earn {openRate(0).toLocaleString('en-NZ')} points/min at the start and {openRate(15).toLocaleString('en-NZ')} from 15 minutes. Weapon Workshops open at 30 minutes; their locations and scoring are not verified.</>}/>
    {selected && <p className="fb-muted" role="status"><b>{BUILDING[selected].name}</b> · {BUILDING[selected].perMinute} points/min · first occupation {BUILDING[selected].first} · opens at {BUILDING[selected].open} min · priority group {priorityRank(battle, selected) + 1}</p>}

  </>}>
    <header><h2 className="fb-h2">Strategy</h2>{assist === 'guided' && <p className="fb-muted">Decide what your teams should focus on.</p>}</header>
    <section className="fb-card fv-setup" aria-label="Essential decisions">
      <label className="fb-row"><span>Battle strategy{assist === 'guided' && <small className="fb-muted fv-sub">{PRESETS[preset]?.description}</small>}</span>
        <select className="fb-select" aria-label="Battle strategy" value={preset} onChange={e => {
          const p = PRESETS[e.target.value];
          if (Object.keys(battle.responsibilities).length && !window.confirm('Use ' + p.label + '? Building assignments are suggested again. Leave undefended and decide in battle stay as you set them.')) return;
          commit(applyPreset(battle, e.target.value, teamIds), p.label + ' applied');
        }}>{Object.entries(PRESETS).filter(([id]) => presetAvailable(id, building.length)).map(([id, p]) => <option key={id} value={id}>{p.label}{id === defaultPreset(building.length) ? ' · recommended' : ''}</option>)}</select></label>
      <div className="fb-row"><span id="fv-bt">Building teams</span>
        <div className="fv-stepper" role="group" aria-labelledby="fv-bt">
          <button type="button" className="fb-btn" aria-label="Fewer building teams" disabled={building.length <= 1 || teamIds.length <= 2} onClick={() => changeBuilding(-1)}>−</button>
          <output className="fb-num" aria-live="polite">{building.length}</output>
          <button type="button" className="fb-btn" aria-label="More building teams" disabled={teamIds.length >= 6} onClick={() => changeBuilding(1)}>+</button></div></div>
      <label className="fb-row"><span>Boiler team gathers after 30 min</span><input type="checkbox" role="switch" checked={!!battle.gather && battle.gather.team === boiler} disabled={!boiler} onChange={e => {
        const base = initial();
        commit({...base, gather: e.target.checked ? {team: boiler, players: [], scope: 'team', handover: {}} : null}, e.target.checked ? 'Boiler team gathers after 30 minutes' : 'No gathering after 30 minutes');
      }}/></label>
      <p className="fb-muted fv-summary" aria-live="polite">{teamIds.length} teams · {[building.length + ' building', ...['gathering', 'looting'].filter(r => teamIds.some(t => battle.roles[t] === r)).map(r => '1 ' + r)].join(' · ')} · {Object.keys(slot.teamCaps || {}).length ? 'some sizes set' : 'automatic sizes'} · {registered} combatants</p>
    </section>
    <details className="fb-card" open={customOpen} onToggle={e => setCustomOpen(e.currentTarget.open)}><summary className="fb-h3">Customise strategy</summary>
      <h4 className="fb-h4">Additional teams</h4>
      {['gathering', 'looting'].map(role => { const existing = teamIds.find(id => battle.roles[id] === role);
        return <label key={role} className="fb-row"><span>Dedicated {role} team{!existing && teamIds.length >= 6 && <small className="fb-muted fv-sub">Six teams is the maximum.</small>}</span>
          <input type="checkbox" role="switch" checked={!!existing} disabled={!existing && teamIds.length >= 6} onChange={() => existing ? removeDedicated(existing) : addDedicated(role)}/></label>; })}
      <h4 className="fb-h4">Strength target</h4>
      <ul className="fb-rows">{defs.map(d => <li key={d.id} className="fb-teamrow">
        <span className="fb-team"><i style={{background: d.colour}}/>{d.name}<small className="fb-muted">{ROLES[battle.roles?.[d.id] || 'building']}</small></span>
        <Seg small label={'Strength target for ' + d.name} value={STRENGTH.find(([v]) => v === (battle.strength?.[d.id] ?? 1))?.[0] ?? 'custom'} onChange={v => commit({...battle, strength: {...battle.strength, [d.id]: v === 1 ? undefined : v}}, d.name + ' strength target updated')} options={STRENGTH.map(([v, l]) => [v, l])}/>
        <label className="fb-inline-field">% <input className="fb-input fb-num" type="number" min="20" max="300" step="5" aria-label={'Strength target percentage for ' + d.name} value={Math.round((battle.strength?.[d.id] ?? 1) * 100)} onChange={e => commit({...battle, strength: {...battle.strength, [d.id]: Math.max(0.2, Number(e.target.value) / 100)}}, d.name + ' strength target updated', {undoable: false})}/></label>
      </li>)}</ul>
      {assist === 'guided' && <p className="fb-muted">Standard is 100% of a building team’s target. Equal power is not always the goal.</p>}
      <button type="button" className="fb-link" disabled={!registered} onClick={() => onOpenTeams('sizes')}>Set exact player counts</button>
      <h4 className="fb-h4">Building priorities</h4>
      {assist === 'guided' && <p className="fb-muted">Buildings in the same group have equal priority.</p>}
      <ol className="fb-groups">{groups.map((g, i) => <li key={i}><span className="fb-muted">Group {i + 1}{g.length > 1 ? ' · equal priority' : ''}</span>
        <ul className="fb-rows">{g.map(id => <li key={id} className="fb-buildrow"><span>{BUILDING[id].name}</span><small className="fb-muted">{BUILDING[id].perMinute}/min{BUILDING[id].open ? ' · opens ' + BUILDING[id].open + ' min' : ''}</small>
          <select className="fb-select" aria-label={'Priority group for ' + BUILDING[id].name} value={i} onChange={e => setGroupOf(id, Number(e.target.value))}>
            {groups.map((_, j) => <option key={j} value={j}>Group {j + 1}</option>)}<option value={groups.length}>New group</option></select></li>)}</ul></li>)}</ol>
      <details><summary className="fb-h4">Theoretical points calculator</summary>
        <p className="fb-muted">Uninterrupted control only. It does not predict gathering, looting or opponents.</p>
        <div className="fb-inline">
          <select className="fb-select" aria-label="Building" value={calc.building} onChange={e => setCalc({...calc, building: e.target.value})}>{BUILDINGS.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
          <label className="fb-inline-field">From <input className="fb-input fb-num" type="number" min="0" max="60" value={calc.start} onChange={e => setCalc({...calc, start: e.target.value})}/></label>
          <label className="fb-inline-field">To <input className="fb-input fb-num" type="number" min="0" max="60" value={calc.end} onChange={e => setCalc({...calc, end: e.target.value})}/></label>
          <label className="fb-check"><input type="checkbox" checked={calc.first} onChange={e => setCalc({...calc, first: e.target.checked})}/> Include first occupation</label>
        </div>
        {points && <p className="fb-num" role="status">{points.minutes} min × {points.perMinute}/min{calc.first && points.minutes ? ' + ' + points.first : ''} = <b>{points.points.toLocaleString('en-NZ')}</b> points{points.minutes < Number(calc.end) - Number(calc.start) ? ' (clamped to when the building is open)' : ''}</p>}
      </details>
    </details>
    <details className="fb-card"><summary className="fb-h3">Reuse strategy</summary>
      <ReuseSheet battle={battle} teamIds={teamIds} library={library} archives={archives} commit={commit} onStrategy={onStrategy}/>
      <div className="fb-inline"><input className="fb-input" aria-label="Strategy name" placeholder="Strategy name" value={name} onChange={e => setName(e.target.value)}/>
        <button type="button" className="fb-btn" disabled={!name.trim() || !slot.battle} onClick={() => { if (onStrategy({type: 'save', itemId: opId(), item: {...strategyForLibrary(battle, name), at: new Date().toISOString()}})) setName(''); }}>Save strategy</button></div>
      {assist === 'guided' && <p className="fb-muted">Reuses priorities and assignments. Player registrations and power stay with this event.</p>}
    </details>
    {hasTeams && <button type="button" className="fb-link" onClick={generate}>Rebalance teams</button>}
    <WorkspaceFooter view="strategy" attention={attention} onGo={onGo} primary={hasTeams ? {label: 'Continue to battle plan', onClick: () => { if (!Object.keys(battle.responsibilities).length) commit(initial(), 'Starting strategy applied'); onOpenPlan(); }} : {label: 'Build teams and plan', onClick: generate, disabled: registered < teamIds.length || !building.length,
      note: !building.length ? 'Choose at least one building team.' : registered < teamIds.length ? 'Add at least one combatant per team in Players.' : null}}/>
  </Layout>;
}

function ReuseSheet({battle, teamIds, library, archives, commit, onStrategy}) {
  const [pick, setPick] = useState(null);
  const items = [...Object.entries(library.strategies || {}).map(([id, s]) => ({...s, id, source: 'Saved strategy'})), ...archives.map(a => ({id: a.id, name: a.name, battle: a.battle, source: 'Previous battle'}))];
  if (!items.length) return <p className="fb-muted">No saved strategies yet. Save this one below to reuse it.</p>;
  const compat = pick ? strategyCompatibility(pick, teamIds) : null;
  return <div className="fb-sheet-inner">
    <ul className="fb-rows">{items.map(s => <li key={s.id} className="fb-buildrow"><button type="button" className="fb-linkrow" aria-pressed={pick?.id === s.id} onClick={() => setPick(s)}><b>{s.name}</b><small className="fb-muted">{s.source}</small></button>
      {s.source === 'Saved strategy' && <button type="button" className="fb-btn fb-danger" onClick={() => { if (window.confirm('Delete the saved strategy "' + s.name + '"?')) onStrategy({type: 'delete', itemId: s.id}); }}>Delete</button>}</li>)}</ul>
    {pick && <div className="fb-preview" role="region" aria-label="Strategy preview">
      <p>{pick.name}: {pick.battle.priorities?.length || 0} priority groups, {Object.values(pick.battle.responsibilities?.opening || {}).filter(r => r.state === 'assigned').length} opening assignments{pick.battle.gather ? ', gathering after 30 minutes' : ''}.</p>
      {compat.message && <p className="fb-warn">{compat.message}</p>}
      <p className="fb-muted">Registrations, troop power, teams and locks for this battle stay as they are.</p>
      <button type="button" className="fb-btn fb-primary" onClick={() => { commit(applyStrategy(battle, pick), 'Strategy applied as a draft'); setPick(null); }}>Apply as draft</button>
    </div>}
  </div>;
}

// --- Plan --------------------------------------------------------------------------------------------------------
export function PlanView({slot, defs, teamIds, edits, names, memberCounts, notify, onReview, attention, onGo, assist = 'guided'}) {
  const {battle, commit} = edits;
  const [phase, setPhase] = useState('opening'), [view, setView] = useState('team'), [selected, setSelected] = useState(null), [filter, setFilter] = useState('all'), [list, setList] = useState('building');
  const resolved = useMemo(() => resolve(battle, teamIds), [battle, teamIds]);
  const tl = useMemo(() => timeline(slot, teamIds), [slot, teamIds]);
  const warnings = strategyWarnings(battle, teamIds, {teamNames: Object.fromEntries(defs.map(d => [d.id, d.name]))});
  const name = Object.fromEntries(defs.map(d => [d.id, d.name]));
  // One responsibility per building and phase. When the gathering team leaves at 30 minutes, the 30–60 choice for its
  // buildings is that same responsibility (stored as the handover), never a second state to keep in step.
  const setState = (bid, p, value) => {
    const [lead, ...shared] = value.startsWith('team:') ? value.slice(5).split('+') : [];
    const row = lead ? {state: 'assigned', team: lead, ...(shared.length ? {shared} : {})} : {state: value};
    const label = BUILDING[bid].short + ': ' + (row.team ? [lead, ...shared].map(t => name[t]).join(' + ') : STATES[row.state]);
    const g = battle.gather;
    if (p === 'final' && g && g.scope !== 'players' && resolved.expansion[bid]?.state === 'assigned' && resolved.expansion[bid].team === g.team) {
      const handover = {...g.handover}; if (value === 'unassigned') delete handover[bid]; else handover[bid] = value;
      const final = {...battle.responsibilities?.final}; delete final[bid];
      return commit({...battle, gather: {...g, handover}, responsibilities: {...battle.responsibilities, final}}, label);
    }
    commit({...battle, responsibilities: {...battle.responsibilities, [p]: {...battle.responsibilities?.[p], [bid]: row}}}, label);
  };
  const value = row => row?.state === 'assigned' ? 'team:' + [row.team, ...(row.shared || [])].join('+') : row?.state || 'unassigned';
  function inspectBuilding(id,phaseId) {
    if (phaseId) setPhase(phaseId);
    if(id==='workshops'||!id) {
      document.getElementById('fb-gather')?.focus();
      return;
    }
    setSelected(id);
    requestAnimationFrame(()=>{
      const editor=document.querySelector('.fb-editor');
      if(!editor)return;
      editor.closest('details').open=true;
      editor.querySelector('select')?.focus({preventScroll:true});
      editor.scrollIntoView({block:'center'});
    });
  }
  const editor = selected && BUILDING[selected] && <section className="fb-card fb-editor" aria-label={'Edit ' + BUILDING[selected].name}>
    <h3 className="fb-h3">{BUILDING[selected].name}</h3>
    <p className="fb-muted">{BUILDING[selected].perMinute} points/min · first occupation {BUILDING[selected].first} · opens at {BUILDING[selected].open} min</p>
    {PHASES.map(p => { const row = resolved[p.id][selected]; if (row.state === 'closed') return <p key={p.id} className="fb-muted">{p.start}–{p.end} min: not yet open</p>;
      return <label key={p.id} className="fb-buildrow"><span>{p.start}–{p.end} min{row.inherited ? <small className="fb-muted"> · continues</small> : ''}</span>
        <select className="fb-select" value={value(row)} onChange={e => setState(selected, p.id, e.target.value)}>
          {defs.map(d => <option key={d.id} value={'team:' + d.id}>{d.name} team</option>)}
          {row.shared?.length > 0 && <option value={value(row)}>{[row.team, ...row.shared].map(t => name[t]).join(' and ')} (shared)</option>}
          <option value="unassigned">Needs review</option><option value="undefended">Leave undefended</option><option value="decide">Decide in battle</option></select></label>; })}
    <button type="button" className="fb-btn" onClick={() => setSelected(null)}>Close</button>
  </section>;
  const T = byTeam(battle, teamIds);
  const ph = PHASES.find(p => p.id === phase);
  const rows = BUILDINGS.filter(b => resolved[phase][b.id].state !== 'closed');
  const changed = rows.filter(b => resolved[phase][b.id].changed), unchanged = rows.filter(b => !resolved[phase][b.id].changed);
  const Row = ({b}) => { const r = resolved[phase][b.id]; return <li className="fb-buildrow" data-state={r.state}>
    <button type="button" className="fb-linkrow" onClick={() => inspectBuilding(b.id)}><b>{b.name}</b><small className="fb-muted">{b.perMinute}/min</small></button>
    <select className="fb-select" aria-label={'Responsibility for ' + b.name + ', ' + ph.start + ' to ' + ph.end + ' minutes'} value={value(r)} onChange={e => setState(b.id, phase, e.target.value)}>
      {defs.map(d => <option key={d.id} value={'team:' + d.id}>{d.name}</option>)}<option value="unassigned">Needs review</option><option value="undefended">Leave undefended</option><option value="decide">Decide in battle</option></select></li>; };
  const gather = battle.gather;
  const [proposal,setProposal]=useState(null);
  const preview=proposal?.source===JSON.stringify([battle,teamIds])?proposal.next:null;
  const draftMap=preview?resolve(preview,teamIds):null;
  const holdsAt30 = gather ? BUILDINGS.filter(b => resolved.expansion[b.id].state === 'assigned' && resolved.expansion[b.id].team === gather.team) : [];
  return <Layout label="Plan" aside={<>
    <div className="fb-row"><h3 className="fb-h3">Phase map</h3><PhasePicker value={phase} onChange={setPhase}/></div>
    <BattleMap resolved={draftMap||resolved} suggested={draftMap?.[phase]} defs={defs} phase={phase} mode="combined" selected={selected} onSelect={preview?undefined:setSelected}/>
    {editor}
  </>}>
    <header className="fb-row"><div><h2 className="fb-h2">Plan</h2>{assist === 'guided' && <p className="fb-muted">Confirm what each team should do during battle. Tap a block to change it.</p>}</div>
      <button type="button" className="fb-btn" onClick={() => setProposal({source:JSON.stringify([battle,teamIds]), next:{...battle,responsibilities:preserveIntentional(battle.responsibilities,suggestResponsibilities(battle,teamIds))}})}>Suggest assignments</button></header>
    {preview && <section className="fb-card" aria-label="Suggested changes"><h3 className="fb-h3">Suggested changes</h3>
      <p className="fb-muted">Dashed circles show the suggestion. Your timeline stays unchanged until you apply it.</p>
      {PHASES.map(p=>{const changed=BUILDINGS.filter(b=>value(resolved[p.id][b.id])!==value(draftMap[p.id][b.id]));
        return <div key={p.id}><b>{p.label}</b>{changed.length?changed.map(b=>{
          const row=draftMap[p.id][b.id];
          return <p key={b.id}>{b.name} → {row.team ? [row.team, ...(row.shared || [])].map(t => name[t]).join(" + ") : STATES[row.state]}</p>;
        }):' · No changes'}</div>})}
      <div className="fb-row"><button className="fb-btn" type="button" onClick={()=>setProposal(null)}>Cancel</button>
      <button className="fb-btn fb-primary" type="button" onClick={()=>{commit(preview,'Suggested responsibilities applied');setProposal(null)}}>Apply changes</button></div>
    </section>}
    {warnings.filter(w => !w.acknowledged && w.severity === 'review').length > 0 && <section className="fb-card" aria-label="Needs attention">
      <h3 className="fb-h4">Needs attention</h3>
      {warnings.filter(w => !w.acknowledged && w.severity === 'review').map(w => <div key={w.key} className="fb-warning" data-severity={w.severity}><span>{w.text}</span>
        {w.severity==='review' ? <button type="button" className="fb-btn" onClick={()=>inspectBuilding(w.buildings[0],w.phase||'opening')}>Review</button> :
        <button type="button" className="fb-btn" onClick={() => commit({...battle, acknowledged: {...battle.acknowledged, [w.key]: w.fingerprint}}, 'Warning acknowledged', {undoable: true})}>Got it</button>}</div>)}
    </section>}
    {warnings.filter(w => !w.acknowledged && w.severity !== 'review').length > 0 && <details className="fb-card"><summary className="fb-h4">Worth reviewing · {warnings.filter(w => !w.acknowledged && w.severity !== 'review').length}</summary>
      {warnings.filter(w => !w.acknowledged && w.severity !== 'review').map(w => <div key={w.key} className="fb-warning" data-severity={w.severity}><span>{w.text}</span>
        <button type="button" className="fb-btn" onClick={() => commit({...battle, acknowledged: {...battle.acknowledged, [w.key]: w.fingerprint}}, 'Noted', {undoable: true})}>Got it</button></div>)}
    </details>}
    <Timeline tl={tl} defs={defs} view={view} onView={setView} selected={selected} onSelect={(id,block) => inspectBuilding(id,PHASES.find(p=>p.start===block.start)?.id)} filter={filter} onFilter={setFilter} memberCounts={memberCounts}
      onDrop={(block, team) => { const p = PHASES.find(x => x.start === block.start) || PHASES[0]; setState(block.building, p.id, 'team:' + team); }}/>
    <details className="fb-card"><summary className="fb-h3">Building list</summary>
      <div className="fb-row"><span className="fb-muted">Same assignments as the timeline · {ph.start}–{ph.end} min</span><Seg small label="List by" value={list} onChange={setList} options={[['building', 'By building'], ['team', 'By team']]}/></div>
      <PhasePicker value={phase} onChange={setPhase}/>
      {list === 'building' ? <>
        {phase !== 'opening' && <h4 className="fb-h4">Changes at {ph.start} min</h4>}
        <ul className="fb-rows">{(phase === 'opening' ? rows : changed).map(b => <Row key={b.id} b={b}/>)}</ul>
        {phase !== 'opening' && !changed.length && <p className="fb-muted">No changes at {ph.start} minutes.</p>}
        {phase !== 'opening' && unchanged.length > 0 && <details><summary className="fb-muted">Unchanged · {unchanged.length}</summary><ul className="fb-rows">{unchanged.map(b => <Row key={b.id} b={b}/>)}</ul></details>}
      </> : <ul className="fb-rows">{defs.map(d => { const row = T[d.id][PHASES.indexOf(ph)]; return <li key={d.id} className="fb-teamrow">
        <span className="fb-team"><i style={{background: d.colour}}/>{d.name}</span>
        <span>{row.gathering && row.gatherScope !== 'players' ? 'Gather at ' + WORKSHOPS.name : row.buildings.map(b => BUILDING[b].short).join(', ') || (battle.roles?.[d.id] ? ROLES[battle.roles[d.id]] : 'No buildings')}</span></li>; })}</ul>}
    </details>
    <section className="fb-card fv-at30" aria-label="Changes at 30 minutes">
      <div className="fb-row"><h3 className="fb-h3">Changes at 30 minutes</h3>
        <select id="fb-gather" className="fb-select" aria-label="Team that gathers after 30 minutes" value={gather?.team || ''} onChange={e => commit({...battle, gather: e.target.value ? {team: e.target.value, scope: gather?.scope || 'team', players: [], handover: {}} : null}, e.target.value ? name[e.target.value] + ' gathers after 30 minutes' : 'No gathering team')}>
          <option value="">No team gathers</option>{defs.map(d => <option key={d.id} value={d.id}>{d.name} gathers</option>)}</select></div>
      {gather && gather.scope !== 'players' && <ul className="fb-rows">{holdsAt30.map(b => <li key={b.id} className="fb-buildrow"><span>{b.short} <small className="fb-muted">from {name[gather.team]}</small></span>
        <select className="fb-select" aria-label={b.name + ' after 30 minutes'} value={value(resolved.final[b.id])} onChange={e => setState(b.id, 'final', e.target.value)}>
          <option value="unassigned">Needs review</option>{defs.filter(d => d.id !== gather.team).map(d => <option key={d.id} value={'team:' + d.id}>{d.name} takes over</option>)}
          <option value="undefended">Leave undefended</option><option value="decide">Decide in battle</option></select></li>)}</ul>}
      {gather && <details><summary className="fb-muted">Who gathers · {gather.scope === 'players' ? (gather.players?.length || 0) + ' selected players' : 'whole team'}</summary>
        <Seg small label="Who gathers" value={gather.scope} onChange={scope => commit({...battle, gather: {...gather, scope}}, scope === 'team' ? 'Whole team gathers' : 'Selected players gather')} options={[['team', 'Whole team'], ['players', 'Selected players']]}/>
        {gather.scope === 'players' && <fieldset className="fb-picker"><legend>Gather at 30 minutes</legend>
          <p className="fb-muted">Other team members keep their buildings. Choose at least one player.</p>
          {Object.keys(slot.teams||{}).filter(id=>slot.teams[id]===gather.team && slot.registrations?.[id]==='join').map(id=>
            <label className="fb-row" key={id}><input type="checkbox" checked={gather.players?.includes(id)||false} onChange={e=>{
              const current=(gather.players||[]).filter(x=>slot.teams[x]===gather.team && x!==id);
              commit({...battle,gather:{...gather,players:e.target.checked?[...current,id]:current}},'Gathering players updated');
            }}/>{names[id]||id}</label>)}
          {!memberCounts[gather.team] && <p>Add players to this team first.</p>}
        </fieldset>}
      </details>}
      {assist === 'guided' && gather && <p className="fb-muted">Decide in battle leaves the handover open. Nobody has to confirm it unless your instructions say so.</p>}
    </section>
    <WorkspaceFooter view="plan" attention={attention} onGo={onGo} primary={{label: 'Review plan', onClick: onReview}}/>
  </Layout>;
}

function CompareTeams({slot,entries,prefs,teamIds,names,defs}) {
  const [results,setResults]=useState(null);
  function compare(){
    const ids=Object.keys(slot.registrations||{}).filter(id=>slot.registrations[id]==='join');
    const pool=ids.map(id=>entries.find(p=>String(p.id)===id));
    if(!ids.length||pool.some(p=>!p))return setResults([]);
    const players=pool.map(p=>({id:String(p.id),power:p.hasPower?p.power:null,languages:p.languages||[]}));
    const locks=Object.fromEntries(ids.filter(id=>slot.teamLocks?.[id]||slot.manualTeams?.[id]).map(id=>[id,slot.teams[id]]));
    const options=alternatives({players,teamIds,ctx:constraintContext(prefs,ids),sizes:slot.teamCaps||{},weights:slot.battle?.strength||{},
      locks,leaders:slot.teamLeaders||{},previous:slot.teams,timeLimitMs:350});
    setResults(options.filter(o=>o.result && !o.result.metrics.hardViolations));
  }
  return <details><summary className="fb-h4">Compare allocations</summary>
    <p className="fb-muted">Try up to three different allocations with the same players, leaders and locks. Your plan stays unchanged.</p>
    <button type="button" className="fb-btn" onClick={compare}>Compare allocations</button>
    {results?.length===0 && <p role="status">No comparison available. Check registrations and team rules.</p>}
    {results?.map(({label,result,facts})=><details key={label}><summary>{label} · {facts.moved} moves</summary>
      <p>Power gap {facts.spread?.toLocaleString('en-NZ')} {result.metrics.provisional?'(provisional)':''} · {facts.languageIsolated} without a recorded language match · {facts.splitPreferred} preferred pairs split</p>
      {defs.map(d=><p key={d.id}><b>{d.name}</b> · {Object.keys(result.teams).filter(id=>result.teams[id]===d.id).map(id=>names[id]||id).join(', ')||'No players'}</p>)}
    </details>)}
  </details>;
}

// --- Review ------------------------------------------------------------------------------------------------------
export function ReviewView({slot, defs, teamIds, edits, names, readiness, entries, prefs, traits, title, alliance, legion, kind, onGo, onReplace, notify, legacy, memberCounts, assist = 'guided', attention}) {
  const {battle, commit} = edits;
  const [mapPhase,setMapPhase]=useState('final');
  const [markdown, setMarkdown] = useState(true), [open, setOpen] = useState({}), [view, setView] = useState('team'), [leaving, setLeaving] = useState(''), [note, setNote] = useState('');
  const resolved = useMemo(() => resolve(battle, teamIds), [battle, teamIds]);
  const tl = useMemo(() => timeline(slot, teamIds), [slot, teamIds]);
  const full = fullPlan(slot, {names, markdown, title, alliance, legion});
  const delta = battle.shared?.snapshot && readiness.outdated ? changeOnly(slot, battle.shared.snapshot, {names, markdown, outdated:true}) : null;
  const issues = contradictions(slot, {names});
  const intel = useMemo(() => teamIntelligence(slot, entries, traits), [slot, entries, traits]);
  const copy = async text => notify(await copyPlannerText(text) ? 'Instructions copied. Copying does not send them.' : 'Couldn’t copy. Select the text and copy it manually.');
  const replacement = leaving ? replacementOptions(slot, leaving, entries, prefs, {traits}) : null;
  const combatants = Object.keys(slot.teams || {}).filter(id => slot.registrations?.[id] === 'join');
  const cov = coverage(battle, teamIds);
  // Readiness first: actual unresolved decisions are separate from advisory observations and intentional omissions.
  const needs=readiness.items.filter(i=>i.blocking&&i.stage!=='review');
  const worth=[...readiness.items.filter(i=>!i.blocking&&i.stage!=='review'&&i.id!=='roster').map(i=>i.id==='power'?{...i,text:i.text.replace(/^(.*?) (?:has|have) unknown troop power\. Team balance is provisional\.$/,(m,n)=>'Recorded power excludes '+(n==='One player'?'1 player':n.replace(' players',' players'))+'. Team balance is provisional.')}:i)]
  const omitted=tl.blocks.filter(b=>['undefended','decide'].includes(b.state));
  worth.push(...strategyWarnings(battle,teamIds).filter(w=>w.severity==='advisory'&&!w.acknowledged));
  return <div className="fb-layout fv-review">
    <section className="fb-card fv-ready" aria-label="Battle readiness">
      <div className="fb-row"><h2 className="fb-h2">Review</h2><strong className={readiness.ready?'fv-ok':'fb-warn'} role="status">{needs.length?'Needs attention':readiness.incomplete?'Roster incomplete':readiness.ready?'Ready':'Needs attention'}</strong></div>
      <span className="fb-muted">{combatants.length} of {readiness.combatants} combatants on teams · {readiness.substitutes} substitutes{readiness.incomplete?' · '+readiness.combatants+' of 30 registered':''}</span>
      {needs.length>0&&<div className="fv-group"><h3 className="fb-h4">Needs attention</h3><ul className="fb-checklist">{needs.map(i=><li key={i.id} data-blocking>
        <span className={i.severity==='conflict'?'fv-conflict':''}>{i.text}</span>
        <button type="button" className="fb-link" onClick={()=>onGo(i.stage,i)}>{i.action}</button></li>)}</ul></div>}
      {readiness.outdated&&<p className="fb-warn">The plan changed after it was last recorded as shared. Copy the changes below.</p>}
      {worth.length>0&&<details className="fv-group"><summary className="fb-h4">Worth reviewing · {worth.length}</summary><ul className="fb-checklist">{worth.map(i=><li key={i.id||i.key}>
        <span>{i.text}</span>{i.stage&&<button type="button" className="fb-link" onClick={()=>onGo(i.stage,i)}>{i.action}</button>}</li>)}</ul></details>}
      {!!omitted.length&&<details className="fv-group fv-omit"><summary className="fb-h4">Intentional decisions · {omitted.length}</summary>{omitted.map(o=><p key={o.id}>{o.start}–{o.end} min · {BUILDING[o.building].short} · {o.state==='decide'?'Decide in battle':'Leave undefended'}</p>)}</details>}
    </section>
    <details className="fb-aside fv-reviewmap" open={typeof window!=='undefined'&&window.innerWidth>=768}><summary className="fb-aside-sum">Battlefield</summary>
    <PhasePicker value={mapPhase} onChange={setMapPhase}/>
    <BattleMap resolved={resolved} defs={defs} phase={mapPhase} gathering={battle.gather} mode="combined" exportTitle={[alliance,title,"Legion "+legion,slot.date,slot.time&&slot.time+" UTC"].filter(Boolean).join(" · ")}/>
    <p className="fb-muted fb-num">Theoretical uninterrupted coverage: {cov.map(c => c.coveredRate.toLocaleString('en-NZ') + ' of ' + c.openRate.toLocaleString('en-NZ') + '/min').join(' · ')}</p>
    </details>
    <div className="fb-main">
    <details className="fb-card"><summary className="fb-h3">Battle timeline</summary>
      <Timeline tl={tl} defs={defs} view={view} onView={setView} readOnly memberCounts={memberCounts}/></details>
    <details className="fb-card" aria-label="Command overview">
      <summary className="fb-h3">Team communication and backup leaders</summary>
      <CompareTeams key={JSON.stringify([slot.teamRevision,slot.registrations,slot.battle?.strength,prefs.rules,prefs.pairs,entries.map(p=>[p.id,p.power,p.languages])])} {...{slot,entries,prefs,teamIds,names,defs}}/>
      <ul className="fb-rows">{defs.filter(d => intel[d.id]).map(d => { const x = intel[d.id]; return <li key={d.id} className="fb-teamrow fb-wrap">
        <span className="fb-team"><i style={{background: d.colour}}/>{d.name}</span>
        <small>Reliance on key players: {x.dependency.share == null ? 'unknown' : 'strongest player holds ' + Math.round(x.dependency.share * 100) + '% of recorded power' + (x.dependency.provisional ? ' (provisional)' : '')}</small>
        <small>Team communication: {({direct: 'Leader shares a language with everyone', bridge: 'Leader reaches some players through a multilingual teammate', gap: 'Leader shares no recorded language with some players', unknown: 'Leader languages unknown', none: 'No leader chosen'})[x.language.kind]}</small>
        {x.backups[0] && <small>Backup leader: {names[x.backups[0].id]}{x.backups[0].reasons.length ? ' · ' + x.backups[0].reasons.join(', ') : ''}</small>}</li>; })}</ul>
      <p className="fb-muted">These assessments stay out of battle instructions.</p>
    </details>
    <details className="fb-card" aria-label="Replace a player" open={!!leaving}>
      <summary className="fb-h3">Replace a player</summary>
      <label className="fb-buildrow"><span>Player who can’t attend</span><select className="fb-select" value={leaving} onChange={e => setLeaving(e.target.value)}><option value="">Choose a player</option>
        {combatants.map(id => <option key={id} value={id}>{names[id] || id}</option>)}</select></label>
      {replacement && <><p className="fb-muted">Only {defs.find(d => d.id === replacement.team)?.name || 'their'} team changes. Other teams stay as they are.{replacement.wasLeader ? ' This player leads the team, so choose a new leader after replacing.' : ''}</p>
        {replacement.options.length ? <ul className="fb-rows">{replacement.options.map(o => <li key={o.id} className="fb-teamrow fb-wrap"><b>{names[o.id] || o.id}</b><small>{o.reasons.join(' · ')}</small>
          <button type="button" className="fb-btn fb-primary" disabled={!o.ok} title={o.reason || undefined} onClick={() => { onReplace(leaving, o, replacement); setLeaving(''); }}>{o.ok ? 'Replace' : o.reason}</button></li>)}</ul> : <p className="fb-muted">No registered substitutes available.</p>}
        {replacement.leaderSuggestions.length > 0 && <p className="fb-muted">Suggested new leaders: {replacement.leaderSuggestions.map(s => names[s.id] + (s.reasons[0] ? ' (' + s.reasons[0] + ')' : '')).join(', ')}.</p>}</>}
    </details>
    <details className="fb-card" aria-label="Handover notes">
      <summary className="fb-h3">Handover notes · {(battle.notes || []).length || 'none'}</summary>
      {(battle.notes || []).length ? <ul className="fb-rows">{battle.notes.map((n, i) => <li key={i}><small className="fb-muted">{new Date(n.at).toLocaleString('en-NZ')}{n.by ? ' · ' + n.by : ''}</small><p>{n.text}</p></li>)}</ul> : <p className="fb-muted">No handover notes.</p>}
      <div className="fb-inline"><input className="fb-input" aria-label="New handover note" placeholder="Note for the next organiser" value={note} onChange={e => setNote(e.target.value)}/>
        <button type="button" className="fb-btn" disabled={!note.trim()} onClick={() => { commit({...battle, notes: [...(battle.notes || []), {at: new Date().toISOString(), text: note.trim().slice(0, 500)}].slice(-30)}, 'Note added'); setNote(''); }}>Add note</button></div>
    </details>
    <section className="fb-card" aria-label="Battle instructions">
      <div className="fb-row"><h3 className="fb-h3">Battle instructions {readiness.outdated && <span className="fb-badge">Outdated</span>}</h3>
        <Seg small label="Format" value={markdown} onChange={setMarkdown} options={[[true, 'Discord'], [false, 'Plain']]}/></div>
      <details><summary className="fb-h4">Edit role instructions</summary>
        <p className="fb-muted">These words appear in shared instructions. Leave private notes out. Save the strategy to reuse them.</p>
        {['commander','leader','gathering','looting','substitute'].map(role=><label key={role} className="fb-template">{role[0].toUpperCase()+role.slice(1)}
          <textarea key={battle.templates?.[role]||''} className="fb-input" maxLength={320} defaultValue={battle.templates?.[role]||''}
            placeholder="Use standard wording" onBlur={e=>{const templates={...battle.templates}; const text=e.target.value.trim();
              if(text) templates[role]=text; else delete templates[role]; commit({...battle,templates},'Instructions updated');}}/></label>)}
      </details>
      {issues.map(i => <p key={i.text} className="fb-warn">{i.type === 'structured' ? '' : 'Check: '}{i.text}</p>)}
      <ul className="fb-rows">{defs.filter(d => memberCounts[d.id]).map(d => { const text = teamInstructions(slot, d.id, {names, markdown}); return <li key={d.id} className="fb-team-instr">
        <div className="fb-teamrow"><button type="button" className="fb-linkrow" aria-expanded={!!open[d.id]} onClick={() => setOpen(o => ({...o, [d.id]: !o[d.id]}))}>
          <span className="fb-team"><i style={{background: d.colour}}/>{d.name}</span><small className="fb-muted">{slot.teamLeaders?.[d.id] ? 'Leader ' + (names[slot.teamLeaders[d.id]] || '') : 'No leader'} · {memberCounts[d.id]} players</small></button>
          <button type="button" className="fb-btn" onClick={() => copy(text)}>Copy team</button></div>
        {open[d.id] && <pre className="fb-pre">{text}</pre>}</li>; })}</ul>
      {delta && <details open><summary className="fb-h4">Changes since last shared</summary><pre className="fb-pre">{delta}</pre><button type="button" className="fb-btn" onClick={() => copy(delta)}>Copy changes only</button></details>}
      <details><summary className="fb-muted">Preview entire plan · {messageStats(full).characters} characters</summary><pre className="fb-pre">{full}</pre></details>
      <div className="fb-inline"><button type="button" className="fb-btn" onClick={() => commit({...battle, shared: {fingerprint: readiness.fingerprint, at: new Date().toISOString(), snapshot: planSnapshot(slot)}}, 'Recorded as shared. This is your confirmation only.')}>Record as shared</button></div>
      <p className="fb-muted">Copying does not send instructions. After you post them, record them as shared so later changes can be listed.{battle.shared ? ' Last recorded as shared ' + new Date(battle.shared.at).toLocaleString('en-NZ') + (battle.shared.by ? ' by ' + battle.shared.by : '') + '.' : ''}</p>
    </section>
    {legacy}
    <WorkspaceFooter view="review" attention={attention} onGo={onGo} primary={{label: 'Copy battle instructions', onClick: () => copy(full)}}/>
    </div>
  </div>;
}
export {emptyBattle, formatTroopPower};
