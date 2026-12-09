import { useMemo, useRef, useState } from 'react'
import { usePlan } from '../context.js'
import { stageAvailable } from '../stages.js'
import { screenResources } from '../screening.js'
import { Page, Chip, fixed1, availabilityText } from '../ui.jsx'
import { Objectives } from './Objectives.jsx'
import { recommendShortlist, selectionSummary } from '../shortlist.js'
import { METRICS, DEFAULT_WEIGHTS, normaliseWeights, displayPercents, healingDetail, healingScore, parseAmount, formatAmount, rankByScore } from '../scoring.js'
import { CAPACITY_PER_ALLIANCE } from '../plan.js'
import { isHelios } from '../tiers.js'

const LABELS = { lab: 'Lab score / rank', tier: 'Troop tier strength', availability: 'Availability', healing: 'Healing resources', city: 'City power' }
const STATUSES = [['unreviewed', 'Unreviewed'], ['shortlisted', 'Shortlisted'], ['waitlisted', 'Waitlisted'], ['rejected', 'Rejected']]
const SORTS = [['overall', 'Suitability score'], ['lab', 'Lab score / rank'], ['tier', 'Troop tier strength'], ['availability', 'Availability'], ['healing', 'Healing resources (combined)'], ['meat', 'Meat'], ['wood', 'Wood'], ['city', 'City power'], ['name', 'Name']]
const NO_FILTERS = { unreviewed: false, potential: false, confirmed: false, norah: false, helios: false, full: false, missing: false, rescue: false, alliance: '', healing: '' }

const basisOf = plan => JSON.stringify({ w: plan.weights, h: plan.healingTargets, t: [plan.event.targetParticipants, plan.event.targetLeaders, plan.event.minNorah, plan.event.alliances.length] })
const statusOf = (sel, id) => sel.participants.includes(id) ? 'shortlisted' : sel.waitlist.includes(id) ? 'waitlisted' : sel.excluded.includes(id) ? 'rejected' : 'unreviewed'
const amount = n => n == null ? 'not shared' : formatAmount(n)

// An integer field that commits on blur or Enter, so a half-typed number never triggers an error.
function NumberField({ label, value, onCommit, hint, min = 0, max, id, action }) {
  const [draft, setDraft] = useState(String(value))
  const [shown, setShown] = useState(value)
  if (shown !== value) { setShown(value); setDraft(String(value)) }
  const n = Number(draft)
  const bad = draft.trim() === '' || !Number.isInteger(n) || n < min || (max != null && n > max)
  const commit = () => { if (!bad && n !== value) onCommit(n) }
  return <label className="f27-field f27-pillfield" htmlFor={id}>{label}
    <span className="f27-inrow"><input id={id} type="number" inputMode="numeric" min={min} max={max} step="1" value={draft} aria-invalid={bad} aria-describedby={`${id}-h`}
      onChange={e => setDraft(e.target.value)} onBlur={commit} onKeyDown={e => e.key === 'Enter' && commit()}/>{action}</span>
    <small id={`${id}-h`} className={bad ? 'f27-error' : ''}>{bad ? `Enter a whole number${max != null ? ` from ${min} to ${max}` : ` of ${min} or more`}.` : hint}</small></label>
}

// A meat or wood amount typed like 500M or 1.5B, committed on blur or Enter.
function AmountField({ id, label, value, onCommit, hint }) {
  const [draft, setDraft] = useState(formatAmount(value))
  const [shown, setShown] = useState(value)
  if (shown !== value) { setShown(value); setDraft(formatAmount(value)) }
  const v = parseAmount(draft)
  const bad = v == null || v <= 0
  const commit = () => { if (!bad && v !== value) onCommit(v) }
  return <label className="f27-field f27-pillfield" htmlFor={id}>{label}
    <input id={id} type="text" inputMode="decimal" value={draft} aria-invalid={bad} aria-describedby={`${id}-h`} onChange={e => setDraft(e.target.value)} onBlur={commit} onKeyDown={e => e.key === 'Enter' && commit()}/>
    <small id={`${id}-h`} className={bad ? 'f27-error' : ''}>{bad ? 'Enter an amount above zero, like 500M or 1.5B.' : hint}</small></label>
}

