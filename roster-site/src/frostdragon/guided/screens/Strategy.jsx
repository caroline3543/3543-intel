import { useState } from 'react'
import { usePlan } from '../context.js'
import { Page } from '../ui.jsx'
import { OBJECTIVE_CATALOG, objectiveImpact, actions } from '../plan.js'

// Fixed spire positions inside the Dragon Crypt (supplied by the organiser).
const SPIRE_DIR = { 'spire-1': 'South', 'spire-2': 'North', 'spire-3': 'East', 'spire-4': 'West' }
const TITLES = [['Bloodwyrm Emissary', 'Health'], ['Firebreather Vanguard', 'Lethality'], ['Scaled Guardian', 'Defence'], ['Dragontooth Governor', 'Attack']]
const Icon = ({ d }) => <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d.map((x, i) => <path key={i} d={x}/>)}</svg>
const ICONS = {
  capital: ['m2 7 5 5 5-8 5 8 5-5-3 13H5Z', 'M5 17h14'],
  'spire-1': ['M20.8 8.6c0 5-8.8 10.4-8.8 10.4S3.2 13.6 3.2 8.6C3.2 3 9 3 12 7c3-4 8.8-4 8.8 1.6Z', 'M3 12h5l2-4 3 8 2-4h6'],
  'spire-2': ['M12 3 21 7v5c0 5-9 9-9 9s-9-4-9-9V7Z'],
  'spire-3': ['M12 22c-5 0-8-4-7-8 1-4 4-5 5-11 5 4 9 8 9 13 0 4-3 6-7 6Z', 'M12 22c-4-3-2-6 0-9 3 3 4 6 0 9Z'],
  'spire-4': ['m3 3 5 1 12 12-4 4L4 8 3 3Zm18 0-5 1-5 5m-2 6-5 5m-2-4 6 6m8-6 6 6'],
}

const SPIRE_ORDER = ['spire-2', 'spire-3', 'spire-1', 'spire-4'] // North, East, South, West
const Check = () => <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>

// Schematic only: relative positions of the Capital and the four Spires inside the Dragon Crypt. Not to scale.
function BattlefieldDiagram() {
  const spires = OBJECTIVE_CATALOG.filter(o => o.kind === 'spire')
  const at = { 'spire-2': [160, 62, 'North'], 'spire-3': [248, 120, 'East'], 'spire-1': [160, 178, 'South'], 'spire-4': [72, 120, 'West'] }
  return <figure className="f27-s7-diagram">
    <svg viewBox="0 0 320 240" role="img" aria-label="Schematic battlefield: the Frostdragon Capital in the centre with the Shield Spire to the north, Dragonbane Spire east, Life Spire south and Blade Spire west, inside the Dragon Crypt. The Border Region surrounds it.">
      <rect x="6" y="6" width="308" height="228" rx="18" fill="none" stroke="#d9b477" strokeWidth="1.6" strokeDasharray="5 4"/>
      <rect x="40" y="30" width="240" height="180" rx="14" fill="#1c1f27" stroke="#d98a8a" strokeWidth="1.6"/>
      <text x="160" y="22" textAnchor="middle" fill="#d9b477" fontSize="10">BORDER REGION</text>
      <text x="160" y="46" textAnchor="middle" fill="#d98a8a" fontSize="10">DRAGON CRYPT</text>
      <circle cx="160" cy="120" r="22" fill="#19232e" stroke="#d9b477" strokeWidth="1.6"/>
      <text x="160" y="124" textAnchor="middle" fill="#edf0f5" fontSize="10">Capital</text>
      {spires.map(o => { const [x, y, d] = at[o.id]; return <g key={o.id}><circle cx={x} cy={y} r="13" fill="#19232e" stroke={o.color} strokeWidth="1.6"/>
        <text x={x} y={y + 3.5} textAnchor="middle" fill={o.color} fontSize="9">{d[0]}</text></g> })}
    </svg>
    <figcaption>Schematic only, not to scale. N, E, S and W mark where each Spire sits around the Capital.</figcaption>
  </figure>
}

