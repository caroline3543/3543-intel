import { useEffect, useMemo, useRef, useState } from 'react'
import { usePlan } from '../context.js'
import { ProgressSegments } from '../ui.jsx'
import { Icon } from './Home.jsx'
import { STAGE_INFO } from '../stages.js'
import { BATTLEFIELD, BY_ID, MODES, applyStrategy, canConfirm, confirmImpact, inPlanOrder, sanitiseDraft, selectionAnnouncement, strategyFromPlan, toggleObjective } from '../strategyModel.js'

// Approved schematic icons (24px grid). They are drawn with the objective's semantic colour.
const GLYPH = {
  capital: 'M3 6l5 5 4-7 4 7 5-5-2 13H5z',
  'spire-2': 'M12 3l9 4v6c0 5-9 9-9 9S3 18 3 13V7z',
  'spire-4': 'M3 3l6 2 12 14-2 2L5 9zM21 3l-6 2-3 4M3 21l6-6M3 17l4 4M17 3l4 4',
  'spire-3': 'M12 2c2 6 8 8 8 14a8 8 0 01-16 0c0-4 3-7 5-9 0 4 2 5 3 5 2-4 1-7 0-10z',
  'spire-1': 'M12 21S2 15 2 8a5 5 0 0110-1 5 5 0 0110 1c0 7-10 13-10 13zM3 12h5l2-4 3 8 2-4h6',
}
const Glyph = ({ id }) => <svg className="f27-glyph" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d={GLYPH[id]}/></svg>

// Third-party figures carried over from the previous screen; they remain provisional.
const TITLES = [['Bloodwyrm Emissary', 'Health'], ['Firebreather Vanguard', 'Lethality'], ['Scaled Guardian', 'Defence'], ['Dragontooth Governor', 'Attack']]
const SPIRE_DETAIL = { 'spire-1': 'Useful for sustained combat and holding objectives.', 'spire-2': 'Useful when defending against repeated rallies.', 'spire-3': 'Useful for offensive combat.', 'spire-4': 'Useful for offensive rallies.' }

function Objective({ o, on, toggle }) {
  return <button type="button" className={`f27-obj2 is-${o.pos}`} data-tone={o.tone} aria-pressed={on} aria-label={`${o.name}, ${o.dir === 'Centre' ? 'centre' : o.dir.toLowerCase()}, ${o.rewardText}`} onClick={() => toggle(o.id)}>
    <small className="f27-obj2-dir">{o.dir}</small>
    <Glyph id={o.id}/>
    <b>{o.short}</b>
    <strong>{o.reward}</strong>
    <span className="f27-obj2-tick" aria-hidden="true">{on ? '✓' : ''}</span>
  </button>
}

const storeKey = dataset => `frostdragon-v27:strategy-draft:${dataset}`
const readDraft = dataset => { try { return sanitiseDraft(JSON.parse(localStorage.getItem(storeKey(dataset)))) } catch { return null } }