function RosterRequirements({ plan, act, actFn, reduce, derived }) {
  const e = plan.event
  const [open, setOpen] = useState(true)
  const [confirm, setConfirm] = useState(null)
  const options = e.allianceOptions ?? e.alliances
  const count = e.alliances.length
  const max = count * CAPACITY_PER_ALLIANCE
  const shortlisted = plan.selection.participants.length
  const changeCount = n => {
    try { actFn(p => reduce(p, { type: 'setAllianceCount', args: [n] })); setConfirm(null) } catch (err) { setConfirm({ n, text: err.message }) }
  }
  const perAlliance = e.alliances.map(a => ({ a, n: derived.allianceStats[a]?.count ?? 0 }))
  const impossible = []
  if (e.targetParticipants > max) impossible.push(`The target of ${e.targetParticipants} is above the ${max} places ${count} ${count === 1 ? 'alliance holds' : 'alliances hold'}.`)
  if (e.targetLeaders > e.targetParticipants) impossible.push('There cannot be more rally leaders than participants. Rally leaders are counted inside the participants.')
  if (e.minNorah > e.targetParticipants) impossible.push('There cannot be more Norah L5 joiners than participants.')
  return <section className="f27-sec f27-req" aria-label="Roster requirements">
    <header className="f27-sechead">
      <h3>Roster requirements</h3>
      <button type="button" className="f27-iconbtn" aria-expanded={open} aria-label={open ? 'Collapse roster requirements' : 'Expand roster requirements'} onClick={() => setOpen(v => !v)}><Chev up={open}/></button>
    </header>
    {!open && <p className="f27-muted">{count} {count === 1 ? 'alliance' : 'alliances'} · {e.targetParticipants} participants · {e.targetLeaders} rally leaders · {e.minNorah} Norah L5 · min {formatAmount(plan.healingTargets.meat)} meat · min {formatAmount(plan.healingTargets.wood)} wood</p>}
    {open && <div className="f27-stack">
      <div role="group" aria-labelledby="alliance-q" aria-describedby="alliance-help">
        <p id="alliance-q" className="f27-q">How many alliances will be entering?</p>
        <div className="f27-tiles" style={{ gridTemplateColumns: `repeat(${options.length}, 1fr)` }}>
          {options.map((_, i) => <button key={i} type="button" className="f27-tile" aria-pressed={count === i + 1} onClick={() => i + 1 !== count && changeCount(i + 1)}>{i + 1}</button>)}</div>
        <small id="alliance-help" className="f27-muted">One count for the whole plan. Up to {options.length} alliances can enter.</small></div>
      {confirm && <div className="f27-banner" role="alertdialog" aria-label="Confirm alliance count"><span>{confirm.text}</span>
        <button type="button" className="f27-btn f27-primary" onClick={() => { actFn(p => reduce(p, { type: 'setAllianceCount', args: [confirm.n, true] })); setConfirm(null) }}>Confirm change</button>
        <button type="button" className="f27-btn" onClick={() => setConfirm(null)}>Keep {count}</button></div>}
      <div className="f27-capcard" role="group" aria-label={`Maximum roster capacity ${max}`}>
        <span className="f27-muted">Maximum roster capacity</span>
        <div className="f27-capnum"><b>{max}</b><span>players</span><em>{count} × {CAPACITY_PER_ALLIANCE} players</em></div>
        <div className="f27-capbars" style={{ gridTemplateColumns: `repeat(${count}, 1fr)` }}>
          {perAlliance.map(x => <div key={x.a}><i title={`${x.a}: ${x.n} of ${CAPACITY_PER_ALLIANCE} placed`}/><span>{CAPACITY_PER_ALLIANCE}</span>{x.n > 0 && <small>{x.a} · {x.n} placed</small>}</div>)}</div>
      </div>
      <NumberField id="req-participants" label="Target participants" value={e.targetParticipants} min={1} max={max} hint={`Includes rally leaders. ${shortlisted} shortlisted now.`} onCommit={n => act('setEvent', { targetParticipants: n })}
        action={<button type="button" className="f27-pillbtn" disabled={e.targetParticipants === max} onClick={() => act('setEvent', { targetParticipants: max })}>Use maximum<span className="f27-sr"> ({max})</span></button>}/>
      <div className="f27-two">
        <NumberField id="req-leaders" label="Rally leaders" value={e.targetLeaders} min={0} max={e.targetParticipants} hint="Included in roster" onCommit={n => act('setEvent', { targetLeaders: n })}/>
        <NumberField id="req-norah" label="Norah L5 joiners" value={e.minNorah} min={0} max={e.targetParticipants} hint="Minimum required" onCommit={n => act('setEvent', { minNorah: n })}/>
      </div>
      <div className="f27-two">
        <AmountField id="req-meat" label="Minimum meat" value={plan.healingTargets.meat} hint="Below this is flagged" onCommit={v => act('setWeights', plan.weights, { ...plan.healingTargets, meat: v })}/>
        <AmountField id="req-wood" label="Minimum wood" value={plan.healingTargets.wood} hint="Below this is flagged" onCommit={v => act('setWeights', plan.weights, { ...plan.healingTargets, wood: v })}/>
      </div>
      {impossible.map(t => <p key={t} role="alert" className="f27-error">{t}</p>)}
    </div>}
  </section>
}

function Chev({ up }) { return <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d={up ? 'M5 15l7-7 7 7' : 'M5 9l7 7 7-7'} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg> }

