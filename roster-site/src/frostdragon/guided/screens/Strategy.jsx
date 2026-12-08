import { useState } from 'react'
import { usePlan } from '../context.js'
import { Page } from '../ui.jsx'
import { OBJECTIVE_CATALOG, objectiveImpact } from '../plan.js'

const PRESETS = [['capital', 'Capital only'], ['both', 'Capital + spires'], ['spires', 'Spires only'], ['points', 'Personal points']]
const PRESET_ON = { capital: ['capital'], both: ['capital', 'spire-1', 'spire-2', 'spire-3', 'spire-4'], spires: ['spire-1', 'spire-2', 'spire-3', 'spire-4'], points: [] }
const SUPPORT = [
  ['dragonite', 'Dragonite', 'Collect resources for alliance crystal skills.'],
  ['flexible', 'Flexible support', 'Assist objective teams where needed.'],
  ['personalPoints', 'Personal points', 'Earn points through combat, not passive occupation.'],
  ['reinforcements', 'Reinforcements', 'Support assigned forces.'],
]
const DIRS = ['North', 'East', 'South', 'West']
const TITLES = [['Bloodwyrm Emissary', 'Health'], ['Firebreather Vanguard', 'Lethality'], ['Scaled Guardian', 'Defence'], ['Dragontooth Governor', 'Attack']]
const Icon = ({ d }) => <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d.map((x, i) => <path key={i} d={x}/>)}</svg>
const ICONS = {
  capital: ['m2 7 5 5 5-8 5 8 5-5-3 13H5Z', 'M5 17h14'],
  'spire-1': ['M20.8 8.6c0 5-8.8 10.4-8.8 10.4S3.2 13.6 3.2 8.6C3.2 3 9 3 12 7c3-4 8.8-4 8.8 1.6Z', 'M3 12h5l2-4 3 8 2-4h6'],
  'spire-2': ['M12 3 21 7v5c0 5-9 9-9 9s-9-4-9-9V7Z'],
  'spire-3': ['M12 22c-5 0-8-4-7-8 1-4 4-5 5-11 5 4 9 8 9 13 0 4-3 6-7 6Z', 'M12 22c-4-3-2-6 0-9 3 3 4 6 0 9Z'],
  'spire-4': ['m3 3 5 1 12 12-4 4L4 8 3 3Zm18 0-5 1-5 5m-2 6-5 5m-2-4 6 6m8-6 6 6'],
}

