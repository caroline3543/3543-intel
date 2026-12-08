import { useMemo, useRef, useState } from 'react'
import { usePlan } from '../context.js'
import { Page, Chip, fixed1, availabilityText } from '../ui.jsx'
import { Objectives } from './Objectives.jsx'
import { recommendShortlist, selectionSummary } from '../shortlist.js'
import { METRICS, DEFAULT_WEIGHTS, normaliseWeights, displayPercents, healingDetail, healingScore, parseAmount, formatAmount, rankByScore } from '../scoring.js'
import { CAPACITY_PER_ALLIANCE } from '../plan.js'
import { isHelios } from '../tiers.js'

const LABELS = { lab: 'Lab score / rank', tier: 'Troop tier strength', availability: 'Availability', healing: 'Healing resources', city: 'City power' }
const STATUSES = [['unreviewed', 'Unreviewed'], ['shortlisted', 'Shortlisted'], ['waitlisted', 'Waitlisted'], ['rejected', 'Rejected']]
const SORTS = [['overall', 'Suitability score'], ['lab', 'Lab score / rank'], ['tier', 'Troop tier strength'], ['availability', 'Availability'], ['healing', 'Healing resources (combined)'], ['meat', 'Meat'], ['wood', 'Wood'], ['city', 'City power'], ['name', 'Name']]
const NO_FILTERS = { unreviewed: false, potential: false, confirmed: false, norah: false, helios: false, full: false, missing: false, alliance: '', healing: '' }

const basisOf = plan => JSON.stringify({ w: plan.weights, h: plan.healingTargets, t: [plan.event.targetParticipants, plan.event.targetLeaders, plan.event.minNorah, plan.event.alliances.length] })
const statusOf = (sel, id) => sel.participants.includes(id) ? 'shortlisted' : sel.waitlist.includes(id) ? 'waitlisted' : sel.excluded.includes(id) ? 'rejected' : 'unreviewed'
const amount = n => n == null ? 'not shared' : formatAmount(n)