function Scoring({ plan, act, say }) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(null)
  const pct = displayPercents(plan.weights)
  const start = () => { setDraft({ weights: { ...plan.weights } }); setEditing(true) }
  let problem = '', preview = null
  if (draft) {
    try { normaliseWeights(draft.weights); preview = displayPercents(draft.weights) } catch (err) { problem = err.message }
  }
  const save = () => {
    if (act('setWeights', draft.weights, plan.healingTargets)) { setEditing(false); say('Scoring saved. Scores updated; your manual choices were not changed.') }
  }
  return <section className="f27-sec" aria-label="Selection scoring">
    <header className="f27-sechead"><h3>Selection scoring</h3>
      {!editing && <button type="button" className="f27-editw" onClick={start}><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round"/></svg>Edit weights</button>}</header>
    <p className="f27-muted">How applicants are evaluated and ranked.</p>
    <div className="f27-wbar" role="img" aria-label={METRICS.map(m => `${LABELS[m.key]} ${pct[m.key]}%`).join(', ')}>
      {METRICS.map((m, i) => <span key={m.key} className={`f27-w${i}`} style={{ flexGrow: Math.max(pct[m.key], 0.0001) }}/>)}</div>
    <ul className="f27-wlegend">{METRICS.map((m, i) => <li key={m.key}><i className={`f27-w${i}`} aria-hidden="true"/><span>{LABELS[m.key]}</span><b>{pct[m.key]}%</b></li>)}</ul>
    <p className="f27-muted"><small>Minimum meat and wood are set in Roster requirements. Strategic qualifications (leader suitability, Norah, voice, troop qualifications) are shown separately and never weighted.</small></p>
    {editing && draft && <div className="f27-stack">
      <div className="f27-weights">
        {METRICS.map(m => <label key={m.key} className="f27-pillfield">{LABELS[m.key]}{preview && <b style={{ color: 'var(--gold)' }}> {preview[m.key]}%</b>}
          <input type="number" min="0" step="1" inputMode="numeric" value={draft.weights[m.key]} aria-describedby={`w-${m.key}`}
            onChange={e => setDraft(d => ({ ...d, weights: { ...d.weights, [m.key]: e.target.value === '' ? '' : Number(e.target.value) } }))}/><small id={`w-${m.key}`}>{m.help}</small></label>)}
      </div>
      <p className="f27-muted"><small>Only the proportions matter. Lab score and rank are never both counted. Missing details add nothing and are never treated as zero.</small></p>
      {problem && <p role="alert" className="f27-error">{problem}</p>}
      <div className="f27-actions">
        <button type="button" className="f27-btn f27-primary" disabled={!!problem} onClick={save}>Save scoring</button>
        <button type="button" className="f27-btn" onClick={() => setDraft(d => ({ ...d, weights: { ...DEFAULT_WEIGHTS } }))}>Use defaults</button>
        <button type="button" className="f27-btn f27-quiet" onClick={() => setEditing(false)}>Cancel</button>
      </div>
    </div>}
  </section>
}

function Breakdown({ player, score, plan }) {
  const detail = healingDetail(player, plan.healingTargets)
  const row = c => <div key={c.key} className="f27-brow">
    <div><span>{LABELS[c.key]}</span><b>{c.missing ? 'incomplete' : `${fixed1(c.points ?? 0)}/${fixed1(c.weight * 100)}`}</b></div>
    <span className="f27-bar-track"><span className={`f27-bar-fill f27-w${METRICS.findIndex(m => m.key === c.key)}`} style={{ width: `${c.value ?? 0}%`, opacity: c.missing ? 0.25 : 1 }}/></span>
    {c.key === 'healing' && <ul className="f27-hdetail">
      {['meat', 'wood'].map(k => <li key={k}>{k === 'meat' ? 'Meat' : 'Wood'} · {amount(detail[k].amount)} / {amount(plan.healingTargets[k])} <b>{detail[k].attainment == null ? '—' : `${Math.round(detail[k].attainment * 100)}%`}</b></li>)}
      <li className={detail.complete ? 'f27-muted' : 'f27-warn'}>{detail.complete
        ? (detail.status === 'met' ? 'Both targets met.' : `${[detail.meat.shortfall > 0 && `${formatAmount(detail.meat.shortfall)} meat`, detail.wood.shortfall > 0 && `${formatAmount(detail.wood.shortfall)} wood`].filter(Boolean).join(' and ')} below target. Combined suitability ${Math.round(detail.suitability * 100)}%.`)
        : `Incomplete: ${detail.missing.join(' and ')} not shared. No healing points are given until it is confirmed; this is not counted as zero.`}</li>
    </ul>}
  </div>
  return <div className="f27-breakdown">{score.contributions.filter(c => c.weight > 0).map(row)}
    <small className="f27-muted">Evidence covers {Math.round(score.coverage * 100)}% of the weighting; best case {fixed1(score.ceiling)}.</small></div>
}

const Person = () => <svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true"><circle cx="12" cy="8.5" r="3.6" fill="none" stroke="currentColor" strokeWidth="1.7"/><path d="M5 20c.6-3.7 3.4-5.6 7-5.6s6.4 1.9 7 5.6" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"/></svg>
const Spark = () => <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M10 4l1.6 4.4L16 10l-4.4 1.6L10 16l-1.6-4.4L4 10l4.4-1.6zM18 14l.8 2.2L21 17l-2.2.8L18 20l-.8-2.2L15 17l2.2-.8z" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round"/></svg>
const Headset = () => <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M4 14v-2a8 8 0 0 1 16 0v2M4 14h3v5H5a1 1 0 0 1-1-1zM20 14h-3v5h2a1 1 0 0 0 1-1z" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round"/></svg>
const Check = () => <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" strokeWidth="1.6"/><path d="M8.2 12.3l2.6 2.6 5-5.4" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"/></svg>

