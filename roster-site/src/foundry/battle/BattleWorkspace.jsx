// Foundry programme R06–R15: Strategy, Plan and Review workspaces over the one shared battle plan.
// Every edit is a guarded field patch (merge-safe); Undo is a guarded inverse patch and never overwrites a newer
// shared edit by another organiser.
import {useMemo, useState, useEffect} from 'react';
import {BUILDINGS, BUILDING, PHASES, WORKSHOPS, theoreticalPoints, openRate} from '../../../../src/services/foundry/battlefield.js';
import {battleOf, emptyBattle, applyPreset, resolve, byTeam, strategyWarnings, coverage, suggestResponsibilities, preserveIntentional, PRESETS, ROLES, STATES,
  strategyForLibrary, strategyCompatibility, applyStrategy, priorityRank, META_ROLE} from '../../../../src/services/foundry/strategy.js';
import {timeline} from '../../../../src/services/foundry/plan.js';
import {teamInstructions, fullPlan, changeOnly, planSnapshot, contradictions, messageStats} from '../../../../src/services/foundry/instructions.js';
import {applyBattlePatches, diffPatches, invertPatches} from '../../../../src/services/foundry/battleOps.js';
import {teamIntelligence, replacementOptions} from '../../../../src/services/foundry/intelligence.js';
import {formatTroopPower} from '../../../../src/services/troopPower.js';
import {copyPlannerText} from '../../planner/copyPlannerText.js';
import {alternatives} from '../../../../src/services/foundry/solver.js';
import {constraintContext} from '../../../../src/services/foundry/constraints.js';
import {BattleMap} from './BattleMap.jsx';
import {Timeline} from './Timeline.jsx';
import './battle.css';