// Step 01. One draft (mode + selected objectives) drives the battlefield and the summary, so they can never disagree.
// The plan is only written when the leader confirms, and only the active strategy is written.
export function Strategy() {
  const { plan, actFn, open, undo, redo, canUndo, canRedo, dataset, derived, stages } = usePlan()
  const planStrategy = useMemo(() => strategyFromPlan(plan), [plan.objectives, plan.support])
  const planKey = JSON.stringify(planStrategy)
  const [draft, setDraft] = useState(() => readDraft(dataset) ?? planStrategy)
  const [help, setHelp] = useState(false)
  const [pending, setPending] = useState(null)
  const [announce, setAnnounce] = useState('')
  const lastPlanKey = useRef(planKey)
  const radios = useRef([])
  const { mode, objectives } = draft
  const set = next => { setDraft(next); try { localStorage.setItem(storeKey(dataset), JSON.stringify(next)) } catch { /* the draft is a convenience */ } }
  const clearStored = () => { try { localStorage.removeItem(storeKey(dataset)) } catch { /* ignore */ } }

  // Undo, redo or another stage changed the saved strategy: show it rather than a stale draft.
  useEffect(() => { if (lastPlanKey.current !== planKey) { lastPlanKey.current = planKey; setDraft(planStrategy); clearStored(); setPending(null) } }, [planKey]) // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = id => { const next = toggleObjective(objectives, id); set({ ...draft, objectives: next }); setAnnounce(selectionAnnouncement(next)) }
  const setMode = m => { if (m !== mode) set({ ...draft, mode: m }) } // the inactive selection is kept as it was
  const ready = canConfirm(draft)
  const selected = inPlanOrder(objectives).map(id => BY_ID[id])
  const capitalOn = mode === 'objectives' && objectives.includes('capital')
  const nameOf = id => derived.byId.get(id)?.username ?? id

  const run = () => { if (actFn(p => applyStrategy(p, draft))) { clearStored(); open('selection') } }
  const confirm = () => {
    if (!ready) return
    const impact = confirmImpact(plan, draft)
    if (impact.hasWork) setPending(impact); else run()
  }
  const keys = ev => {
    const i = MODES.findIndex(([k]) => k === mode)
    const to = ev.key === 'ArrowRight' || ev.key === 'ArrowDown' ? (i + 1) % MODES.length : ev.key === 'ArrowLeft' || ev.key === 'ArrowUp' ? (i + MODES.length - 1) % MODES.length : null
    if (to == null) return
    ev.preventDefault(); setMode(MODES[to][0]); radios.current[to]?.focus()
  }
  const byPos = Object.fromEntries(BATTLEFIELD.map(o => [o.pos, o]))
  const why = mode === 'objectives' ? 'Select at least one objective to continue.' : ''

  return <div className="f27-page f27-s" data-page="strategy">
    <nav className="f27-s-nav" aria-label="Page">
      <button type="button" className="f27-s-back" onClick={() => open('home')}><Icon name="back" size={18}/>Battle plan<span className="f27-sr"> (overview)</span></button>
      <span className="f27-s-tools">
        {(canUndo || canRedo) && <span className="f27-s-hist" role="group" aria-label="Edit history">
          <button type="button" disabled={!canUndo} onClick={undo} aria-label="Undo last change">↶</button>
          <button type="button" disabled={!canRedo} onClick={redo} aria-label="Redo">↷</button></span>}
        <button type="button" className="f27-s-help" aria-expanded={help} aria-controls="f27-s-help" onClick={() => setHelp(h => !h)}>
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><circle cx="12" cy="12" r="9.5" fill="none" stroke="currentColor" strokeWidth="1.7"/><path d="M9.6 9.4a2.5 2.5 0 1 1 3.6 2.2c-.8.4-1.2.9-1.2 1.8M12 16.6v.1" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"/></svg>Help</button>
      </span>
    </nav>
    <ProgressSegments rows={stages.rows} info={STAGE_INFO}/>
    <header className="f27-s-head">
      <p className="f27-s-eyebrow">Step 01 / 05</p>
      <h2>Define battle strategy</h2>
      <p>Choose the objectives your alliances will fight for.</p>
    </header>
    {help && <section id="f27-s-help" className="f27-s-helpbox" aria-label="Help for this step">
      <ul>
        <li><b>What this does.</b> Sets what your alliances will fight for. Rally leaders are chosen for these objectives next.</li>
        <li><b>How to choose.</b> Tap objectives on the battlefield: the Capital, any mix of Spires, or all five.</li>
        <li><b>Rewards differ.</b> Capital rewards are personal title bonuses. Spire buffs are temporary, alliance-wide and never guaranteed.</li>
        <li><b>Personal points only</b> skips objectives and focuses on individual points from combat.</li>
        <li><b>To finish,</b> select at least one objective, or choose Personal points only, then confirm.</li>
      </ul></section>}

    <div className="f27-s-seg" role="radiogroup" aria-label="Planning mode" onKeyDown={keys}>
      {MODES.map(([k, label], i) => <button key={k} type="button" role="radio" aria-checked={mode === k} tabIndex={mode === k ? 0 : -1} ref={el => { radios.current[i] = el }} className={mode === k ? 'is-active' : ''} onClick={() => setMode(k)}>{label}</button>)}
    </div>

    {mode === 'objectives' ? <>
      <section className="f27-field2" aria-label="Dragon Crypt battlefield">
        <div className="f27-field2-top"><small>DRAGON CRYPT</small><small>Tap to select</small></div>
        <div className="f27-cross">
          <Objective o={byPos.north} on={objectives.includes(byPos.north.id)} toggle={toggle}/>
          <Objective o={byPos.west} on={objectives.includes(byPos.west.id)} toggle={toggle}/>
          <Objective o={byPos.centre} on={objectives.includes(byPos.centre.id)} toggle={toggle}/>
          <Objective o={byPos.east} on={objectives.includes(byPos.east.id)} toggle={toggle}/>
          <Objective o={byPos.south} on={objectives.includes(byPos.south.id)} toggle={toggle}/>
        </div>
        <small className="f27-field2-note">Schematic battlefield · Not to scale</small>
      </section>
      <div className="f27-s-side">
        <section aria-label="Selected objectives">
          <div className="f27-s-row"><h3>Your objectives</h3><small>{selected.length} selected</small></div>
          {selected.length ? <ul className="f27-s-list">{selected.map(o => <li key={o.id} data-tone={o.tone}>
            <span className="f27-s-ico"><Glyph id={o.id}/></span>
            <span className="f27-s-lbl"><b>{o.name}</b><small>{o.kind === 'capital' ? 'Tyrant title' : `${o.stat} · 30 min`}</small></span>
            <b className="f27-s-val">{o.kind === 'capital' ? '30 days' : o.reward}</b>
            <button type="button" className="f27-s-x" aria-label={`Remove ${o.name}`} onClick={() => toggle(o.id)}>×</button></li>)}</ul>
            : <p className="f27-s-empty">Tap an objective on the battlefield to select it.</p>}
        </section>
        {capitalOn && <details className="f27-s-more f27-s-cap" aria-label="Capital leadership">
          <summary><span>Capital leadership <small>· {plan.tyrant?.primaryAlliance ?? plan.event.primary}{plan.tyrant?.candidateId ? ` · ${nameOf(plan.tyrant.candidateId)}` : ''}</small></span><Icon name="down" size={18}/></summary>
          <div className="f27-s-morebody"><CapitalLeadership/></div>
        </details>}
        <details className="f27-s-more f27-s-rewards">
          <summary><span>Rewards and strategic considerations</span><Icon name="down" size={18}/></summary>
          <div className="f27-s-morebody">
            <h4>Capital · personal title rewards</h4>
            <dl className="f27-s-grid">{['Attack', 'Defence', 'Lethality', 'Health'].map(x => <div key={x}><dt>{x}</dt><dd>+10%</dd></div>)}</dl>
            <div className="f27-s-line"><span>Troop deployment capacity</span><b>+5,000</b></div>
            <p>The Tyrant title lasts a 30-day reign and is personal to its holder, separate from the temporary alliance-wide Spire buffs. It opens one hour after battlefield entry and is contested for six hours: the captain with the greatest cumulative occupation wins, and the first to reach a tied duration wins. Keep the intended Tyrant captain consistent; reinforcers do not accrue occupation time.</p>
            <p>The Tyrant can appoint special titles:</p>
            <ul>{TITLES.map(([t, b]) => <li key={t}><b>{t}</b> <small>+20% {b} · +2,000 deployment</small></li>)}</ul>
            <hr/>
            <h4>Spire rewards · temporary alliance-wide buffs, 30 minutes</h4>
            <ul className="f27-s-spires">{BATTLEFIELD.filter(o => o.kind === 'spire').map(o => <li key={o.id} data-tone={o.tone}><span>{o.name} · troop {o.stat.toLowerCase()}<small>{SPIRE_DETAIL[o.id]}</small></span><b>{o.reward}</b></li>)}</ul>
            <p>Selecting a Spire records a planned objective. It does not guarantee the buff: the longest alliance occupation during the vulnerable window wins it, and vulnerability and protection alternate every 30 minutes.</p>
            <hr/>
            <h4>Battlefield geography</h4>
            <p><b>Dragon Crypt.</b> The central area inside the red boundary. It holds the Frostdragon Capital at the exact centre and the four Spires around it.</p>
            <p><b>Border Region.</b> The outer area inside the yellow boundary. Every city spawns here at the start. There is no Capital or Spire here, which makes it a good place for players collecting dragonite.</p>
            <small>Figures come from a third-party guide and are provisional until verified in game.</small>
          </div>
        </details>
      </div>
    </> : <section className="f27-s-points" aria-label="Personal points only">
      <svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="1.6"/><circle cx="12" cy="12" r="5" fill="none" stroke="currentColor" strokeWidth="1.6"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/></svg>
      <h3>Personal points only</h3>
      <p>Focus on earning individual points through combat rather than occupying the Capital or Spires.</p>
      {objectives.length > 0 && <small>Your {objectives.length === 1 ? 'objective' : `${objectives.length} objectives`} stay saved in this draft if you switch back.</small>}
    </section>}

    {pending && <div className="f27-s-warn" role="alertdialog" aria-label="Confirm strategy change"><b>This changes work you have already planned.</b>
      <ul><li>{pending.leaders.length} leader assignment{pending.leaders.length === 1 ? '' : 's'}: {pending.leaders.map(nameOf).join(', ') || 'none'}</li>
        <li>{pending.members.length} team member{pending.members.length === 1 ? '' : 's'} return to unallocated</li><li>Alliances affected: {pending.alliances.join(', ') || 'none'}</li></ul>
      <small>Nothing is deleted. Choosing an objective again later restores whoever is still free.</small>
      <div className="f27-s-warn-actions"><button type="button" onClick={() => setPending(null)}>Cancel</button><button type="button" className="is-go" onClick={() => { setPending(null); run() }}>Confirm change</button></div></div>}

    <div className="f27-s-bar">
      <button type="button" className="f27-s-confirm" disabled={!ready} aria-describedby="f27-s-next" onClick={confirm}><span>Confirm battle strategy</span><Icon name="arrow"/></button>
      <p id="f27-s-next">{ready ? 'Next: Registration' : why}</p>
    </div>
    <p className="f27-sr" role="status" aria-live="polite">{announce}</p>
  </div>
}

function CapitalLeadership() {
  const { plan, act } = usePlan()
  return <>
    <label className="f27-s-field">Primary alliance<select value={plan.tyrant?.primaryAlliance ?? plan.event.primary} onChange={ev => act('setTyrantAlliance', ev.target.value)}>{plan.event.alliances.map(a => <option key={a}>{a}</option>)}</select></label>
    <label className="f27-s-field"><span>Preferred Tyrant candidate <small>(optional)</small></span>
      <select value={plan.tyrant?.candidateId ?? ''} onChange={ev => act('setTyrantCandidate', ev.target.value || null)} disabled={!plan.players.length}>
        <option value="">Not decided</option>{[...plan.players].sort((a, b) => (a.username || '').localeCompare(b.username || '')).map(pl => <option key={pl.id} value={pl.id}>{pl.username}{pl.potentialLeader ? ' · rally leader' : ''}</option>)}</select></label>
    <small>Choosing a candidate shortlists them automatically. Occupation credit goes to the rally captain, so they should lead the Capital.</small>
  </>
}