function Applicant({ player, plan, score, status, derived, objective, onStatus, onLock, locked, onLeader, selected, onSelect, expanded, onExpand, reasons, rescue }) {
  const av = availabilityText(player, plan.event.battle)
  const tiers = [['INF', player.troops?.infantry], ['LAN', player.troops?.lancer], ['MM', player.troops?.marksman]]
  const detail = healingDetail(player, plan.healingTargets)
  const hid = `bd-${player.id}`
  const flags = []
  if (detail.missing.length) flags.push(`Resources not shared: ${detail.missing.join(' and ')}`)
  else { if (detail.meat.shortfall > 0) flags.push(`Meat ${formatAmount(detail.meat.amount)} is ${formatAmount(detail.meat.shortfall)} short of ${formatAmount(detail.meat.target)}`); if (detail.wood.shortfall > 0) flags.push(`Wood ${formatAmount(detail.wood.amount)} is ${formatAmount(detail.wood.shortfall)} short of ${formatAmount(detail.wood.target)}`) }
  const lead = objective ? `Leads ${objective.name}` : player.potentialLeader ? 'Leader candidate' : null
  const sub = [player.homeAlliance, lead, av.hours != null ? (av.kind === 'full' ? `${av.total}` : av.text) : 'Hours unconfirmed'].filter(Boolean).join(' · ')
  const setTo = s => onStatus(status === s ? 'unreviewed' : s)
  return <article className={`f27-acard${selected ? ' is-selected' : ''}${expanded ? ' is-open' : ''}`} data-player={player.id} data-status={status}>
    <div className="f27-acard-top">
      <label className="f27-pick f27-pick-sm"><input type="checkbox" checked={selected} onChange={onSelect} aria-label={`Select ${player.username}`}/></label>
      <button type="button" className="f27-aexpand" aria-expanded={expanded} aria-controls={hid} aria-label={`${expanded ? 'Hide' : 'Show'} details for ${player.username}`} onClick={onExpand}>
        <span className="f27-aname"><b>{player.username}{locked ? ' 🔒' : ''}</b><small>{sub}</small></span>
        <span className="f27-ascore" aria-label={`Suitability ${fixed1(score.score)} out of 100`}><b>{Math.round(score.score)}</b><small>Suitability{!score.comparable ? ' · limited' : ''}</small></span>
        <Chev up={expanded}/>
      </button>
    </div>
    <div className="f27-status3" role="group" aria-label={`Status for ${player.username}`}>
      {[['shortlisted', 'Shortlist'], ['waitlisted', 'Waitlist'], ['rejected', 'Reject']].map(([k, l]) => <button key={k} type="button" data-set={k} aria-pressed={status === k} onClick={() => setTo(k)}>{l}</button>)}
    </div>
    {(flags.length > 0 || rescue) && !expanded && <p className="f27-flags">{flags.length > 0 && <span className="f27-flag">⚑ {detail.missing.length ? 'Resources not shared' : 'Low resources'}</span>}{rescue && <span className="f27-flag f27-rescue">Valuable · help with resources</span>}</p>}
    {expanded && <div id={hid} className="f27-adetail">
      {(flags.length > 0 || rescue) && <p className="f27-flags" role="note">{flags.map(f => <span key={f} className="f27-flag">⚑ {f}</span>)}{rescue && <span className="f27-flag f27-rescue">Valuable · arrange a farm or resources if you can</span>}</p>}
      <dl className="f27-agrid">
        <div><dt>Lab rank</dt><dd>{player.labRank != null ? `#${player.labRank}` : player.labScore != null ? `Score ${player.labScore}` : 'not shared'}</dd></div>
        <div><dt>City power</dt><dd>{player.cityPower == null ? 'not shared' : formatAmount(player.cityPower)}</dd></div>
        <div><dt>Availability</dt><dd className={av.kind === 'full' ? 'f27-ok' : av.kind === 'partial' ? 'f27-gold' : 'f27-warn'}>{av.text}{av.windows && <small className="f27-win">{av.windows}</small>}</dd></div>
        <div><dt>Healing resources</dt><dd className={detail.complete ? 'f27-res' : 'f27-warn f27-res'}><span>🥩 {amount(player.meat)}</span><span>🪵 {amount(player.wood)}</span></dd></div>
      </dl>
      <div className="f27-tierchips">{tiers.map(([k, t]) => isHelios(t) ? <span key={k} className="f27-tchip is-helios"><Spark/> Helios {k}</span> : <span key={k} className="f27-tchip">{t ?? '—'} {k}</span>)}
        {player.norahL5 === true && <span className="f27-tchip f27-ok">Norah L5</span>}
        {player.voice === true && <span className="f27-tchip"><Headset/> Voice chat</span>}</div>
      <div className="f27-acard-div">
        <b className="f27-bdhead">Score breakdown</b>
        <Breakdown player={player} score={score} plan={plan}/>{reasons.length > 0 && <p className="f27-muted f27-why">{reasons.join(' ')}</p>}
      </div>
      <div className="f27-acard-actions">
        {status === 'shortlisted' && <label>Rally leader<select value={objective?.id ?? ''} onChange={ev => onLeader(ev.target.value)} aria-label={`Rally leader job for ${player.username}`}>
          <option value="">Not a rally leader</option>{plan.objectives.map(o => <option key={o.id} value={o.id}>Leads {o.name}</option>)}</select></label>}
        <button type="button" className="f27-lock" aria-pressed={locked} onClick={onLock}>{locked ? '🔒 Locked' : 'Lock'}</button>
      </div>
    </div>}
  </article>
}

