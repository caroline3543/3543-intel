import {useEffect, useState} from 'react';
import {BUILDING_BY_ID, PHASES, chronology} from '../../../../src/services/foundryV4/buildings.js';
import {resolveStrategy, suggestedStrategy, STRATEGY_STEPS, strategySteps, teamsConfirmed, confirmTeams, applySuggestedAssignments, moveRow, setOwner, toggleSupport, ignoreBuilding, includeBuilding, setHandover, setGathering, setLooting, confirmMain, setTeamCount,
  teamIdsFor, validateStrategy, HANDOVER_MODES, LOOTING_MODES, ownership} from '../../../../src/services/foundryV4/strategy.js';
import {TEAM_PALETTE} from '../../../../src/services/teamPlanning.js';
import {BattleMap} from './BattleMap.jsx';
import {useRowDrag} from './useRowDrag.js';
import {Chip} from './V4Chrome.jsx';

const pts = n => Number(n).toLocaleString('en-NZ');

export function Warnings({items, onAction}) {
  if (!items.length) return null;
  const list = items.map(item => <div key={item.id} className="fv4-warning" data-level={item.level}>
    <strong>{item.problem}</strong>
    {item.apply ? <button type="button" className="fv4-btn" onClick={item.apply}>{item.action}</button> : <span>{item.action}</span>}
  </div>);
  return <div role="region" aria-label="Warnings">{items.length === 1 ? list : <details className="fv4-details fv4-warnings"><summary><span style={{color:'var(--fv4-warn)'}}>{items.length} things to check</span></summary>{list}</details>}</div>;
}

function PriorityRow({row, index, phase, defs, count, onMove, onOwner, onSupport, onIgnore, drag, notes, showTeam}) {
  const [open, setOpen] = useState(false);
  const item = BUILDING_BY_ID[row.b], team = defs.find(def => def.id === row.team);
  const when = chronology(item);
  return <li className="fv4-prio-row" data-row-index={index} data-fv4-building={row.b} data-dragging={drag?.from === index || undefined} data-over={(drag && drag.over === index && drag.from !== index) || undefined}>
    <span className="fv4-prio-rank" aria-hidden="true">⋮⋮</span>
    <div style={{minWidth:0}}>
      <button type="button" className="fv4-prio-name" aria-expanded={open} onClick={() => setOpen(value => !value)}>
        {item.name}
        <span className="fv4-prio-meta">{pts(item.pointsPerMinute)}/min{notes.map(note => <span key={note}> · {note}</span>)}</span>
      </button>
    </div>
    {showTeam ? <select className="fv4-team-select" data-unassigned={!team || undefined} aria-label={item.name + ' responsible team'} value={team ? row.team : ''} style={team ? {color:team.colour, background:team.colour + '22'} : undefined} onChange={event => onOwner(row.b, event.target.value || null)}>
      {!team && <option value="">Assign team</option>}
      {defs.map(def => <option key={def.id} value={def.id}>{def.name}</option>)}
    </select> : <span/>}
    <button type="button" className="fv4-icon" aria-label={'Move ' + item.name + ' up'} disabled={index === 0} onClick={() => onMove(index, index - 1)}>↑</button>
    <button type="button" className="fv4-icon" aria-label={'Move ' + item.name + ' down'} disabled={index === count - 1} onClick={() => onMove(index, index + 1)}>↓</button>
    {open && <div className="fv4-prio-extra">
      <small className="fv4-prio-facts">{pts(item.pointsPerMinute)} points a minute · {pts(item.firstControlBonus)} bonus for first control{item.phase === 'main' && phase === 'main' ? ' · ' + when.label : ''}</small>
      {showTeam && <small style={{color:'var(--fv4-text2)',width:'100%'}}>Support teams (optional)</small>}
      {showTeam && defs.filter(def => def.id !== row.team).map(def => <button key={def.id} type="button" className="fv4-support-btn" aria-pressed={(row.support || []).includes(def.id)}
        style={(row.support || []).includes(def.id) ? {color:def.colour} : undefined} onClick={() => onSupport(row.b, def.id)}>{def.name}</button>)}
      <button type="button" className="fv4-support-btn" onClick={() => onIgnore(row.b)}>Ignore this building</button>
    </div>}
  </li>;
}