// Stage 00. Every objective is an independent row. Presets are editable starting points. Switching something off
// previews the impact first and keeps the work so it can come back.
export function Strategy({ stage }) {
  const { plan, act, derived, mode, open, reading, setReading } = usePlan()
  const [pending, setPending] = useState(null)   // { label, off:[ids], then:()=>void, impact }
  const [draftMap, setDraftMap] = useState(() => ({ ...(plan.locations?.map ?? {}) }))
  const [evidence, setEvidence] = useState(plan.locations?.evidence ?? '')
  const [mapMsg, setMapMsg] = useState('')
  const active = new Set(plan.objectives.map(o => o.id))
  const nameOf = id => derived.byId.get(id)?.username ?? id
  const nameOfObj = id => OBJECTIVE_CATALOG.find(o => o.id === id)?.name ?? id
  const spires = OBJECTIVE_CATALOG.filter(o => o.kind === 'spire')
  const capital = OBJECTIVE_CATALOG[0]
  const none = !stage.criteria[0].met
  const alliances = plan.event.alliances

  const impactOf = ids => {
    const parts = ids.map(id => objectiveImpact(plan, id))
    return { leaders: [...new Set(parts.flatMap(p => p.leaders))], members: [...new Set(parts.flatMap(p => p.members))], alliances: [...new Set(parts.flatMap(p => p.alliances))], hasWork: parts.some(p => p.hasWork) }
  }
  const guarded = (off, label, run) => {
    const impact = impactOf(off)
    if (impact.hasWork) setPending({ label, impact, run }); else run()
  }
  const toggle = id => active.has(id) ? guarded([id], `Switch off ${nameOfObj(id)}?`, () => act('setObjectiveActive', id, false)) : act('setObjectiveActive', id, true)
  const preset = key => guarded([...active].filter(id => !PRESET_ON[key].includes(id)), `Switch to “${PRESETS.find(p => p[0] === key)[1]}”?`, () => act('applyPreset', key))
  const targetOf = id => plan.spireTargets?.[id] ?? plan.event.primary
  const teamAlliance = id => { const lead = plan.leaders[id]?.primary; return lead ? plan.teams[lead]?.alliance ?? null : null }
  const warnings = spires.filter(o => active.has(o.id) && teamAlliance(o.id) && teamAlliance(o.id) !== targetOf(o.id))
    .map(o => `${o.name} targets ${targetOf(o.id)}, but its leader's team is placed in ${teamAlliance(o.id)}. The buff would go to ${teamAlliance(o.id)}.`)
  const selected = spires.filter(o => active.has(o.id)).length
  const dirOf = id => plan.locations?.map?.[id]
  const saveMap = () => {
    const r = act('setLocations', { map: draftMap, evidence })
    setMapMsg(r === false ? '' : 'Locations recorded with your evidence reference.')
  }
  const dup = Object.values(draftMap).filter(Boolean).length !== new Set(Object.values(draftMap).filter(Boolean)).size

  const primary = <>
    <button type="button" className="f27-btn f27-primary f27-wide f27-cta" disabled={none} aria-describedby={none ? 'f27-strategy-why' : undefined} onClick={() => open('selection')}>Confirm battle strategy →</button>
    {none && <p id="f27-strategy-why" className="f27-muted" role="status">Choose at least one objective or additional responsibility to continue.</p>}
  </>
  return <Page id="strategy" stageNumber={1} status={stage.status === 'done' ? 'Done' : undefined} mode={mode} onOverview={() => open('home')} reading={reading} onReading={setReading} primary={primary} criteria={stage.criteria} primaryBelow>
    <div className="f27-chips" role="group" aria-label="Starting points (you can change everything afterwards)">
      {PRESETS.map(([k, label]) => <button key={k} type="button" className="f27-chip" onClick={() => preset(k)}>{label}</button>)}
    </div>
    {pending && <div className="f27-confirm" role="alertdialog" aria-label={pending.label}><b>{pending.label}</b>
      <ul><li>{pending.impact.leaders.length} leader assignment{pending.impact.leaders.length === 1 ? '' : 's'}: {pending.impact.leaders.map(nameOf).join(', ') || 'none'}</li>
        <li>{pending.impact.members.length} team member{pending.impact.members.length === 1 ? '' : 's'} return to unallocated</li><li>Alliances affected: {pending.impact.alliances.join(', ') || 'none'}</li></ul>
      <small className="f27-muted">Nothing is deleted. Switching an objective back on restores whoever is still free.</small>
      <div className="f27-actions"><button type="button" className="f27-btn" onClick={() => setPending(null)}>Cancel</button>
        <button type="button" className="f27-btn f27-primary" onClick={() => { pending.run(); setPending(null) }}>Switch off</button></div></div>}

    <h3 className="f27-section">Capital</h3>
    <section className={`f27-capital ${active.has('capital') ? 'is-on' : ''}`} aria-label="Capital">
      <div className="f27-obj"><span className="f27-symbol f27-gold"><Icon d={ICONS.capital}/></span>
        <div className="f27-grow"><b>Frostdragon Capital</b><small>Tyrant title · 30-day reign</small></div>
        <input type="checkbox" checked={active.has('capital')} onChange={() => toggle('capital')} aria-label="Select Capital"/></div>
      <hr/>
      <dl className="f27-stats2">{['Attack', 'Defence', 'Lethality', 'Health'].map(x => <div key={x}><dt>{x}</dt><dd className="f27-gold">+10%</dd></div>)}</dl>
      <div className="f27-obj"><small>Troop deployment capacity</small><b className="f27-gold f27-value">+5,000</b></div>
      <small className="f27-muted">Personal title rewards, separate from temporary alliance buffs.</small>
      <details className="f27-disc"><summary>Strategic considerations</summary>
        <p>Opens one hour after battlefield entry and is contested for six hours. The captain with the greatest cumulative occupation wins; the first to reach a tied duration wins.</p>
        <p>Keep the intended Tyrant captain consistent. Reinforcers do not accrue captain occupation time.</p>
        <p>The Tyrant can appoint special titles:</p>
        <ul>{TITLES.map(([t, b]) => <li key={t}><b>{t}</b> <small>+20% {b} · +2,000 deployment</small></li>)}</ul>
        <small className="f27-muted">Figures come from a third-party guide and are unverified in game.</small></details>
    </section>

    <h3 className="f27-section f27-between">Spires <small aria-live="polite">{selected}/4 selected</small></h3>
    <p className="f27-muted">Win a temporary alliance-wide combat bonus by dominating a spire during its contest window. Planned buffs are potential only, never guaranteed.</p>
    <section aria-label="Spires">{spires.map(o => <div key={o.id} className="f27-spire">
      <div className="f27-obj"><span className="f27-symbol" style={{ color: o.color }}><Icon d={ICONS[o.id]}/></span>
        <div className="f27-grow"><b>{o.name}</b><small>Troop {o.stat} · 30 min</small><small className="f27-dir">{dirOf(o.id) ? `Location: ${dirOf(o.id)} (evidence recorded)` : 'Location not verified'}</small></div>
        <b className="f27-value" style={{ color: o.color }}>+20%</b>
        <input type="checkbox" checked={active.has(o.id)} onChange={() => toggle(o.id)} aria-label={`Select ${o.name}`}/></div>
      <p>{o.blurb}</p>
      {active.has(o.id) && <label className="f27-owner"><small>Target alliance</small>
        <select value={targetOf(o.id)} onChange={ev => act('setSpireTarget', { objectiveId: o.id, alliance: ev.target.value })}>{alliances.map(a => <option key={a}>{a}</option>)}</select></label>}
      <details className="f27-disc"><summary>Strategic details</summary><p>{o.detail}</p>
        <p>The longest alliance occupation during the vulnerable window wins the buff. Vulnerability and protection alternate every 30 minutes.</p>
        <small className="f27-muted">Provisional: not yet verified in game.</small></details>
    </div>)}</section>
    {warnings.map(w => <p key={w} className="f27-warn" role="status">⚠ {w}</p>)}
    <details className="f27-disc"><summary>Battlefield locations · optional verification</summary>
      <p>Use the in-game map to assign compass positions. No default mapping is assumed.</p>
      <div className="f27-mapgrid">{spires.map(o => <label key={o.id}><span>{o.name}</span>
        <select value={draftMap[o.id] ?? ''} onChange={ev => setDraftMap(m => ({ ...m, [o.id]: ev.target.value }))}><option value="">Unknown</option>{DIRS.map(d => <option key={d}>{d}</option>)}</select></label>)}</div>
      <label>Evidence reference (screenshot or game version)<input type="text" value={evidence} onChange={ev => setEvidence(ev.target.value)} placeholder="In-game map reference"/></label>
      {dup && <p className="f27-warn" role="alert">Each direction can be used for one spire only.</p>}
      <div className="f27-actions"><button type="button" className="f27-btn" disabled={dup} onClick={saveMap}>Apply verified locations</button></div>
      {mapMsg && <p role="status" className="f27-muted">{mapMsg}</p>}</details>

    {active.has('capital') && <section aria-label="Capital leadership"><h3 className="f27-section">Capital leadership</h3>
      <label className="f27-field">Primary alliance<select value={plan.tyrant?.primaryAlliance ?? plan.event.primary} onChange={ev => act('setTyrantAlliance', ev.target.value)}>{alliances.map(a => <option key={a}>{a}</option>)}</select></label>
      <label className="f27-field">Preferred Tyrant candidate <small>Optional</small>
        <select value={plan.tyrant?.candidateId ?? ''} onChange={ev => act('setTyrantCandidate', ev.target.value || null)} disabled={!plan.players.length}>
          <option value="">Not decided</option>{[...plan.players].sort((a, b) => (a.username || '').localeCompare(b.username || '')).map(pl => <option key={pl.id} value={pl.id}>{pl.username}{pl.potentialLeader ? ' · rally leader' : ''}</option>)}</select></label>
      <small className="f27-muted">Choosing a candidate shortlists them automatically. Occupation credit goes to the rally captain, so they should lead the Capital.</small></section>}
    <section aria-label="Additional responsibilities"><h3 className="f27-section">Additional responsibilities</h3>
      {SUPPORT.map(([k, label, hint]) => <label key={k} className="f27-support"><input type="checkbox" checked={plan.support[k]} onChange={ev => act('setSupport', { [k]: ev.target.checked })}/><span>{label}<small>{hint}</small></span></label>)}
    </section>
  </Page>
}