const opId = () => 'b-' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
const undoStacks = new Map();
const STRENGTH = [[1.3, 'Stronger'], [1, 'Similar'], [0.6, 'Lighter']];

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
function Layout({aside, children, label, asideLabel = 'Map'}) {
  const [open,setOpen] = useState(() => typeof window === 'undefined' || window.innerWidth >= 768);
  useEffect(()=>{
    const wide=window.matchMedia('(min-width:768px)');
    const resize=()=>setOpen(wide.matches);
    wide.addEventListener('change',resize);
    return ()=>wide.removeEventListener('change',resize);
  },[]);
  return <div className="fb-layout" aria-label={label}><details className="fb-aside" open={open} onToggle={e=>setOpen(e.currentTarget.open)}><summary className="fb-aside-sum">{asideLabel}</summary>{aside}</details><div className="fb-main">{children}</div></div>;
}
function PhasePicker({value, onChange}) {
  return <Seg small label="Phase" value={value} onChange={onChange} options={PHASES.map(p => [p.id, p.start + '–' + p.end])}/>;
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
export function StrategyView({slot, defs, teamIds, edits, onTeamOp, library, onStrategy, notify, archives = [], onOpenTeams}) {
  const {battle, commit} = edits;
  const [phase, setPhase] = useState('opening'), [calc, setCalc] = useState({building: 'imperial', start: 0, end: 30, first: false});
  const [reuse, setReuse] = useState(false), [name, setName] = useState(''), [selected, setSelected] = useState(null);
  const resolved = useMemo(() => resolve(battle, teamIds), [battle, teamIds]);
  const advanced = battle.mode === 'advanced';
  const groups = battle.priorities?.length ? battle.priorities : [BUILDINGS.map(b => b.id)];
  const setGroupOf = (id, index) => {
    const without = groups.map(g => g.filter(x => x !== id));
    if (index >= without.length) without.push([id]); else without[index] = [...without[index], id];
    commit({...battle, preset: battle.preset || 'custom', priorities: without.filter(g => g.length)}, 'Priority changed');
  };
  // Roles are stored once, on the team identity (teamMeta.role), through the deployed setup operation.
  const setRole = (team, role) => onTeamOp({type: 'setup', items: defs.map(d => ({id: d.id, name: d.name, colour: d.colour, role: META_ROLE[d.id === team ? role : battle.roles?.[d.id] || 'building']}))});
  const points = theoreticalPoints(calc.building, {start: Number(calc.start), end: Number(calc.end), includeFirst: calc.first});
  return <Layout label="Strategy" aside={<>
    <div className="fb-row"><h3 className="fb-h3">Battlefield</h3><PhasePicker value={phase} onChange={setPhase}/></div>
    <BattleMap resolved={resolved} defs={defs} phase={phase} mode="points" selected={selected} onSelect={setSelected}/>
    {selected && <p className="fb-muted" role="status"><b>{BUILDING[selected].name}</b> · {BUILDING[selected].perMinute} points/min · first occupation {BUILDING[selected].first} · opens at {BUILDING[selected].open} min · priority group {priorityRank(battle, selected) + 1}</p>}
    <p className="fb-muted">Open buildings earn {openRate(0).toLocaleString('en-NZ')} points/min at the start and {openRate(15).toLocaleString('en-NZ')} from 15 minutes. Weapon Workshops open at 30 minutes; their locations and scoring are not verified.</p>
  </>}>
    <header><h2 className="fb-h2">Strategy</h2><p className="fb-muted">Decide what your teams should focus on.</p></header>
    <section className="fb-card">
      <h3 className="fb-h3">Planning style</h3>
      <Seg label="Planning style" value={battle.mode} onChange={mode => commit({...battle, mode}, mode === 'advanced' ? 'Advanced planning' : 'Simple planning')} options={[['simple', 'Simple · recommended'], ['advanced', 'Advanced']]}/>
      <p className="fb-muted">{advanced ? 'Plan building coverage and responsibilities throughout the battle.' : 'Prepare teams and essential battle instructions.'} You can change your planning style later without losing your work.</p>
      <div className="fb-row"><span className="fb-muted">Assistance</span><Seg small label="Assistance" value={battle.assist} onChange={assist => commit({...battle, assist}, assist === 'guided' ? 'Guidance on' : 'Compact view')} options={[['guided', 'Guided'], ['compact', 'Compact']]}/></div>
    </section>
    <section className="fb-card">
      <h3 className="fb-h3">Starting point <small className="fb-muted">optional · editable</small></h3>
      <div className="fb-list" role="radiogroup" aria-label="Starting point">{Object.entries(PRESETS).map(([id, p]) =>
        <button key={id} type="button" role="radio" aria-checked={battle.preset === id} className="fb-option" onClick={() => commit(applyPreset(battle, id, teamIds), p.label + ' applied')}>
          <b>{p.label}</b><small>{p.description}</small></button>)}</div>
    </section>
    <section className="fb-card">
      <h3 className="fb-h3">Team setup</h3>
      <div className="fb-row"><label className="fb-muted" htmlFor="fb-count">Teams</label>
        <select id="fb-count" className="fb-select" value={teamIds.length} onChange={e => onTeamOp({type: 'resize', count: Number(e.target.value)})}>{[2, 3, 4, 5, 6].map(n => <option key={n}>{n}</option>)}</select></div>
      <ul className="fb-rows">{defs.map(d => <li key={d.id} className="fb-teamrow">
        <span className="fb-team"><i style={{background: d.colour}}/>{d.name}</span>
        {advanced || battle.roles?.[d.id] ? <select className="fb-select" aria-label={'Role for ' + d.name} value={battle.roles?.[d.id] || 'building'} onChange={e => setRole(d.id, e.target.value)}>
          {Object.entries(ROLES).map(([id, l]) => <option key={id} value={id}>{l}</option>)}</select> : <span className="fb-muted">Building defence</span>}
        <Seg small label={'Strength for ' + d.name} value={STRENGTH.find(([v]) => v === (battle.strength?.[d.id] ?? 1))?.[0] ?? 'custom'} onChange={v => commit({...battle, strength: {...battle.strength, [d.id]: v === 1 ? undefined : v}}, d.name + ' strength updated')} options={STRENGTH.map(([v, l]) => [v, l])}/>
        {advanced && <label className="fb-inline-field">% <input className="fb-input fb-num" type="number" min="20" max="300" step="5" aria-label={'Relative strength percentage for ' + d.name} value={Math.round((battle.strength?.[d.id] ?? 1) * 100)} onChange={e => commit({...battle, strength: {...battle.strength, [d.id]: Math.max(0.2, Number(e.target.value) / 100)}}, d.name + ' strength updated', {undoable: false})}/></label>}
      </li>)}</ul>
      {!advanced && !teamIds.some(t => battle.roles?.[t]) && <div className="fb-inline"><button type="button" className="fb-link" onClick={() => setRole(teamIds.at(-1), 'gathering')}>Add a gathering team</button>
        <button type="button" className="fb-link" onClick={() => setRole(teamIds.at(-1), 'looting')}>Add a looting team</button></div>}
      <p className="fb-muted">Strength is relative to a standard building team (Similar = 100%). Gathering and looting teams are optional; team names never decide roles.</p>
      <p className="fb-muted">Exact player counts for selected teams, team names, colours and saved team setups are in <button type="button" className="fb-link" onClick={onOpenTeams}>Teams · Balance settings</button>. Teams you leave blank are filled automatically.</p>
    </section>
    <section className="fb-card">
      <h3 className="fb-h3">Building priorities</h3>
      <p className="fb-muted">Buildings in the same group have equal priority. Points and benefits are considered separately from geography.</p>
      <ol className="fb-groups">{groups.map((g, i) => <li key={i}><span className="fb-muted">Group {i + 1}{g.length > 1 ? ' · equal priority' : ''}</span>
        <ul className="fb-rows">{g.map(id => <li key={id} className="fb-buildrow"><span>{BUILDING[id].name}</span><small className="fb-muted">{BUILDING[id].perMinute}/min{BUILDING[id].open ? ' · opens ' + BUILDING[id].open + ' min' : ''}</small>
          <select className="fb-select" aria-label={'Priority group for ' + BUILDING[id].name} value={i} onChange={e => setGroupOf(id, Number(e.target.value))}>
            {groups.map((_, j) => <option key={j} value={j}>Group {j + 1}</option>)}<option value={groups.length}>New group</option></select></li>)}</ul></li>)}</ol>
    </section>
    {advanced && <details className="fb-card"><summary className="fb-h3">Theoretical points calculator</summary>
      <p className="fb-muted">Uninterrupted control only. It does not predict gathering, looting or opponents.</p>
      <div className="fb-inline">
        <select className="fb-select" aria-label="Building" value={calc.building} onChange={e => setCalc({...calc, building: e.target.value})}>{BUILDINGS.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
        <label className="fb-inline-field">From <input className="fb-input fb-num" type="number" min="0" max="60" value={calc.start} onChange={e => setCalc({...calc, start: e.target.value})}/></label>
        <label className="fb-inline-field">To <input className="fb-input fb-num" type="number" min="0" max="60" value={calc.end} onChange={e => setCalc({...calc, end: e.target.value})}/></label>
        <label className="fb-check"><input type="checkbox" checked={calc.first} onChange={e => setCalc({...calc, first: e.target.checked})}/> Include first occupation</label>
      </div>
      {points && <p className="fb-num" role="status">{points.minutes} min × {points.perMinute}/min{calc.first && points.minutes ? ' + ' + points.first : ''} = <b>{points.points.toLocaleString('en-NZ')}</b> points{points.minutes < Number(calc.end) - Number(calc.start) ? ' (clamped to when the building is open)' : ''}</p>}
    </details>}
    <section className="fb-card">
      <div className="fb-row"><h3 className="fb-h3">Reuse strategy</h3><button type="button" className="fb-btn" aria-expanded={reuse} onClick={() => setReuse(v => !v)}>{reuse ? 'Close' : 'Saved strategies and previous battles'}</button></div>
      {reuse && <ReuseSheet battle={battle} teamIds={teamIds} library={library} archives={archives} commit={commit} onStrategy={onStrategy}/>}
      <div className="fb-inline"><input className="fb-input" aria-label="Strategy name" placeholder="Strategy name" value={name} onChange={e => setName(e.target.value)}/>
        <button type="button" className="fb-btn" disabled={!name.trim() || !slot.battle} onClick={() => { if (onStrategy({type: 'save', itemId: opId(), item: {...strategyForLibrary(battle, name), at: new Date().toISOString()}})) setName(''); }}>Save strategy</button></div>
      <p className="fb-muted">Saved strategies keep priorities, roles, phases and intentional omissions. They never include registrations, troop power or locks.</p>
    </section>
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
export function PlanView({slot, defs, teamIds, edits, names, memberCounts, notify}) {
  const {battle, commit} = edits;
  const [phase, setPhase] = useState('opening'), [view, setView] = useState('team'), [selected, setSelected] = useState(null), [filter, setFilter] = useState('all'), [list, setList] = useState('building');
  const resolved = useMemo(() => resolve(battle, teamIds), [battle, teamIds]);
  const tl = useMemo(() => timeline(slot, teamIds), [slot, teamIds]);
  const warnings = strategyWarnings(battle, teamIds, {teamNames: Object.fromEntries(defs.map(d => [d.id, d.name]))});
  const name = Object.fromEntries(defs.map(d => [d.id, d.name]));
  const setState = (bid, p, value) => {
    const row = value.startsWith('team:') ? {state: 'assigned', team: value.slice(5)} : {state: value};
    commit({...battle, responsibilities: {...battle.responsibilities, [p]: {...battle.responsibilities?.[p], [bid]: row}}}, BUILDING[bid].short + ': ' + (row.team ? name[row.team] : STATES[row.state]));
  };
  const value = row => row?.state === 'assigned' ? 'team:' + row.team : row?.state || 'unassigned';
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
    <header className="fb-row"><div><h2 className="fb-h2">Plan</h2><p className="fb-muted">Confirm what each team should do during battle.</p></div>
      <button type="button" className="fb-btn" onClick={() => setProposal({source:JSON.stringify([battle,teamIds]), next:{...battle,responsibilities:preserveIntentional(battle.responsibilities,suggestResponsibilities(battle,teamIds))}})}>Suggest responsibilities</button></header>
    {preview && <section className="fb-card" aria-label="Suggested changes"><h3 className="fb-h3">Suggested changes</h3>
      <p className="fb-muted">Dashed circles show the suggestion. Your timeline stays unchanged until you apply it.</p>
      {PHASES.map(p=>{const changed=BUILDINGS.filter(b=>value(resolved[p.id][b.id])!==value(draftMap[p.id][b.id]));
        return <div key={p.id}><b>{p.label}</b>{changed.length?changed.map(b=>{
          const row=draftMap[p.id][b.id];
          return <p key={b.id}>{b.name} → {name[row.team]||STATES[row.state]}</p>;
        }):' · No changes'}</div>})}
      <div className="fb-row"><button className="fb-btn" type="button" onClick={()=>setProposal(null)}>Cancel</button>
      <button className="fb-btn fb-primary" type="button" onClick={()=>{commit(preview,'Suggested responsibilities applied');setProposal(null)}}>Apply changes</button></div>
    </section>}
    {warnings.filter(w => !w.acknowledged).length > 0 && <section className="fb-card" aria-label="Warnings">
      {warnings.filter(w => !w.acknowledged).map(w => <div key={w.key} className="fb-warning" data-severity={w.severity}><span>{w.text}</span>
        {w.severity==='review' ? <button type="button" className="fb-btn" onClick={()=>inspectBuilding(w.buildings[0],w.phase||'opening')}>Review</button> :
        <button type="button" className="fb-btn" onClick={() => commit({...battle, acknowledged: {...battle.acknowledged, [w.key]: w.fingerprint}}, 'Warning acknowledged', {undoable: true})}>Got it</button>}</div>)}
    </section>}
    <Timeline tl={tl} defs={defs} view={view} onView={setView} selected={selected} onSelect={(id,block) => inspectBuilding(id,PHASES.find(p=>p.start===block.start)?.id)} filter={filter} onFilter={setFilter} memberCounts={memberCounts}
      onDrop={(block, team) => { const p = PHASES.find(x => x.start === block.start) || PHASES[0]; setState(block.building, p.id, 'team:' + team); }}/>
    <section className="fb-card">
      <div className="fb-row"><h3 className="fb-h3">Responsibilities · {ph.start}–{ph.end} min</h3><Seg small label="List by" value={list} onChange={setList} options={[['building', 'By building'], ['team', 'By team']]}/></div>
      <PhasePicker value={phase} onChange={setPhase}/>
      {list === 'building' ? <>
        {phase !== 'opening' && <h4 className="fb-h4">Changes at {ph.start} min</h4>}
        <ul className="fb-rows">{(phase === 'opening' ? rows : changed).map(b => <Row key={b.id} b={b}/>)}</ul>
        {phase !== 'opening' && !changed.length && <p className="fb-muted">No changes at {ph.start} minutes.</p>}
        {phase !== 'opening' && unchanged.length > 0 && <details><summary className="fb-muted">Unchanged · {unchanged.length}</summary><ul className="fb-rows">{unchanged.map(b => <Row key={b.id} b={b}/>)}</ul></details>}
      </> : <ul className="fb-rows">{defs.map(d => { const row = T[d.id][PHASES.indexOf(ph)]; return <li key={d.id} className="fb-teamrow">
        <span className="fb-team"><i style={{background: d.colour}}/>{d.name}</span>
        <span>{row.gathering && row.gatherScope !== 'players' ? 'Gather at ' + WORKSHOPS.name : row.buildings.map(b => BUILDING[b].short).join(', ') || (battle.roles?.[d.id] ? ROLES[battle.roles[d.id]] : 'No buildings')}</span></li>; })}</ul>}
    </section>
    <section className="fb-card" aria-label="Gathering after 30 minutes">
      <h3 className="fb-h3">After 30 minutes</h3>
      <div className="fb-row"><label className="fb-muted" htmlFor="fb-gather">Team that gathers</label>
        <select id="fb-gather" className="fb-select" value={gather?.team || ''} onChange={e => commit({...battle, gather: e.target.value ? {team: e.target.value, scope: gather?.scope || 'team', players: [], handover: {}} : null}, e.target.value ? name[e.target.value] + ' gathers after 30 minutes' : 'No gathering team')}>
          <option value="">No team gathers</option>{defs.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}</select></div>
      {gather && <>
        {battle.mode === 'advanced' && <Seg small label="Who gathers" value={gather.scope} onChange={scope => commit({...battle, gather: {...gather, scope}}, scope === 'team' ? 'Whole team gathers' : 'Selected players gather')} options={[['team', 'Whole team'], ['players', 'Selected players']]}/>}
        {gather.scope === 'players' && <fieldset className="fb-picker"><legend>Gather at 30 minutes</legend>
          <p className="fb-muted">Other team members keep their buildings. Choose at least one player.</p>
          {Object.keys(slot.teams||{}).filter(id=>slot.teams[id]===gather.team && slot.registrations?.[id]==='join').map(id=>
            <label className="fb-row" key={id}><input type="checkbox" checked={gather.players?.includes(id)||false} onChange={e=>{
              const current=(gather.players||[]).filter(x=>slot.teams[x]===gather.team && x!==id);
              commit({...battle,gather:{...gather,players:e.target.checked?[...current,id]:current}},'Gathering players updated');
            }}/>{names[id]||id}</label>)}
          {!memberCounts[gather.team] && <p>Add players to this team first.</p>}
          {!!gather.players?.length && <button type="button" className="fb-link" onClick={()=>commit({...battle,gather:{...gather,players:[]}},'Selection cleared')}>Clear selection</button>}
        </fieldset>}}
        {gather.scope !== 'players' && holdsAt30.map(b => <label key={b.id} className="fb-buildrow"><span>{b.name} handover</span>
          <select className="fb-select" value={gather.handover?.[b.id] || ''} onChange={e => commit({...battle, gather: {...gather, handover: {...gather.handover, [b.id]: e.target.value || undefined}}}, b.short + ' handover updated')}>
            <option value="">Needs review</option>{defs.filter(d => d.id !== gather.team).map(d => <option key={d.id} value={'team:' + d.id}>Hand over to {d.name}</option>)}
            <option value="undefended">Leave undefended</option><option value="decide">Decide in battle</option></select></label>)}
        <p className="fb-muted">Decide in battle is not a confirmed handover or a required wait. Nothing asks players to confirm unless you write it in the instructions.</p>
      </>}
    </section>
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
  return <details><summary className="fb-h4">Compare possible teams</summary>
    <p className="fb-muted">Try up to three different allocations with the same players, leaders and locks. Your plan stays unchanged.</p>
    <button type="button" className="fb-btn" onClick={compare}>Compare teams</button>
    {results?.length===0 && <p role="status">No comparison available. Check registrations and team rules.</p>}
    {results?.map(({label,result,facts})=><details key={label}><summary>{label} · {facts.moved} moves</summary>
      <p>Power gap {facts.spread?.toLocaleString('en-NZ')} {result.metrics.provisional?'(provisional)':''} · {facts.languageIsolated} without a recorded language match · {facts.splitPreferred} preferred pairs split</p>
      {defs.map(d=><p key={d.id}><b>{d.name}</b> · {Object.keys(result.teams).filter(id=>result.teams[id]===d.id).map(id=>names[id]||id).join(', ')||'No players'}</p>)}
    </details>)}
  </details>;
}

// --- Review ------------------------------------------------------------------------------------------------------
export function ReviewView({slot, defs, teamIds, edits, names, readiness, entries, prefs, traits, title, alliance, legion, kind, onGo, onReplace, notify, legacy, memberCounts}) {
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
  return <Layout label="Review" asideLabel="Readiness and map" aside={<>
    <h3 className="fb-h3">Readiness</h3>
    <ul className="fb-checklist">{readiness.items.map(i => <li key={i.id} data-blocking={i.blocking || undefined}><span>{i.text}</span><button type="button" className="fb-link" onClick={() => onGo(i.stage, i)}>{i.action}</button></li>)}
      {!readiness.items.length && <li><span>No outstanding decisions.</span></li>}</ul>
    {readiness.incomplete && <p className="fb-warn">Roster incomplete: {readiness.combatants} of 30 combatants. The plan is not marked ready.</p>}
    <PhasePicker value={mapPhase} onChange={setMapPhase}/>
    <BattleMap resolved={resolved} defs={defs} phase={mapPhase} gathering={battle.gather} mode="combined" exportTitle={[alliance,title,"Legion "+legion,slot.date,slot.time&&slot.time+" UTC"].filter(Boolean).join(" · ")}/>
    <p className="fb-muted fb-num">Theoretical uninterrupted coverage: {cov.map(c => c.coveredRate.toLocaleString('en-NZ') + ' of ' + c.openRate.toLocaleString('en-NZ') + '/min').join(' · ')}</p>
  </>}>
    <header><h2 className="fb-h2">Review</h2><p className="fb-muted">Check outstanding decisions and prepare instructions.</p></header>
    <Timeline tl={tl} defs={defs} view={view} onView={setView} readOnly memberCounts={memberCounts}/>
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
      <div className="fb-inline"><button type="button" className="fb-btn fb-primary" onClick={() => copy(full)}>Copy entire plan</button>
        <button type="button" className="fb-btn" onClick={() => commit({...battle, shared: {fingerprint: readiness.fingerprint, at: new Date().toISOString(), snapshot: planSnapshot(slot)}}, 'Marked as shared')}>Mark as shared</button></div>
      <p className="fb-muted">Copying does not send anything. Mark as shared after you post the instructions, so later changes can be listed.{battle.shared ? ' Last marked as shared ' + new Date(battle.shared.at).toLocaleString('en-NZ') + (battle.shared.by ? ' by ' + battle.shared.by : '') + '.' : ''}</p>
    </section>
    <section className="fb-card" aria-label="Command overview">
      <h3 className="fb-h3">Command overview</h3>
      <CompareTeams key={JSON.stringify([slot.teamRevision,slot.registrations,slot.battle?.strength,prefs.rules,prefs.pairs,entries.map(p=>[p.id,p.power,p.languages])])} {...{slot,entries,prefs,teamIds,names,defs}}/>
      <ul className="fb-rows">{defs.filter(d => intel[d.id]).map(d => { const x = intel[d.id]; return <li key={d.id} className="fb-teamrow fb-wrap">
        <span className="fb-team"><i style={{background: d.colour}}/>{d.name}</span>
        <small>{x.dependency.share == null ? 'Strength: unknown' : 'Strongest player holds ' + Math.round(x.dependency.share * 100) + '% of recorded power' + (x.dependency.provisional ? ' (provisional)' : '')}</small>
        <small>{({direct: 'Leader shares a language with everyone', bridge: 'Leader reaches some players through a multilingual teammate', gap: 'Leader shares no recorded language with some players', unknown: 'Leader languages unknown', none: 'No leader chosen'})[x.language.kind]}</small>
        {x.backups[0] && <small>Backup leader: {names[x.backups[0].id]}{x.backups[0].reasons.length ? ' · ' + x.backups[0].reasons.join(', ') : ''}</small>}</li>; })}</ul>
      <p className="fb-muted">Facts from recorded data only. Private organiser information is never exported.</p>
    </section>
    <section className="fb-card" aria-label="Last-minute change">
      <h3 className="fb-h3">Last-minute change</h3>
      <label className="fb-buildrow"><span>Player who can’t attend</span><select className="fb-select" value={leaving} onChange={e => setLeaving(e.target.value)}><option value="">Choose a player</option>
        {combatants.map(id => <option key={id} value={id}>{names[id] || id}</option>)}</select></label>
      {replacement && <><p className="fb-muted">Only {defs.find(d => d.id === replacement.team)?.name || 'their'} team changes. Other teams stay as they are.{replacement.wasLeader ? ' This player leads the team, so choose a new leader after replacing.' : ''}</p>
        {replacement.options.length ? <ul className="fb-rows">{replacement.options.map(o => <li key={o.id} className="fb-teamrow fb-wrap"><b>{names[o.id] || o.id}</b><small>{o.reasons.join(' · ')}</small>
          <button type="button" className="fb-btn fb-primary" disabled={!o.ok} title={o.reason || undefined} onClick={() => { onReplace(leaving, o, replacement); setLeaving(''); }}>{o.ok ? 'Replace' : o.reason}</button></li>)}</ul> : <p className="fb-muted">No registered substitutes available.</p>}
        {replacement.leaderSuggestions.length > 0 && <p className="fb-muted">Suggested new leaders: {replacement.leaderSuggestions.map(s => names[s.id] + (s.reasons[0] ? ' (' + s.reasons[0] + ')' : '')).join(', ')}.</p>}</>}
    </section>
    <section className="fb-card" aria-label="Handover notes">
      <h3 className="fb-h3">Handover notes</h3>
      {(battle.notes || []).length ? <ul className="fb-rows">{battle.notes.map((n, i) => <li key={i}><small className="fb-muted">{new Date(n.at).toLocaleString('en-NZ')}{n.by ? ' · ' + n.by : ''}</small><p>{n.text}</p></li>)}</ul> : <p className="fb-muted">No handover notes.</p>}
      <div className="fb-inline"><input className="fb-input" aria-label="New handover note" placeholder="Note for the next organiser" value={note} onChange={e => setNote(e.target.value)}/>
        <button type="button" className="fb-btn" disabled={!note.trim()} onClick={() => { commit({...battle, notes: [...(battle.notes || []), {at: new Date().toISOString(), text: note.trim().slice(0, 500)}].slice(-30)}, 'Note added'); setNote(''); }}>Add note</button></div>
    </section>
    {legacy}
  </Layout>;
}
export {emptyBattle, formatTroopPower};