const STEP_COPY = {
  teams:['Teams', 'Choose how many teams you need and check their colours.'],
  rank:['Building priorities', 'Put the buildings in order of importance.'],
  assign:['Assign teams', 'Give each building one responsible team.'],
  main:['Main battle', 'Set who holds what after 15 minutes, and what happens to the Boiler Room.'],
};
export const Status = ({tone, children}) => <span className="fv4-chip fv4-status" data-tone={tone}>{children}</span>;

export function StrategyWorkspace({plan, teamCount, chosenCount, defs, combatants = [], step: requested, onStep, onChange, onResize, onIdentity}) {
  const stored = plan.v4?.strategy || null;
  const steps = strategySteps(stored, teamCount);
  const order = STRATEGY_STEPS.map(([id]) => id);
  const limit = order.indexOf(steps.current === 'done' ? 'main' : steps.current);
  const step = order.includes(requested) && order.indexOf(requested) <= limit ? requested : order[limit];
  const phase = step === 'main' ? 'main' : 'opening';
  // The list shown before anything is saved is a suggested order with no teams. It becomes the strategy only when saved or edited.
  const savedOrder = Boolean(stored?.phases?.opening?.ranked?.length);
  const view = savedOrder ? stored : {...(stored || suggestedStrategy()), phases:{...(stored?.phases || {}), opening:suggestedStrategy().phases.opening}};
  const resolved = resolveStrategy(view, teamCount);
  const teams = teamIdsFor(teamCount);
  const names = Object.fromEntries(defs.map(def => [def.id, def.name])), colours = Object.fromEntries(defs.map(def => [def.id, def.colour]));
  const data = resolved[phase];
  const edit = fn => { const next = fn(view); if (next !== view) { if (!requested) onStep(step); onChange(next); } };
  const drag = useRowDrag({onMove:(from, to) => edit(s => moveRow(s, phase, from, to, teamCount))});
  const assigned = data.ranked.filter(row => row.team && teams.includes(row.team));
  const owners = Object.fromEntries(assigned.map(row => [row.b, row.team]));
  const missing = data.ranked.length - assigned.length;
  const confirmed = teamsConfirmed(stored, teamCount);
  // After the team count changes, rows pointing at removed teams become unassigned (once, idempotent).
  useEffect(() => { if (stored && validateStrategy(stored, teamCount).some(error => /responsible team|support/.test(error))) onChange(setTeamCount(stored, teamCount)); }, [stored, teamCount]); // eslint-disable-line react-hooks/exhaustive-deps
  const notes = id => id === 'boiler' && phase === 'main'
    ? [resolved.handoverNotes.decide ? 'handover decided in battle' : resolved.handoverNotes.defenders ? resolved.handoverNotes.defenders + ' defender' + (resolved.handoverNotes.defenders > 1 ? 's' : '') : ''].filter(Boolean)
    : [];
  const warnings = resolved.warnings.filter(item => item.phase === phase).map(item => item.id === 'no-gathering' && resolved.gathering.proposal
    ? {...item, apply:() => edit(s => setGathering(s, {team:resolved.gathering.proposal, approved:true}, teamCount)), action:'Approve ' + names[resolved.gathering.proposal] + ' as gathering team'} : item);
  const done = id => steps.done[id];
  const [title, intro] = STEP_COPY[step];

  return <section aria-label="Strategy" data-fv4-strategy data-fv4-step={step}>
    <nav className="fv4-steps" aria-label="Strategy steps">{STRATEGY_STEPS.map(([id, label], index) => {
      const locked = index > limit;
      return <button key={id} type="button" className="fv4-step" aria-current={id === step ? 'step' : undefined} data-done={done(id) || undefined} disabled={locked} aria-disabled={locked || undefined}
        onClick={() => onStep(id)}><i aria-hidden="true">{done(id) ? '✓' : index + 1}</i><span>{label}</span></button>;
    })}</nav>
    <h2>{title}</h2>
    <p className="fv4-sub">{intro}</p>

    {step === 'teams' && <div data-fv4-teams-step>
      <p className="fv4-status-line">{confirmed ? <Status tone="ok">Confirmed</Status> : chosenCount ? <Status tone="suggested">Suggested · not confirmed</Status> : <Status>Not chosen yet</Status>}</p>
      <div className="fv4-seg" role="radiogroup" aria-label="Number of teams">{[2, 3, 4, 5, 6].map(count =>
        <button key={count} type="button" role="radio" aria-checked={chosenCount === count} data-tentative={(!confirmed && chosenCount === count) || undefined} onClick={() => onResize(count)}>{count}</button>)}</div>
      {chosenCount ? <>
        <p className="fv4-sub">{confirmed ? 'Team colours' : stored?.teamsConfirmed ? 'The number of teams changed. Check the colours and confirm again.' : 'Suggested colours. Change any of them, then confirm.'}</p>
        <div className="fv4-team-edit">{defs.map(def => <div key={def.id} className="fv4-field"><span style={{color:def.colour}}>{def.name}</span>
          <input type="text" aria-label={def.id + ' team name'} defaultValue={def.name} maxLength={40} onBlur={event => { if (event.target.value.trim() && event.target.value.trim() !== def.name) onIdentity(def.id, {name:event.target.value}); }}/>
          <div className="fv4-swatches" role="group" aria-label={def.name + ' colour'}>{TEAM_PALETTE.filter((_, i) => i % 2 === 0).map(colour => <button key={colour} type="button" className="fv4-swatch" aria-label={'Colour ' + colour} aria-pressed={def.colour.toUpperCase() === colour} onClick={() => onIdentity(def.id, {colour})}><i style={{background:colour}}/></button>)}</div></div>)}</div>
        <button type="button" className="fv4-btn" data-fv4-confirm-teams disabled={confirmed} onClick={() => { onChange(confirmTeams(stored, teamCount)); onStep(null); }}>{confirmed ? 'Teams confirmed' : 'Confirm teams'}</button>
      </> : <p className="fv4-sub">Nothing is chosen yet, so no colours are shown.</p>}
    </div>}

    {(step === 'rank' || step === 'assign' || step === 'main') && <>
      <p className="fv4-status-line">
        {step === 'rank' && (savedOrder ? <Status tone="ok">Saved</Status> : <Status tone="suggested">Suggested order · not saved</Status>)}
        {step !== 'rank' && (missing ? <Status>{missing} without a team</Status> : data.ranked.length ? <Status tone="ok">All assigned</Status> : null)}
      </p>
      <Warnings items={step === 'main' ? warnings : []}/>
      {data.ranked.length === 0 && <p className="fv4-sub">No buildings are ranked. Add one from the ignored list.</p>}
      <ol className="fv4-prio" ref={drag.ref} aria-label={PHASES[phase].short + ' priorities'} data-suggested={!savedOrder || undefined}>
        {data.groups.map(group => <li key={'g' + group.rank} className="fv4-prio-group" data-equal={group.equal || undefined}>
          <p className="fv4-prio-head"><span>Priority {group.rank}</span>{group.equal && <span className="fv4-chip">Equal priority</span>}</p>
          <ol>{group.items.map(row => <PriorityRow key={row.b} row={row} index={row.index} count={data.ranked.length} phase={phase} defs={defs} drag={drag.dragging} showTeam={step !== 'rank'}
            notes={notes(row.b)} onMove={(from, to) => edit(s => moveRow(s, phase, from, to, teamCount))} onOwner={(b, team) => edit(s => setOwner(s, phase, b, team, teamCount))}
            onSupport={(b, team) => edit(s => toggleSupport(s, phase, b, team, teamCount))} onIgnore={b => edit(s => ignoreBuilding(s, phase, b, teamCount))}/>)}</ol>
        </li>)}
      </ol>
      {step === 'rank' && !savedOrder && <button type="button" className="fv4-btn" data-fv4-save-order onClick={() => { onChange(view); onStep(null); }}>Save this order</button>}
      {step !== 'rank' && missing > 0 && <button type="button" className="fv4-btn" data-fv4-apply-suggested onClick={() => edit(s => applySuggestedAssignments(s, phase, teamCount))}>Apply suggested teams</button>}
      {data.ignored.length > 0 && <details className="fv4-details"><summary><span>Ignored buildings · {data.ignored.length}</span></summary>
        <ul className="fv4-prio fv4-ignored" aria-label="Ignored buildings">{data.ignored.map(id => <li key={id}>
          <div style={{flex:1}}>{BUILDING_BY_ID[id].name}</div>
          <button type="button" className="fv4-support-btn" aria-label={'Add ' + BUILDING_BY_ID[id].name + ' to the ranking'} onClick={() => edit(s => includeBuilding(s, phase, id, null, teamCount))}>Add</button></li>)}</ul></details>}
      {step !== 'rank' && <BattleMap owners={owners} ranked={data.ranked.map(row => row.b)} colours={colours} names={names} active={teams.filter(team => Object.values(owners).includes(team))} phase={phase}/>}
    </>}

    {step === 'main' && <>
      <p className="fv4-sub">{PHASES.main.note}</p>
      <label className="fv4-field">Gathering team size<input type="number" min="1" max="30" inputMode="numeric" aria-label="Gathering team size" value={resolved.gathering.size}
        onChange={event => { const size = Math.round(Number(event.target.value)); if (size >= 1 && size <= 30) edit(s => setGathering(s, {size}, teamCount)); }}/></label>
      <p className="fv4-sub">Gatherers collect resources instead of fighting.</p>
      <details className="fv4-details" open data-fv4-handover><summary><span>Boiler Room handover</span></summary>
        <div className="fv4-details-body">
          {!resolved.opening.ranked.some(row => row.b === 'boiler') ? <p className="fv4-sub">The Boiler Room is ignored, so there is no handover.</p> : <>
            <p className="fv4-sub">{names[resolved.gathering.team]} holds the Boiler Room first, then gathers with the same players.</p>
            <label className="fv4-field">After 15 minutes<select aria-label="Boiler Room handover" value={resolved.handover.mode} onChange={event => edit(s => setHandover(s, {mode:event.target.value, ...(event.target.value === 'transfer' ? {to:teams.find(t => t !== resolved.gathering.team)} : {}), ...(event.target.value === 'defenders' ? {defenders:1} : {})}, teamCount))}>
              {HANDOVER_MODES.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
            {resolved.handover.mode === 'transfer' && <label className="fv4-field">Receiving team<select aria-label="Receiving team" value={resolved.handover.to || ''} onChange={event => edit(s => setHandover(s, {mode:'transfer', to:event.target.value}, teamCount))}>
              {teams.filter(team => team !== resolved.gathering.team).map(team => <option key={team} value={team}>{names[team]}</option>)}</select></label>}
            {resolved.handover.mode === 'defenders' && <label className="fv4-field">Defenders left at the Boiler Room<input type="number" min="1" max={Math.max(1, resolved.gathering.size - 1)} inputMode="numeric" aria-label="Defenders" value={resolved.handoverNotes.defenders || 1}
              onChange={event => edit(s => setHandover(s, {mode:'defenders', defenders:Math.max(1, Math.round(Number(event.target.value)) || 1)}, teamCount))}/></label>}
          </>}
        </div></details>
      <details className="fv4-details"><summary><span>Looting · {LOOTING_MODES.find(([id]) => id === resolved.looting.mode)?.[1]}</span></summary>
        <div className="fv4-details-body">
          <p className="fv4-sub">Looting does not need its own team. Pick who loots, or decide in battle.</p>
          <label className="fv4-field">Who loots<select aria-label="Looting" value={resolved.looting.mode} onChange={event => edit(s => setLooting(s, {mode:event.target.value, teams:[], players:[]}, teamCount))}>
            {LOOTING_MODES.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
          {resolved.looting.mode === 'teams' && <div className="fv4-swatches" role="group" aria-label="Looting teams">{defs.map(def => <button key={def.id} type="button" className="fv4-support-btn" aria-pressed={resolved.looting.teams.includes(def.id)}
            onClick={() => edit(s => setLooting(s, {mode:'teams', teams:resolved.looting.teams.includes(def.id) ? resolved.looting.teams.filter(t => t !== def.id) : [...resolved.looting.teams, def.id]}, teamCount))}>{def.name}</button>)}</div>}
          {resolved.looting.mode === 'individuals' && <div role="group" aria-label="Looting players" style={{maxHeight:260,overflowY:'auto'}}>{combatants.map(player => <label key={player.id} className="fv4-row" style={{cursor:'pointer'}}>
            <input type="checkbox" checked={resolved.looting.players.includes(player.id)} onChange={() => edit(s => setLooting(s, {mode:'individuals', players:resolved.looting.players.includes(player.id) ? resolved.looting.players.filter(id => id !== player.id) : [...resolved.looting.players, player.id]}, teamCount))}/>
            <span className="fv4-row-main">{player.name}</span></label>)}</div>}
        </div></details>
      <div style={{margin:'14px 0 0'}}><button type="button" className="fv4-btn" data-fv4-confirm-main style={{width:'100%'}} disabled={resolved.mainConfirmed} onClick={() => edit(s => confirmMain(s, teamCount))}>{resolved.mainConfirmed ? 'Main battle plan confirmed' : 'Confirm main battle plan'}</button></div>
    </>}
  </section>;
}