// Stage 01. Select what the alliances will contest. Every row is selectable. Personal points only is exclusive.
// Anything that would remove planned work shows its consequence first and can be undone.
export function Strategy({ stage }) {
  const { plan, act, actFn, derived, mode, open, reading, setReading, canUndo, canRedo, say } = usePlan()
  const [pending, setPending] = useState(null)   // { label, impact, run }
  const active = new Set(plan.objectives.map(o => o.id))
  const personal = plan.support.personalPoints
  const nameOf = id => derived.byId.get(id)?.username ?? id
  const nameOfObj = id => OBJECTIVE_CATALOG.find(o => o.id === id)?.name ?? id
  const spires = SPIRE_ORDER.map(id => OBJECTIVE_CATALOG.find(o => o.id === id))
  const capital = OBJECTIVE_CATALOG[0]
  const none = !stage.criteria[0].met
  const alliances = plan.event.alliances
  const chosen = [...(active.has('capital') ? ['Capital'] : []), ...spires.filter(o => active.has(o.id)).map(o => o.name)]
  const selectedSpires = spires.filter(o => active.has(o.id)).length

  const impactOf = ids => {
    const parts = ids.map(id => objectiveImpact(plan, id))
    return { leaders: [...new Set(parts.flatMap(p => p.leaders))], members: [...new Set(parts.flatMap(p => p.members))], alliances: [...new Set(parts.flatMap(p => p.alliances))], hasWork: parts.some(p => p.hasWork) }
  }
  const guarded = (off, label, run) => { const impact = impactOf(off); if (impact.hasWork) setPending({ label, impact, run }); else run() }
  const clearPersonal = p => actions.setSupport(p, { personalPoints: false })
  const toggle = id => {
    if (active.has(id)) return guarded([id], `Switch off ${nameOfObj(id)}?`, () => act('setObjectiveActive', id, false))
    // Choosing an objective ends "personal points only" so the two never contradict each other.
    if (personal) actFn(p => actions.setObjectiveActive(clearPersonal(p), id, true), 'Personal points only switched off.')
    else act('setObjectiveActive', id, true)
  }
  const togglePersonal = on => {
    if (!on) return act('setSupport', { personalPoints: false })
    const ids = [...active]
    const go = () => actFn(p => { let n = p; for (const id of ids) n = actions.setObjectiveActive(n, id, false); return actions.setSupport(n, { personalPoints: true }) }, ids.length ? 'Personal points only selected. Capital and Spires switched off.' : 'Personal points only selected.')
    if (!ids.length) return go()
    setPending({ label: 'Switch to personal points only?', impact: impactOf(ids), run: go, explain: `This switches off ${ids.map(nameOfObj).join(', ')}. You can undo it straight after.` })
  }
  const downstream = plan.selection.participants.length > 0 || derived.leaderIds.size > 0
  const confirm = () => { if (none) return; say('Battle strategy saved.'); open('selection') }

  const primary = <div className="f27-s7-confirmzone">
    {!none && <p className="f27-s7-summary" role="status"><span className="f27-s7-ok"><Check/></span><span><b>{personal ? 'Personal points only' : chosen.join(' · ')}</b>
      <small>{personal ? 'No objectives are contested.' : `${chosen.length} objective${chosen.length === 1 ? '' : 's'} selected.`}{downstream ? ` Registration already has ${plan.selection.participants.length} shortlisted and ${derived.leaderIds.size} rally leaders; changes mark it for another look and nothing is deleted.` : ''}</small></span></p>}
    <button type="button" className="f27-s7-confirm" disabled={none} aria-describedby={none ? 'f27-strategy-why' : undefined} onClick={confirm}>
      <span>Confirm battle strategy</span>{none ? <small id="f27-strategy-why">Select at least one objective to continue.</small> : <span aria-hidden="true">→</span>}</button>
  </div>
  const guideExtra = <><h3>Where things are</h3>
    <dl><div><dt>Dragon Crypt</dt><dd>The central area inside the red boundary. It holds the Frostdragon Capital at the exact centre and the four Spires around it.</dd></div>
      <div><dt>Border Region</dt><dd>The outer area inside the yellow boundary. Every city spawns here at the start. There is no Capital or Spire here, which suits players collecting dragonite.</dd></div></dl>
    <BattlefieldDiagram/></>
  return <Page id="strategy" stageNumber={1} mode={mode} onOverview={() => open('home')} reading={reading} onReading={setReading} primary={primary} primaryBelow hideUndo={!canUndo && !canRedo} helpExtra={guideExtra}>
    {pending && <div className="f27-confirm" role="alertdialog" aria-label={pending.label}><b>{pending.label}</b>
      {pending.explain && <p>{pending.explain}</p>}
      {pending.impact.hasWork && <ul><li>{pending.impact.leaders.length} leader assignment{pending.impact.leaders.length === 1 ? '' : 's'}: {pending.impact.leaders.map(nameOf).join(', ') || 'none'}</li>
        <li>{pending.impact.members.length} team member{pending.impact.members.length === 1 ? '' : 's'} return to unallocated</li><li>Alliances affected: {pending.impact.alliances.join(', ') || 'none'}</li></ul>}
      <small className="f27-muted">Nothing is deleted. Switching an objective back on restores whoever is still free.</small>
      <div className="f27-actions"><button type="button" className="f27-btn" onClick={() => setPending(null)}>Cancel</button>
        <button type="button" className="f27-btn f27-primary" onClick={() => { pending.run(); setPending(null) }}>{pending.explain ? 'Switch' : 'Switch off'}</button></div></div>}

    <section className="f27-s7-sec" aria-label="Capital">
      <header className="f27-s7-head"><h3>Capital</h3><span>Title rewards</span></header>
      <div className={`f27-s7-card ${active.has('capital') ? 'is-on' : ''}`}>
        <label className="f27-s7-row f27-s7-caprow">
          <span className="f27-symbol f27-gold"><Icon d={ICONS.capital}/></span>
          <span className="f27-grow"><b>Frostdragon Capital</b><small>Tyrant title · 30-day reign</small></span>
          <input type="checkbox" checked={active.has('capital')} onChange={() => toggle('capital')} aria-label="Select Capital"/></label>
        <dl className="f27-s7-stats">{['Attack', 'Defence', 'Lethality', 'Health'].map(x => <div key={x}><dd>+10%</dd><dt>{x}</dt></div>)}</dl>
        <p className="f27-s7-line"><span>Troop deployment capacity</span><b>+5,000</b></p>
        <p className="f27-s7-note">Personal title rewards, separate from alliance buffs.</p>
        <details className="f27-s7-disc"><summary>Strategic considerations</summary>
          <p>Opens one hour after battlefield entry and is contested for six hours. The captain with the greatest cumulative occupation wins; the first to reach a tied duration wins.</p>
          <p>Keep the intended Tyrant captain consistent. Reinforcers do not accrue captain occupation time.</p>
          <p>The Tyrant can appoint special titles:</p>
          <ul>{TITLES.map(([t, b]) => <li key={t}><b>{t}</b> <small>+20% {b} · +2,000 deployment</small></li>)}</ul>
          <small className="f27-muted">Figures come from a third-party guide and are unverified in game.</small></details>
        {active.has('capital') && <div className="f27-s7-lead" aria-label="Capital leadership">
          <label className="f27-field">Primary alliance<select value={plan.tyrant?.primaryAlliance ?? plan.event.primary} onChange={ev => act('setTyrantAlliance', ev.target.value)}>{alliances.map(a => <option key={a}>{a}</option>)}</select></label>
          <label className="f27-field">Preferred Tyrant candidate <small>Optional</small>
            <select value={plan.tyrant?.candidateId ?? ''} onChange={ev => act('setTyrantCandidate', ev.target.value || null)} disabled={!plan.players.length}>
              <option value="">Not decided</option>{[...plan.players].sort((a, b) => (a.username || '').localeCompare(b.username || '')).map(pl => <option key={pl.id} value={pl.id}>{pl.username}{pl.potentialLeader ? ' · rally leader' : ''}</option>)}</select></label>
          <small className="f27-muted">Choosing a candidate shortlists them automatically. Occupation credit goes to the rally captain, so they should lead the Capital.</small></div>}
      </div>
    </section>

    <section className="f27-s7-sec" aria-label="Spires">
      <header className="f27-s7-head"><h3>Spires</h3><span aria-live="polite">{selectedSpires} of 4 selected</span></header>
      <p className="f27-s7-sub">Temporary alliance-wide combat buffs · 30 minutes</p>
      <div className="f27-s7-card f27-s7-list">{spires.map(o => <label key={o.id} className={`f27-s7-row ${active.has(o.id) ? 'is-on' : ''}`}>
        <span className="f27-symbol" style={{ color: o.color }}><Icon d={ICONS[o.id]}/></span>
        <span className="f27-grow"><b>{o.name}</b><small>{SPIRE_DIR[o.id]} · Troop {o.stat.toLowerCase()}</small></span>
        <b className="f27-s7-pct" style={{ color: o.color }}>+20%</b>
        <input type="checkbox" checked={active.has(o.id)} onChange={() => toggle(o.id)} aria-label={`Select ${o.name}`}/></label>)}</div>
      <p className="f27-s7-note">Buffs are earned by winning the relevant contest window. Selecting a Spire does not guarantee its buff.</p>
      <details className="f27-s7-disc"><summary>Spire strategic considerations</summary>
        {spires.map(o => <p key={o.id}><b style={{ color: o.color }}>{o.name}</b> · {o.detail}</p>)}
        <p>The longest alliance occupation during the vulnerable window wins the buff. Vulnerability and protection alternate every 30 minutes.</p>
        <small className="f27-muted">Provisional: not yet verified in game.</small></details>
    </section>

    <section className="f27-s7-sec f27-s7-personal" aria-label="Personal points">
      <label className={`f27-s7-card f27-s7-row ${personal ? 'is-on' : ''}`}>
        <span className="f27-symbol"><Icon d={['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z', 'M12 16.5a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9Z', 'M12 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z']}/></span>
        <span className="f27-grow"><b>Personal points only</b><small>Earn combat points without contesting objectives.</small></span>
        <input type="checkbox" checked={personal} onChange={ev => togglePersonal(ev.target.checked)} aria-label="Personal points only"/></label>
    </section>
  </Page>
}