export function Selection({ stage }) {
  const { plan, act, actFn, say, scores, derived, mode, open, reading, setReading, reduce, undo, redo, canUndo, canRedo } = usePlan()
  const [nav, setNav] = useState('all')
  const [limit, setLimit] = useState(30)
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState('overall')
  const [filters, setFilters] = useState(NO_FILTERS)
  const [showFilters, setShowFilters] = useState(false)
  const [expanded, setExpanded] = useState({})
  const [picked, setPicked] = useState([])
  const [confirmRegen, setConfirmRegen] = useState(false)
  const e = plan.event, sel = plan.selection
  const hasList = sel.participants.length > 0
  const screen = useMemo(() => screenResources(plan, scores), [plan, scores])
  const rescueSet = useMemo(() => new Set(screen.rescue), [screen])
  const lowRes = sel.participants.filter(id => { const pl = plan.players.find(x => x.id === id); return pl && healingDetail(pl, plan.healingTargets).status !== 'met' })
  const stale = hasList && sel.basis && JSON.stringify(sel.basis) !== basisOf(plan)
  const objectiveOf = id => plan.objectives.find(o => plan.leaders[o.id]?.primary === id || plan.leaders[o.id]?.handovers.some(h => h.leaderId === id) || plan.leaders[o.id]?.flexible.includes(id))
  const makeLeader = (id, objectiveId) => {
    if (objectiveId === '') return act('unassignLeader', id)
    return actFn(p => { let cur = p; if (!derived.byId.get(id)?.potentialLeader && !p.extraLeaders.includes(id)) cur = reduce(cur, { type: 'promoteLeader', args: [id] }); return reduce(cur, { type: 'assignLeader', args: [{ objectiveId, leaderId: id, role: 'primary' }] }) }, 'Rally leader chosen.')
  }
  const counts = useMemo(() => { const c = { all: plan.players.length, shortlisted: 0, waitlisted: 0, rejected: 0, unreviewed: 0 }; for (const p of plan.players) c[statusOf(sel, p.id)]++; return c }, [plan.players, sel])
  const summary = useMemo(() => selectionSummary(plan.players, sel.participants, e.battle), [plan.players, sel.participants, e.battle])
  const confirmedLeaders = derived.leaderIds.size
  // Only as many leaders as there are objectives to lead can be confirmed, so the need is capped there and the cap is shown.
  const leaderNeed = plan.objectives.length ? Math.min(e.targetLeaders, plan.objectives.length) : e.targetLeaders
  const max = e.alliances.length * CAPACITY_PER_ALLIANCE
  const alliancesAvailable = [...new Set(plan.players.map(p => p.homeAlliance).filter(Boolean))].sort()

  const sortFns = {
    overall: (a, b) => scores.get(b.id).score - scores.get(a.id).score,
    lab: (a, b) => (a.labRank ?? 1e9) - (b.labRank ?? 1e9) || (b.labScore ?? -1) - (a.labScore ?? -1),
    tier: (a, b) => (b.tierScore ?? -1) - (a.tierScore ?? -1),
    availability: (a, b) => (scores.get(b.id).contributions.find(c => c.key === 'availability').value ?? -1) - (scores.get(a.id).contributions.find(c => c.key === 'availability').value ?? -1),
    healing: (a, b) => (healingScore(b, plan.healingTargets) ?? -1) - (healingScore(a, plan.healingTargets) ?? -1),
    meat: (a, b) => (b.meat ?? -1) - (a.meat ?? -1),
    wood: (a, b) => (b.wood ?? -1) - (a.wood ?? -1),
    city: (a, b) => (b.cityPower ?? -1) - (a.cityPower ?? -1),
    name: (a, b) => a.username.localeCompare(b.username),
  }
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    const f = filters
    const list = plan.players.filter(p => {
      const st = statusOf(sel, p.id)
      if (nav !== 'all' && st !== nav) return false
      if (q && !`${p.username} ${p.id} ${p.homeAlliance ?? ''}`.toLowerCase().includes(q)) return false
      if (f.unreviewed && st !== 'unreviewed') return false
      if (f.potential && !p.potentialLeader) return false
      if (f.confirmed && !derived.leaderIds.has(p.id)) return false
      if (f.norah && p.norahL5 !== true) return false
      if (f.helios && !['infantry', 'lancer', 'marksman'].some(k => isHelios(p.troops?.[k]))) return false
      if (f.full && availabilityText(p, e.battle).kind !== 'full') return false
      if (f.missing && !(p.availability == null || p.norahL5 == null || p.meat == null || p.wood == null || p.tierScore == null || (p.labScore == null && p.labRank == null))) return false
      if (f.rescue && !rescueSet.has(p.id)) return false
      if (f.alliance && p.homeAlliance !== f.alliance) return false
      if (f.healing) { const d = healingDetail(p, plan.healingTargets)
        if (f.healing === 'met' && d.status !== 'met') return false
        if (f.healing === 'below-meat' && !(d.complete && d.meat.attainment < 1)) return false
        if (f.healing === 'below-wood' && !(d.complete && d.wood.attainment < 1)) return false
        if (f.healing === 'missing' && d.complete) return false }
      return true
    })
    return list.sort((a, b) => sortFns[sort](a, b) || a.id.localeCompare(b.id))
  }, [plan.players, plan.healingTargets, sel, nav, query, filters, sort, scores, derived.leaderIds, e.battle, rescueSet])
  const activeFilters = Object.entries(filters).filter(([, v]) => v).map(([k, v]) => typeof v === 'string' ? `${k}: ${v}` : k)
  const bulk = state => { let ok = 0; for (const id of picked) if (act('setParticipantState', id, state)) ok++; if (ok) say(`${ok} ${ok === 1 ? 'player' : 'players'} set to ${state}.`); setPicked([]) }

  // Feasibility: what the pool and the requirements can really deliver, stated before recommending.
  const feasibility = useMemo(() => {
    const pool = plan.players.filter(p => !sel.excluded.includes(p.id))
    const issues = []
    if (e.targetParticipants > max) issues.push(`The target of ${e.targetParticipants} is above the ${max} places available.`)
    if (pool.length < Math.min(e.targetParticipants, max)) issues.push(`Only ${pool.length} applicants are left for ${Math.min(e.targetParticipants, max)} places.`)
    const leaders = pool.filter(p => p.potentialLeader).length
    if (leaders < e.targetLeaders) issues.push(`Only ${leaders} potential rally leaders for the ${e.targetLeaders} needed.`)
    const nor = pool.filter(p => p.norahL5 === true).length
    if (nor < e.minNorah) issues.push(`Only ${nor} confirmed Norah L5 players for the ${e.minNorah} needed.`)
    return issues
  }, [plan.players, sel.excluded, e.targetParticipants, e.targetLeaders, e.minNorah, max])

  const recommend = () => {
    setConfirmRegen(false)
    const short = recommendShortlist(plan.players, scores, { battle: e.battle, targetParticipants: e.targetParticipants, targetLeaders: e.targetLeaders,
      minNorah: e.minNorah, capacityTotal: max, waitlistSize: Math.min(10, Math.max(0, plan.players.length - e.targetParticipants)), keep: sel.kept, exclude: sel.excluded })
    if (act('applyShortlist', { ...short, basis: JSON.parse(basisOf(plan)) })) say(`Recommended ${short.participants.length} for the shortlist${short.waitlist.length ? ` and ${short.waitlist.length} for the waitlist` : ''}. Review before approving.${short.shortfalls.length ? ' Some requirements could not be met.' : ''}`)
  }
  const nameOf = id => plan.players.find(p => p.id === id)?.username ?? id
  const rejectLow = () => { let ok = 0; for (const id of screen.reject) if (act('setParticipantState', id, 'rejected')) ok++; if (ok) say(`${ok} low-resource ${ok === 1 ? 'player' : 'players'} rejected. Undo restores them.`) }
  const showRescue = () => { setFilters({ ...NO_FILTERS, rescue: true }); setNav('all'); setShowFilters(true); setTimeout(() => topRef.current?.scrollIntoView({ behavior: 'smooth' }), 50) }
  const askRecommend = () => hasList ? setConfirmRegen(true) : recommend()

  const criteria = [
    { text: `${e.alliances.length} ${e.alliances.length === 1 ? 'alliance' : 'alliances'} entering`, met: e.alliances.length >= 1 },
    { text: `${sel.participants.length} of ${e.targetParticipants} shortlisted`, met: sel.participants.length > 0 && sel.participants.length <= max && sel.participants.length >= Math.min(e.targetParticipants, max) },
    { text: `${confirmedLeaders} of ${leaderNeed} rally leaders confirmed`, met: confirmedLeaders >= leaderNeed && plan.objectives.every(o => plan.leaders[o.id]?.primary) },
    { text: `${summary.norah} of ${e.minNorah} Norah L5 confirmed`, met: summary.norah >= e.minNorah },
    { text: `Within capacity (${sel.participants.length}/${max})`, met: sel.participants.length <= max },
  ]
  const ready = criteria.every(c => c.met)
  const next = stageAvailable('teams')
    ? <button type="button" className="f27-cta2 f27-primary" onClick={() => open('teams')}><span>Continue to Teams</span><span aria-hidden="true">→</span></button>
    : <p className="f27-muted" role="status">Registration is the last step in this release. Team building, readiness checks and approval are coming next.</p>
  const scoresList = sel.participants.map(id => scores.get(id)?.score).filter(x => x != null)
  const topRef = useRef(null)

  return <Page id="selection" stageNumber={2} status={stage.status === 'done' ? 'Done' : undefined} mode={mode} onOverview={() => open('home')} reading={reading} onReading={setReading} primary={null} criteria={null} hideUndo>
    <RosterRequirements plan={plan} act={act} actFn={actFn} reduce={reduce} derived={derived}/>
    <Scoring plan={plan} act={act} say={say}/>
    <section className="f27-sec" aria-label="Roster progress"><h3>Roster progress</h3>
      <div className="f27-prog">{[['Applicants', counts.all, null], ['Shortlisted', sel.participants.length, e.targetParticipants], ['Confirmed rally leaders', confirmedLeaders, leaderNeed], ['Norah L5', summary.norah, e.minNorah]].map(([label, v, t]) =>
        <div key={label}><b className={t != null && v >= t ? 'is-met' : ''}>{v}</b>{t != null && <i>/{t}</i>}<span>{label}</span></div>)}</div>
      <div className="f27-screen" role="group" aria-label="Resource screening">
        <h4>Step 1 · Screen by resources</h4>
        <p><b>{screen.reject.length}</b> {screen.reject.length === 1 ? 'player is' : 'players are'} below the minimum meat or wood and not strong elsewhere. They should be rejected.</p>
        <button type="button" className="f27-btn" disabled={!screen.reject.length} onClick={rejectLow}>Reject {screen.reject.length} low-resource {screen.reject.length === 1 ? 'player' : 'players'}</button>
        <p><b>{screen.rescue.length}</b> {screen.rescue.length === 1 ? 'is' : 'are'} short on resources but strong on everything else. They are kept: arrange a farm or resources for them if you can.</p>
        {screen.rescue.length > 0 && <><ul className="f27-rescuelist">{screen.rescue.slice(0, 6).map(id => <li key={id}>{nameOf(id)}</li>)}{screen.rescue.length > 6 && <li>+{screen.rescue.length - 6} more</li>}</ul>
          <button type="button" className="f27-btn f27-quiet" onClick={showRescue}>Show them in Applicants</button></>}
        {screen.unknown.length > 0 && <p className="f27-muted"><small>{screen.unknown.length} have not shared meat or wood. They are never rejected automatically; ask them for the figures.</small></p>}
      </div>
      <h4 className="f27-stephead">Step 2 · Recommend the shortlist</h4>
      {stale && <div className="f27-banner" role="status"><span><b>Requirements or scoring changed.</b> The recommendation below used the old ones. Your manual and approved choices were not touched.</span><button type="button" className="f27-btn" onClick={askRecommend}>Recommend again</button></div>}
      <button type="button" className="f27-cta2 f27-primary" onClick={askRecommend}><Spark/><span>{hasList ? 'Recommend again' : 'Recommend shortlist'}</span><span aria-hidden="true">→</span></button>
      <p className="f27-muted">Recommendations must be reviewed before approval.</p>
      {!hasList && feasibility.length > 0 && <ul className="f27-warnlist" aria-label="Before recommending">{feasibility.map(t => <li key={t}>{t}</li>)}</ul>}
      {confirmRegen && <div className="f27-banner" role="alertdialog" aria-label="Confirm new recommendation"><span>This replaces the current recommendation. Players you set yourself ({sel.kept.length} kept, {sel.excluded.length} rejected) and locked players are kept as they are. Nothing is approved or rejected automatically.</span>
        <button type="button" className="f27-btn f27-primary" onClick={recommend}>Recommend again</button><button type="button" className="f27-btn" onClick={() => setConfirmRegen(false)}>Cancel</button></div>}
    </section>
    {hasList && <section className="f27-sec" aria-label="Roster assessment"><h3>Roster assessment</h3>
      <ul className="f27-assess">
        <li><b>{sel.participants.length}</b> shortlisted of {e.targetParticipants} · capacity {sel.participants.length}/{max}</li>
        {scoresList.length > 0 && <li>Suitability average <b>{fixed1(scoresList.reduce((a, b) => a + b, 0) / scoresList.length)}</b> · range {fixed1(Math.min(...scoresList))}–{fixed1(Math.max(...scoresList))}</li>}
        <li>{summary.leaders} potential rally leaders · {summary.norah} Norah L5 · {summary.fullBattle} free for the whole battle · {sel.waitlist.length} waitlisted</li>
        <li>{lowRes.length ? `${lowRes.length} shortlisted below the healing targets or missing resource data.` : 'Every shortlisted player meets the healing targets.'}</li>
        {(sel.shortfalls ?? []).map(s => <li key={s.key} className="f27-warn">{s.text}</li>)}
        {Object.values(sel.reasons).flat().filter(r => r.startsWith('Chosen over')).slice(0, 3).map(r => <li key={r} className="f27-muted">Compromise: {r}</li>)}
      </ul></section>}

    <section className="f27-sec" aria-label="Rally leaders"><h3>Rally leaders</h3>
      <p className="f27-muted">Pick who leads each objective. {confirmedLeaders} of {leaderNeed} confirmed.</p>
      <Objectives stage={stage} embedded/></section>
    <section aria-label="Applicants" className="f27-sec f27-list" ref={topRef}>
      <div className="f27-sechead"><h3>Applicants</h3>
        <span className="f27-undopair"><button type="button" className="f27-pillbtn f27-undo2" disabled={!canUndo} onClick={undo}><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M9 7L4 12l5 5M4 12h10a6 6 0 0 1 0 12" transform="translate(0 -3)" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"/></svg> Undo</button><button type="button" className="f27-iconbtn" disabled={!canRedo} onClick={redo} aria-label="Redo"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M15 7l5 5-5 5M20 12H10a6 6 0 0 0 0 12" transform="translate(0 -3)" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"/></svg></button></span></div>
      <button type="button" className="f27-btn f27-addlink" onClick={() => open('registration', 'add')}>Add applicants</button>
      <div className="f27-tabs" role="group" aria-label="Show applicants">
        {[['all', 'All'], ['shortlisted', 'Shortlisted'], ['waitlisted', 'Waitlisted'], ['rejected', 'Rejected']].map(([k, label]) => <button key={k} type="button" aria-pressed={nav === k} onClick={() => setNav(k)}>{label} {counts[k]}</button>)}
      </div>
      <div className="f27-searchrow">
        <input type="search" value={query} placeholder="Search players or alliances" aria-label="Search players or alliances" onChange={ev => setQuery(ev.target.value)}/>
        <button type="button" className="f27-pillbtn f27-filterbtn" aria-expanded={showFilters} aria-controls="f27-filterpanel" onClick={() => setShowFilters(v => !v)}><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M4 7h9M17 7h3M4 17h3M11 17h9M13 4v6M7 14v6" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"/></svg><span className="f27-sr">Filters</span>{activeFilters.length > 0 && <b className="f27-badge">{activeFilters.length}</b>}</button>
      </div>
      <label className="f27-sortrow"><span className="f27-sr">Sort by</span><select value={sort} onChange={ev => setSort(ev.target.value)}>{SORTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
      {showFilters && <div id="f27-filterpanel" className="f27-filterpanel">
        {[['unreviewed', `Unreviewed (${counts.unreviewed})`], ['potential', 'Potential rally leaders'], ['confirmed', 'Confirmed rally leaders'], ['norah', 'Norah L5'], ['helios', 'Helios troops'], ['full', 'Full battle'], ['rescue', 'Valuable, short on resources'], ['missing', 'Missing information']].map(([k, l]) =>
          <label key={k} className="f27-check"><input type="checkbox" checked={filters[k]} onChange={ev => setFilters(f => ({ ...f, [k]: ev.target.checked }))}/>{l}</label>)}
        <label>Alliance<select value={filters.alliance} onChange={ev => setFilters(f => ({ ...f, alliance: ev.target.value }))}><option value="">Any</option>{alliancesAvailable.map(a => <option key={a}>{a}</option>)}</select></label>
        <label>Healing<select value={filters.healing} onChange={ev => setFilters(f => ({ ...f, healing: ev.target.value }))}><option value="">Any</option><option value="met">Both targets met</option><option value="below-meat">Below meat target</option><option value="below-wood">Below wood target</option><option value="missing">Missing meat or wood</option></select></label>
        <p className="f27-muted"><small>Filtering and sorting never change anyone's status.</small></p>
      </div>}
      {activeFilters.length > 0 && <p className="f27-chiprow" aria-label="Active filters">{activeFilters.map(f => <Chip key={f}>{f}</Chip>)}<button type="button" className="f27-btn f27-quiet" onClick={() => setFilters(NO_FILTERS)}>Reset filters</button></p>}
      <p role="status" className="f27-muted">{visible.length} shown</p>
      {picked.length > 0 && <div className="f27-bulk" role="group" aria-label="Bulk actions"><b>{picked.length} selected</b>
        <button type="button" className="f27-btn" onClick={() => bulk('shortlisted')}>Shortlist</button><button type="button" className="f27-btn" onClick={() => bulk('waitlisted')}>Waitlist</button>
        <button type="button" className="f27-btn" onClick={() => bulk('rejected')}>Reject</button><button type="button" className="f27-btn" onClick={() => bulk('unreviewed')}>Unreviewed</button><button type="button" className="f27-btn f27-quiet" onClick={() => setPicked([])}>Clear</button></div>}
      {picked.length > 0 && <div className="f27-bulk-pad" aria-hidden="true"/>}
      {visible.slice(0, limit).map(p => <Applicant key={p.id} player={p} plan={plan} score={scores.get(p.id)} status={statusOf(sel, p.id)} derived={derived} objective={objectiveOf(p.id)}
        onStatus={s => act('setParticipantState', p.id, s)} locked={plan.locks.players.includes(p.id)} onLock={() => act('setLock', 'players', p.id, !plan.locks.players.includes(p.id))}
        onLeader={o => makeLeader(p.id, o)} selected={picked.includes(p.id)} onSelect={() => setPicked(s => s.includes(p.id) ? s.filter(x => x !== p.id) : [...s, p.id])}
        rescue={rescueSet.has(p.id)} expanded={!!expanded[p.id]} onExpand={() => setExpanded(x => ({ ...x, [p.id]: !x[p.id] }))} reasons={sel.reasons[p.id] ?? []}/>)}
      {!visible.length && <p className="f27-empty">No applicants match. {activeFilters.length || query ? 'Try resetting the filters.' : ''}</p>}
      {visible.length > limit && <button type="button" className="f27-btn" onClick={() => setLimit(l => l + 30)}>Show 30 more ({visible.length - limit} left)</button>}
    </section>

    <section className="f27-sec" aria-label="Complete registration"><h3>Complete registration</h3>
      <ul className="f27-criteria-list">{criteria.map(c => <li key={c.text} data-met={c.met}><span aria-hidden="true">{c.met ? '✓' : '○'}</span> {c.text}<span className="f27-sr"> {c.met ? 'done' : 'not yet'}</span></li>)}</ul>
      <div className="f27-actions">
        {!sel.approved
          ? <button type="button" className="f27-cta2 f27-primary" disabled={!ready} onClick={() => act('approveSelection') && say('Roster approved.')}><span>Approve roster</span><span aria-hidden="true">→</span></button>
          : next}
        {!sel.approved && !ready && <small className="f27-muted">Meet every requirement above to approve. An empty waitlist never blocks approval.</small>}
        {sel.approved && <small className="f27-muted">Roster approved. Changing a status, target or alliance count asks for approval again; teams are kept and marked for review.</small>}
      </div>
    </section>
  </Page>
}