// An integer field that commits on blur or Enter, so a half-typed number never triggers an error.
function NumberField({ label, value, onCommit, hint, min = 0, max, id }) {
  const [draft, setDraft] = useState(String(value))
  const [shown, setShown] = useState(value)
  if (shown !== value) { setShown(value); setDraft(String(value)) }
  const n = Number(draft)
  const bad = draft.trim() === '' || !Number.isInteger(n) || n < min || (max != null && n > max)
  const commit = () => { if (!bad && n !== value) onCommit(n) }
  return <label className="f27-field" htmlFor={id}>{label}
    <input id={id} type="number" inputMode="numeric" min={min} max={max} step="1" value={draft} aria-invalid={bad} aria-describedby={`${id}-h`}
      onChange={e => setDraft(e.target.value)} onBlur={commit} onKeyDown={e => e.key === 'Enter' && commit()}/>
    <small id={`${id}-h`} className={bad ? 'f27-error' : ''}>{bad ? `Enter a whole number${max != null ? ` from ${min} to ${max}` : ` of ${min} or more`}.` : hint}</small></label>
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
  return <section className="f27-card f27-req" aria-label="Roster requirements">
    <header className="f27-actions" style={{ justifyContent: 'space-between' }}>
      <h3>Roster requirements</h3>
      <button type="button" className="f27-btn f27-quiet" aria-expanded={open} onClick={() => setOpen(v => !v)}>{open ? 'Collapse' : 'Expand'}</button>
    </header>
    {!open && <p className="f27-muted">{count} {count === 1 ? 'alliance' : 'alliances'} · {e.targetParticipants} participants · {e.targetLeaders} rally leaders · {e.minNorah} Norah L5</p>}
    {open && <div style={{ display: 'grid', gap: 14 }}>
      <label className="f27-field">How many alliances will be entering?
        <select value={count} onChange={ev => changeCount(Number(ev.target.value))} aria-describedby="alliance-help">
          {options.map((_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}</select>
        <small id="alliance-help">One count for the whole plan. Up to {options.length} alliances are in this event.</small></label>
      {confirm && <div className="f27-banner" role="alertdialog" aria-label="Confirm alliance count"><span>{confirm.text}</span>
        <button type="button" className="f27-btn f27-primary" onClick={() => { actFn(p => reduce(p, { type: 'setAllianceCount', args: [confirm.n, true] })); setConfirm(null) }}>Confirm change</button>
        <button type="button" className="f27-btn" onClick={() => setConfirm(null)}>Keep {count}</button></div>}
      <div><b>Maximum capacity: {max}</b> <small className="f27-muted">{count} × {CAPACITY_PER_ALLIANCE} places</small>
        <div className="f27-capbar" role="img" aria-label={perAlliance.map(x => `${x.a} ${x.n} of ${CAPACITY_PER_ALLIANCE}`).join(', ')}>
          {perAlliance.map(x => <span key={x.a} title={`${x.a}: ${x.n}/${CAPACITY_PER_ALLIANCE}`}><i style={{ width: `${Math.min(100, 100 * x.n / CAPACITY_PER_ALLIANCE)}%` }}/><em>{x.a} {x.n}/{CAPACITY_PER_ALLIANCE}</em></span>)}</div></div>
      <div className="f27-weights">
        <div><NumberField id="req-participants" label="Target participants" value={e.targetParticipants} min={1} max={max} hint={`Includes rally leaders. ${shortlisted} shortlisted now.`} onCommit={n => act('setEvent', { targetParticipants: n })}/>
          <button type="button" className="f27-btn f27-quiet" disabled={e.targetParticipants === max} onClick={() => act('setEvent', { targetParticipants: max })}>Use maximum ({max})</button></div>
        <NumberField id="req-leaders" label="Rally leaders" value={e.targetLeaders} min={0} max={e.targetParticipants} hint="Counted within the participants." onCommit={n => act('setEvent', { targetLeaders: n })}/>
        <NumberField id="req-norah" label="Norah L5 joiners" value={e.minNorah} min={0} max={e.targetParticipants} hint="Counted within the participants, never twice." onCommit={n => act('setEvent', { minNorah: n })}/>
      </div>
      {impossible.map(t => <p key={t} role="alert" className="f27-error">{t}</p>)}
    </div>}
  </section>
}

function Scoring({ plan, act, say }) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(null)
  const pct = displayPercents(plan.weights)
  const start = () => { setDraft({ weights: { ...plan.weights }, meat: formatAmount(plan.healingTargets.meat), wood: formatAmount(plan.healingTargets.wood) }); setEditing(true) }
  let problem = '', preview = null
  if (draft) {
    try { normaliseWeights(draft.weights); preview = displayPercents(draft.weights) } catch (err) { problem = err.message }
    for (const k of ['meat', 'wood']) { const v = parseAmount(draft[k]); if (!problem && (v == null || v <= 0)) problem = `Enter a ${k} target above zero, like 500M or 1.5B.` }
  }
  const save = () => {
    if (act('setWeights', draft.weights, { meat: parseAmount(draft.meat), wood: parseAmount(draft.wood) })) { setEditing(false); say('Scoring saved. Scores updated; your manual choices were not changed.') }
  }
  return <section className="f27-card" aria-label="Selection scoring">
    <header className="f27-actions" style={{ justifyContent: 'space-between' }}><h3>Selection scoring</h3>
      {!editing && <button type="button" className="f27-btn f27-quiet" onClick={start}>Edit weights</button>}</header>
    <div className="f27-wbar" role="img" aria-label={METRICS.map(m => `${LABELS[m.key]} ${pct[m.key]}%`).join(', ')}>
      {METRICS.map((m, i) => <span key={m.key} className={`f27-w${i}`} style={{ flexGrow: Math.max(pct[m.key], 0.0001) }}/>)}</div>
    <ul className="f27-wlegend">{METRICS.map((m, i) => <li key={m.key}><i className={`f27-w${i}`} aria-hidden="true"/>{LABELS[m.key]} <b>{pct[m.key]}%</b></li>)}</ul>
    <p className="f27-muted"><small>Healing targets: {amount(plan.healingTargets.meat)} meat · {amount(plan.healingTargets.wood)} wood. Strategic qualifications (leader suitability, Norah, voice, troop qualifications) are shown separately and never weighted.</small></p>
    {editing && draft && <div style={{ display: 'grid', gap: 12 }}>
      <div className="f27-weights">
        {METRICS.map(m => <label key={m.key}>{LABELS[m.key]}{preview && <b style={{ color: 'var(--gold)' }}> {preview[m.key]}%</b>}
          <input type="number" min="0" step="1" inputMode="numeric" value={draft.weights[m.key]} aria-describedby={`w-${m.key}`}
            onChange={e => setDraft(d => ({ ...d, weights: { ...d.weights, [m.key]: e.target.value === '' ? '' : Number(e.target.value) } }))}/><small id={`w-${m.key}`}>{m.help}</small></label>)}
      </div>
      <div className="f27-weights">
        {['meat', 'wood'].map(k => <label key={k}>{k === 'meat' ? 'Meat' : 'Wood'} target<input type="text" inputMode="decimal" value={draft[k]} onChange={e => setDraft(d => ({ ...d, [k]: e.target.value }))}/>
          <small>Use M or B, like 500M. A scoring threshold, not an entry rule. Above target earns no bonus.</small></label>)}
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
    <span className="f27-bar-track"><span className={`f27-bar-fill ${c.key === 'healing' ? 'f27-fill-gold' : 'f27-fill-green'}`} style={{ width: `${c.value ?? 0}%`, opacity: c.missing ? 0.25 : 1 }}/></span>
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

function Applicant({ player, plan, score, status, derived, objective, onStatus, onLock, locked, onLeader, selected, onSelect, expanded, onExpand, reasons }) {
  const av = availabilityText(player, plan.event.battle)
  const tiers = [['INF', player.troops?.infantry], ['LAN', player.troops?.lancer], ['MM', player.troops?.marksman]]
  const detail = healingDetail(player, plan.healingTargets)
  const hid = `bd-${player.id}`
  return <article className={`f27-acard${selected ? ' is-selected' : ''}`} data-player={player.id} data-status={status}>
    <div className="f27-acard-top">
      <label className="f27-pick"><input type="checkbox" checked={selected} onChange={onSelect} aria-label={`Select ${player.username}`}/></label>
      <span className="f27-avatar" aria-hidden="true">{(player.username || '?')[0].toUpperCase()}</span>
      <div className="f27-aname"><b>{player.username}{locked ? ' 🔒' : ''}</b><small>{[player.homeAlliance, objective ? `Leads ${objective.name}` : player.potentialLeader ? 'Rally leader candidate' : null].filter(Boolean).join(' · ') || 'No alliance given'}</small></div>
      <div className="f27-ascore" aria-label={`Suitability ${fixed1(score.score)} out of 100`}><b>{Math.round(score.score)}</b><i>/100</i><small>Suitability{!score.comparable ? ' · limited data' : ''}</small></div>
    </div>
    <dl className="f27-agrid">
      <div><dt>Lab rank</dt><dd>{player.labRank != null ? `#${player.labRank}` : player.labScore != null ? `Score ${player.labScore}` : 'not shared'}</dd></div>
      <div><dt>City power</dt><dd>{player.cityPower == null ? 'not shared' : formatAmount(player.cityPower)}</dd></div>
      <div><dt>Availability</dt><dd className={av.kind === 'full' ? 'f27-ok' : ''}>{av.text}</dd></div>
      <div><dt>Healing resources</dt><dd className={detail.complete ? '' : 'f27-warn'}>🥩 {amount(player.meat)} · 🪵 {amount(player.wood)}</dd></div>
    </dl>
    <div className="f27-card-line">{tiers.map(([k, t]) => <Chip key={k} kind={isHelios(t) ? 'info' : 'plain'}>{isHelios(t) ? `Helios ${k}` : `${t ?? '—'} ${k}`}</Chip>)}</div>
    <p className="f27-quals">{player.norahL5 === true ? <span className="f27-ok">Norah L5</span> : player.norahL5 === false ? <span>No Norah L5</span> : <span className="f27-warn">Norah not confirmed</span>}
      {' '}<span>{player.voice === true ? '🎧 Voice chat' : player.voice === false ? 'No voice chat' : 'Voice not told'}</span></p>
    <button type="button" className="f27-bdtoggle" aria-expanded={expanded} aria-controls={hid} onClick={onExpand}>Score breakdown <span aria-hidden="true">{expanded ? '⌃' : '⌄'}</span></button>
    {expanded && <div id={hid}><Breakdown player={player} score={score} plan={plan}/>{reasons.length > 0 && <ul className="f27-muted" style={{ paddingLeft: 18 }}>{reasons.map(r => <li key={r}>{r}</li>)}</ul>}</div>}
    <div className="f27-actions f27-acard-actions">
      <label>Status<select value={status} onChange={ev => onStatus(ev.target.value)} aria-label={`Status for ${player.username}`}>{STATUSES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
      {status === 'shortlisted' && <label>Rally leader<select value={objective?.id ?? ''} onChange={ev => onLeader(ev.target.value)} aria-label={`Rally leader job for ${player.username}`}>
        <option value="">Not a rally leader</option>{plan.objectives.map(o => <option key={o.id} value={o.id}>Leads {o.name}</option>)}</select></label>}
      <button type="button" className="f27-lock" aria-pressed={locked} onClick={onLock}>{locked ? '🔒 Locked' : 'Lock'}</button>
    </div>
  </article>
}

export function Selection({ stage }) {
  const { plan, act, actFn, say, scores, derived, mode, open, reading, setReading, reduce, undo, redo, canUndo, canRedo } = usePlan()
  const [view, setView] = useState('applicants')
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
      if (f.alliance && p.homeAlliance !== f.alliance) return false
      if (f.healing) { const d = healingDetail(p, plan.healingTargets)
        if (f.healing === 'met' && d.status !== 'met') return false
        if (f.healing === 'below-meat' && !(d.complete && d.meat.attainment < 1)) return false
        if (f.healing === 'below-wood' && !(d.complete && d.wood.attainment < 1)) return false
        if (f.healing === 'missing' && d.complete) return false }
      return true
    })
    return list.sort((a, b) => sortFns[sort](a, b) || a.id.localeCompare(b.id))
  }, [plan.players, plan.healingTargets, sel, nav, query, filters, sort, scores, derived.leaderIds, e.battle])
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
  const askRecommend = () => hasList ? setConfirmRegen(true) : recommend()

  const criteria = [
    { text: `${e.alliances.length} ${e.alliances.length === 1 ? 'alliance' : 'alliances'} entering`, met: e.alliances.length >= 1 },
    { text: `${sel.participants.length} of ${e.targetParticipants} shortlisted`, met: sel.participants.length > 0 && sel.participants.length <= max && sel.participants.length >= Math.min(e.targetParticipants, max) },
    { text: `${confirmedLeaders} of ${leaderNeed} rally leaders confirmed`, met: confirmedLeaders >= leaderNeed && plan.objectives.every(o => plan.leaders[o.id]?.primary) },
    { text: `${summary.norah} of ${e.minNorah} Norah L5 confirmed`, met: summary.norah >= e.minNorah },
    { text: `Within capacity (${sel.participants.length}/${max})`, met: sel.participants.length <= max },
  ]
  const ready = criteria.every(c => c.met)
  const next = <button type="button" className="f27-btn f27-primary" onClick={() => open('teams')}>Continue to Teams →</button>
  const scoresList = sel.participants.map(id => scores.get(id)?.score).filter(x => x != null)
  const topRef = useRef(null)

  return <Page id="selection" stageNumber={2} status={stage.status === 'done' ? 'Done' : undefined} mode={mode} onOverview={() => open('home')} reading={reading} onReading={setReading} primary={null} criteria={null}>
    <RosterRequirements plan={plan} act={act} actFn={actFn} reduce={reduce} derived={derived}/>
    <Scoring plan={plan} act={act} say={say}/>
    <section className="f27-hstats f27-sstats" aria-label="Roster progress">
      {[['Applicants', counts.all, null], ['Shortlisted', sel.participants.length, e.targetParticipants], ['Rally leaders confirmed', confirmedLeaders, leaderNeed], ['Norah L5', summary.norah, e.minNorah]].map(([label, v, t]) =>
        <div key={label}><b className={t != null && v >= t ? 'is-met' : ''}>{v}{t != null && <i>/{t}</i>}</b><span>{label}</span></div>)}
    </section>
    {stale && <div className="f27-banner" role="status"><span><b>Requirements or scoring changed.</b> The recommendation below used the old ones. Your manual and approved choices were not touched.</span><button type="button" className="f27-btn" onClick={askRecommend}>Recommend again</button></div>}
    <div className="f27-actions" style={{ alignItems: 'center' }}>
      <button type="button" className="f27-btn f27-primary" onClick={askRecommend}>{hasList ? 'Recommend again' : 'Recommend shortlist'}</button>
      <small className="f27-muted">Recommendations must be reviewed before approval.</small></div>
    {!hasList && feasibility.length > 0 && <ul className="f27-warnlist" aria-label="Before recommending">{feasibility.map(t => <li key={t}>{t}</li>)}</ul>}
    {confirmRegen && <div className="f27-banner" role="alertdialog" aria-label="Confirm new recommendation"><span>This replaces the current recommendation. Players you set yourself ({sel.kept.length} kept, {sel.excluded.length} rejected) and locked players are kept as they are. Nothing is approved or rejected automatically.</span>
      <button type="button" className="f27-btn f27-primary" onClick={recommend}>Recommend again</button><button type="button" className="f27-btn" onClick={() => setConfirmRegen(false)}>Cancel</button></div>}
    {hasList && <section className="f27-card" aria-label="Roster assessment"><h3>Roster assessment</h3>
      <ul className="f27-assess">
        <li><b>{sel.participants.length}</b> shortlisted of {e.targetParticipants} · capacity {sel.participants.length}/{max}</li>
        {scoresList.length > 0 && <li>Suitability average <b>{fixed1(scoresList.reduce((a, b) => a + b, 0) / scoresList.length)}</b> · range {fixed1(Math.min(...scoresList))}–{fixed1(Math.max(...scoresList))}</li>}
        <li>{summary.leaders} potential rally leaders · {summary.norah} Norah L5 · {summary.fullBattle} free for the whole battle · {sel.waitlist.length} waitlisted</li>
        {(sel.shortfalls ?? []).map(s => <li key={s.key} className="f27-warn">{s.text}</li>)}
        {Object.values(sel.reasons).flat().filter(r => r.startsWith('Chosen over')).slice(0, 3).map(r => <li key={r} className="f27-muted">Compromise: {r}</li>)}
      </ul></section>}

    <div className="f27-seg" role="group" aria-label="Registration view">
      <button type="button" aria-pressed={view === 'applicants'} onClick={() => setView('applicants')}>Applicants</button>
      <button type="button" aria-pressed={view === 'leaders'} onClick={() => setView('leaders')}>Rally leaders {confirmedLeaders}</button>
    </div>
    {view === 'leaders' && <Objectives stage={stage} embedded/>}
    <section aria-label="Applicants" className="f27-list" hidden={view !== 'applicants'} ref={topRef}>
      <div className="f27-actions" style={{ justifyContent: 'space-between', alignItems: 'center' }}><h3>Applicants</h3>
        <span><button type="button" className="f27-btn f27-quiet" disabled={!canUndo} onClick={undo}>Undo</button><button type="button" className="f27-btn f27-quiet" disabled={!canRedo} onClick={redo}>Redo</button></span></div>
      <div className="f27-seg" role="group" aria-label="Show applicants">
        {[['all', 'All'], ['shortlisted', 'Shortlisted'], ['waitlisted', 'Waitlisted'], ['rejected', 'Rejected']].map(([k, label]) => <button key={k} type="button" aria-pressed={nav === k} onClick={() => setNav(k)}>{label} {counts[k]}</button>)}
      </div>
      <div className="f27-searchrow">
        <input type="search" value={query} placeholder="Search players or alliances" aria-label="Search players or alliances" onChange={ev => setQuery(ev.target.value)}/>
        <button type="button" className="f27-btn" aria-expanded={showFilters} aria-controls="f27-filterpanel" onClick={() => setShowFilters(v => !v)}>Filters{activeFilters.length ? ` · ${activeFilters.length}` : ''}</button>
      </div>
      <label className="f27-sortrow">Sort by<select value={sort} onChange={ev => setSort(ev.target.value)}>{SORTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
      {showFilters && <div id="f27-filterpanel" className="f27-card f27-filterpanel">
        {[['unreviewed', `Unreviewed (${counts.unreviewed})`], ['potential', 'Potential rally leaders'], ['confirmed', 'Confirmed rally leaders'], ['norah', 'Norah L5'], ['helios', 'Helios troops'], ['full', 'Full battle'], ['missing', 'Missing information']].map(([k, l]) =>
          <label key={k} className="f27-check"><input type="checkbox" checked={filters[k]} onChange={ev => setFilters(f => ({ ...f, [k]: ev.target.checked }))}/>{l}</label>)}
        <label>Alliance<select value={filters.alliance} onChange={ev => setFilters(f => ({ ...f, alliance: ev.target.value }))}><option value="">Any</option>{alliancesAvailable.map(a => <option key={a}>{a}</option>)}</select></label>
        <label>Healing<select value={filters.healing} onChange={ev => setFilters(f => ({ ...f, healing: ev.target.value }))}><option value="">Any</option><option value="met">Both targets met</option><option value="below-meat">Below meat target</option><option value="below-wood">Below wood target</option><option value="missing">Missing meat or wood</option></select></label>
        <p className="f27-muted"><small>Filtering and sorting never change anyone's status.</small></p>
      </div>}
      {activeFilters.length > 0 && <p className="f27-chiprow" aria-label="Active filters">{activeFilters.map(f => <Chip key={f}>{f}</Chip>)}<button type="button" className="f27-btn f27-quiet" onClick={() => setFilters(NO_FILTERS)}>Reset filters</button></p>}
      <p role="status" className="f27-muted">{visible.length} shown</p>
      {picked.length > 0 && <div className="f27-actions f27-bulk" role="group" aria-label="Bulk actions"><b>{picked.length} selected</b>
        <button type="button" className="f27-btn" onClick={() => bulk('shortlisted')}>Shortlist</button><button type="button" className="f27-btn" onClick={() => bulk('waitlisted')}>Waitlist</button>
        <button type="button" className="f27-btn" onClick={() => bulk('rejected')}>Reject</button><button type="button" className="f27-btn" onClick={() => bulk('unreviewed')}>Unreviewed</button><button type="button" className="f27-btn f27-quiet" onClick={() => setPicked([])}>Clear</button></div>}
      {visible.slice(0, limit).map(p => <Applicant key={p.id} player={p} plan={plan} score={scores.get(p.id)} status={statusOf(sel, p.id)} derived={derived} objective={objectiveOf(p.id)}
        onStatus={s => act('setParticipantState', p.id, s)} locked={plan.locks.players.includes(p.id)} onLock={() => act('setLock', 'players', p.id, !plan.locks.players.includes(p.id))}
        onLeader={o => makeLeader(p.id, o)} selected={picked.includes(p.id)} onSelect={() => setPicked(s => s.includes(p.id) ? s.filter(x => x !== p.id) : [...s, p.id])}
        expanded={!!expanded[p.id]} onExpand={() => setExpanded(x => ({ ...x, [p.id]: !x[p.id] }))} reasons={sel.reasons[p.id] ?? []}/>)}
      {!visible.length && <p className="f27-empty">No applicants match. {activeFilters.length || query ? 'Try resetting the filters.' : ''}</p>}
      {visible.length > limit && <button type="button" className="f27-btn" onClick={() => setLimit(l => l + 30)}>Show 30 more ({visible.length - limit} left)</button>}
    </section>

    <section className="f27-card" aria-label="Complete registration"><h3>Complete registration</h3>
      <ul className="f27-criteria-list">{criteria.map(c => <li key={c.text} data-met={c.met}><span aria-hidden="true">{c.met ? '✓' : '○'}</span> {c.text}<span className="f27-sr"> {c.met ? 'done' : 'not yet'}</span></li>)}</ul>
      <div className="f27-actions">
        {!sel.approved
          ? <button type="button" className="f27-btn f27-primary" disabled={!ready} onClick={() => act('approveSelection') && say('Roster approved.')}>Approve roster</button>
          : next}
        {!sel.approved && !ready && <small className="f27-muted">Meet every requirement above to approve. An empty waitlist never blocks approval.</small>}
        {sel.approved && <small className="f27-muted">Roster approved. Changing a status, target or alliance count asks for approval again; teams are kept and marked for review.</small>}
      </div>
    </section>
  </Page>
}
