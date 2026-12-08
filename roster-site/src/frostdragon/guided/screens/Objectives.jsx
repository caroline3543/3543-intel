import { useMemo, useState } from 'react'
import { usePlan } from '../context.js'
import { DropZone, Page, PlayerRow, SelectionTray, SlotStrip, useMover, Chip } from '../ui.jsx'
import { OBJECTIVE_CATALOG, objectiveImpact } from '../plan.js'
import { suggestLeaders, substitutesFor, coverageGaps } from '../suggest.js'
import { activeLeaderAt, availabilityFor } from '../readiness.js'
import { battleSlots, clock, clockRange, mergeWindows, SLOT } from '../time.js'

const times = battle => { const out = []; for (let t = battle.start; t <= battle.end; t += SLOT) out.push(t); return out }

function firstGap(plan, objectiveId) {
  const slots = battleSlots(plan.event.battle)
  const gaps = slots.filter(s => { const a = activeLeaderAt(plan, objectiveId, s); return !a })
  if (!gaps.length) return { from: plan.event.battle.start, to: plan.event.battle.end }
  let to = gaps[0].end
  for (const g of gaps.slice(1)) { if (g.start === to) to = g.end; else break }
  return { from: gaps[0].start, to }
}

function Timeline({ plan, objective }) {
  const slots = battleSlots(plan.event.battle)
  return <div className="f27-strip" role="img" aria-label={`${objective.name} leader coverage by half hour`}>
    {slots.map(s => {
      const a = activeLeaderAt(plan, objective.id, s)
      const kind = !a ? 'none' : availabilityFor(plan, plan.players.find(p => p.id === a.leaderId), s)
      return <span key={s.start} className={`f27-cell f27-cell-${kind}`} title={`${clockRange(s)} UTC: ${!a ? 'no leader' : kind === 'full' ? 'covered' : kind === 'unknown' ? 'times not confirmed' : 'leader away'}`}/>
    })}
  </div>
}

const SUPPORT = [
  ['dragonite', 'Dragonite', 'Someone handles Dragonite for the alliance.'],
  ['reinforcements', 'Reinforcements', 'Players garrison and reinforce instead of leading.'],
  ['flexible', 'Flexible support', 'Players fill gaps wherever needed.'],
  ['personalPoints', 'Personal points only', 'Players who just score personal points. Needs no rally leader.'],
]

// Step 0: what are we doing? Every objective is independent. Switching one off keeps its work so it can come back.
function Strategy({ plan, act, byId, say }) {
  const [pending, setPending] = useState(null)
  const active = new Set(plan.objectives.map(o => o.id))
  const toggle = id => {
    if (!active.has(id)) return act('setObjectiveActive', id, true)
    const impact = objectiveImpact(plan, id)
    if (impact.hasWork) setPending({ id, impact }); else act('setObjectiveActive', id, false)
  }
  const nameOf = id => byId.get(id)?.username ?? id
  const impact = pending?.impact
  const spireAlliance = id => { const lead = plan.leaders[id]?.primary; return lead ? plan.teams[lead]?.alliance ?? null : null }
  const none = plan.objectives.length === 0 && !SUPPORT.some(([k]) => plan.support[k])
  return <section className="f27-card f27-setup" aria-label="What are you attacking?">
    <h3>First: what is the plan?</h3>
    <p className="f27-muted">Switch on any mix of objectives. The Capital is optional, and so is every spire. The strongest leader is proposed for the Capital when it is on, then the next strongest for each spire.</p>
    <div className="f27-spires" role="group" aria-label="Objectives to attack">
      {OBJECTIVE_CATALOG.map(o => { const on = active.has(o.id); return <button key={o.id} type="button" aria-pressed={on} onClick={() => toggle(o.id)}>{on ? '✓ ' : ''}{o.name}</button> })}
    </div>
    {OBJECTIVE_CATALOG.map(o => active.has(o.id) && <details key={o.id} className="f27-muted"><summary>About {o.name}</summary>
      <ul style={{ paddingLeft: 18 }}><li><b>Buff:</b> {o.buff}</li><li><b>Duration:</b> {o.duration}</li><li><b>Who benefits:</b> {o.beneficiary}</li><li><b>Why:</b> {o.purpose}</li>
        {o.kind === 'spire' && <li><b>Potential buff for:</b> {spireAlliance(o.id) ?? 'not known until its leader team is placed in an alliance'}. Potential only: buffs are not guaranteed or simultaneous.</li>}</ul>
      <small>Provisional: these details come from the V2.6 handover and are not yet verified in the game.</small></details>)}
    <fieldset className="f27-support"><legend>Support jobs (optional)</legend>
      {SUPPORT.map(([k, label, hint]) => <label key={k} className="f27-check"><input type="checkbox" checked={plan.support[k]} onChange={ev => act('setSupport', { [k]: ev.target.checked })}/> <b>{label}</b> <small className="f27-muted">{hint}</small></label>)}
    </fieldset>
    {active.has('capital') && <label>Tyrant candidate (optional){' '}<select value={plan.tyrant?.candidateId ?? ''} onChange={ev => act('setTyrantCandidate', ev.target.value || null)}>
      <option value="">No candidate yet</option>{plan.selection.participants.map(id => <option key={id} value={id}>{nameOf(id)}</option>)}</select>
      <small className="f27-muted"> Occupation credit goes to the rally captain, so the candidate should lead the Capital.</small></label>}
    <small role="status">{none ? 'Nothing is planned yet. Choose an objective or a support job.' : `${plan.objectives.length} objective${plan.objectives.length === 1 ? '' : 's'}, ${plan.objectives.length} primary leader${plan.objectives.length === 1 ? '' : 's'} needed.`}</small>
    {pending && <div className="f27-card" role="alertdialog" aria-label="Switch off this objective?"><b>Switch off {plan.objectives.find(o => o.id === pending.id)?.name}?</b>
      <ul style={{ paddingLeft: 18 }}><li>{impact.leaders.length} leader assignment{impact.leaders.length === 1 ? '' : 's'}: {impact.leaders.map(nameOf).join(', ') || 'none'}</li>
        <li>{impact.members.length} team member{impact.members.length === 1 ? '' : 's'} return to unallocated</li><li>Alliances affected: {impact.alliances.join(', ') || 'none'}</li></ul>
      <small className="f27-muted">Nothing is deleted. Switching it back on restores whoever is still free.</small>
      <div className="f27-actions"><button type="button" className="f27-btn" onClick={() => setPending(null)}>Cancel</button>
        <button type="button" className="f27-btn f27-primary" onClick={() => { act('setObjectiveActive', pending.id, false); setPending(null) }}>Switch off</button></div></div>}
  </section>
}

export function Objectives({ stage }) {
  const { plan, act, actFn, say, derived, analysis, scores, mode, open, reading, setReading, reduce } = usePlan()
  const [pickRole, setPickRole] = useState({})
  const [why, setWhy] = useState([])
  const e = plan.event
  const byId = derived.byId
  const mover = useMover((ids, dest) => {
    if (dest.kind === 'unassign') { let ok = true; for (const id of ids) ok = act('unassignLeader', id) && ok; return ok }
    if (ids.length !== 1) { say('Move one leader at a time into an objective.', 'error'); return false }
    const range = dest.role === 'handover' ? firstGap(plan, dest.objectiveId) : {}
    const w = pickRole[dest.objectiveId]
    return act('assignLeader', { objectiveId: dest.objectiveId, leaderId: ids[0], role: dest.role, ...(dest.role === 'handover' ? { from: dest.from ?? w?.from ?? range.from, to: dest.to ?? w?.to ?? range.to } : {}) })
  })
  const unassigned = derived.unassignedLeaders.map(id => byId.get(id))
  const promotable = plan.selection.participants.filter(id => !derived.leaderIds.has(id) && !byId.get(id).potentialLeader && !plan.extraLeaders.includes(id)).map(id => byId.get(id))
  const gaps = analysis.exceptions.filter(x => x.stage === 'objectives')
  const approvedSel = plan.selection.approved
  const slotSelected = mover.selected.length === 1 ? mover.selected[0] : null

  const suggest = () => {
    const { proposals } = suggestLeaders(plan)
    if (!proposals.length) { say('No unassigned leaders to place. Add potential leaders on the Participants step.', 'error'); return }
    setWhy(proposals)
    actFn(p => proposals.reduce((cur, pr) => reduce(cur, { type: 'assignLeader', args: [pr] }), p), `Suggested ${proposals.length} leader assignments. Check the gaps below.`)
  }
  const primary = !approvedSel
    ? <button type="button" className="f27-btn f27-primary" onClick={() => open('selection')}>Approve participants first →</button>
    : stage.criteria.every(c => c.met)
      ? <button type="button" className="f27-btn f27-primary" onClick={() => open('teams')}>Next: Build rally teams →</button>
      : <button type="button" className="f27-btn f27-primary" onClick={suggest} disabled={!unassigned.length}>Suggest leaders</button>

  const allSubs = useMemo(() => Object.fromEntries(plan.objectives.map(o => [o.id, substitutesFor(plan, o.id)])), [plan])
  // Every place a leader can go, in plain words. Used by the inline "Assign to" bar and by the phone sheet.
  const destinations = leaderId => {
    const out = []
    for (const o of plan.objectives) {
      const cfg = plan.leaders[o.id] ?? { primary: null, handovers: [], flexible: [] }
      const here = cfg.primary === leaderId ? 'primary' : cfg.handovers.some(h => h.leaderId === leaderId) ? 'handover' : cfg.flexible.includes(leaderId) ? 'flexible' : null
      if (here !== 'primary') out.push({ group: o.name, label: cfg.primary ? `Lead ${o.name} (replaces ${byId.get(cfg.primary)?.username})` : `Lead ${o.name}`, hint: cfg.primary ? 'Makes them primary; the current primary becomes unassigned' : 'Primary leader', dest: { objectiveId: o.id, role: 'primary' } })
      for (const g of coverageGaps(plan, o.id)) if (here !== 'handover') out.push({ group: o.name, label: `Replace ${clockRange({ start: g.from, end: g.to })} UTC`, hint: 'Scheduled replacement for a gap', dest: { objectiveId: o.id, role: 'handover', from: g.from, to: g.to } })
      if (here !== 'flexible' && here !== 'primary') out.push({ group: o.name, label: `Flexible support for ${o.name}`, hint: 'Conditional help, not a scheduled takeover', dest: { objectiveId: o.id, role: 'flexible' } })
    }
    if (derived.leaderIds.has(leaderId)) out.push({ group: 'Not leading', label: 'Unassign', hint: 'Their team returns to the unallocated pool', dest: { kind: 'unassign' } })
    return out
  }
  const assignBar = id => {
    const list = destinations(id)
    const assigned = derived.leaderIds.has(id)
    return <label className={`f27-assign${assigned ? ' is-assigned' : ''}`}>{assigned ? 'Change job' : 'Assign to a job'}
      <select value="" aria-label={`Assign ${byId.get(id).username}`} onChange={ev => { if (ev.target.value === '') return; const d = list[Number(ev.target.value)]; ev.target.value = ''; if (d) mover.moveOne(id, d.dest) }}>
        <option value="">{assigned ? 'Choose a new job…' : 'Choose a job…'}</option>
        {[...new Set(list.map(d => d.group))].map(g => <optgroup key={g} label={g}>{list.map((d, i) => d.group === g && <option key={i} value={i}>{d.label}</option>)}</optgroup>)}
      </select></label>
  }
  const canCover = id => plan.objectives.flatMap(o => (allSubs[o.id]?.gaps ?? []).filter(g => g.candidates.includes(id)).map(g => ({ o, g }))).slice(0, 2)
  const leaderCard = (id, extra) => { const p = byId.get(id); return <PlayerRow key={id} player={p} battle={e.battle} score={scores.get(id)} selected={mover.selected.includes(id)} onToggle={() => mover.toggle(id)} rowProps={mover.rowProps(id)}
    locked={plan.locks.players.includes(id)} onLock={() => act('setLock', 'players', id, !plan.locks.players.includes(id))}>{extra}{!derived.leaderIds.has(id) && canCover(id).map(({ o, g }) => <div key={o.id + g.from} className="f27-cover">✓ Can cover {o.name} {clockRange({ start: g.from, end: g.to })} UTC</div>)}{assignBar(id)}<SlotStrip plan={plan} windows={mergeWindows(p.availability, e.battle)} label={`${p.username} availability by half hour`}/></PlayerRow> }

  return <Page id="objectives" stageNumber={2} status={stage.status === 'done' ? 'Done' : undefined} mode={mode} onOverview={() => open('home')} reading={reading} onReading={setReading} primary={primary} criteria={stage.criteria}>
    <Strategy plan={plan} act={act} byId={byId} say={say}/>
    <h3 style={{ margin: '14px 0 6px' }}>Then: put a leader on each one</h3>
    {why.length > 0 && <details className="f27-card" open><summary><b>Why these leaders?</b> ({why.length} suggestions)</summary>
      <ul style={{ paddingLeft: 18 }}>{why.map((p, i) => <li key={i}><b>{plan.objectives.find(o => o.id === p.objectiveId)?.name ?? p.objectiveId}</b> · {byId.get(p.leaderId)?.username} ({p.role === 'handover' ? `replacement ${clockRange({ start: p.from, end: p.to })} UTC` : p.role}): {p.reason}</li>)}</ul>
      <small className="f27-muted">These are proposals. Change any of them with the Assign bar on a card.</small></details>}
    <div className="f27-three">
      <DropZone id="unassigned" over={mover.over} props={mover.zoneProps('unassigned', { kind: 'unassign' })} title="Unassigned leaders" count={unassigned.length} empty={approvedSel ? 'Every potential leader has a job.' : 'Approve participants first.'}
        actions={promotable.length > 0 && <select aria-label="Make another participant a leader candidate" value="" onChange={ev => ev.target.value && act('promoteLeader', ev.target.value)} style={{ maxWidth: 190 }}>
          <option value="">Add another leader…</option>{promotable.slice(0, 80).map(p => <option key={p.id} value={p.id}>{p.username}</option>)}</select>}>
        {unassigned.length ? <div className="f27-list">{unassigned.map(p => leaderCard(p.id))}</div> : null}
      </DropZone>
      <div className="f27-list">
        {plan.objectives.map(o => {
          const cfg = plan.leaders[o.id] ?? { primary: null, handovers: [], flexible: [] }
          const w = pickRole[o.id] ?? firstGap(plan, o.id)
          const mine = gaps.filter(g => g.objective === o.id)
          return <section key={o.id} className="f27-card" aria-label={o.name}>
            <header className="f27-zone" style={{ background: 'none', padding: 0, border: 0, minHeight: 0 }}><div className="f27-actions" style={{ justifyContent: 'space-between' }}>
              <h3>{o.name}</h3>{o.kind === 'custom' && <button type="button" className="f27-btn f27-quiet" onClick={() => act('removeObjective', o.id)}>Remove objective</button>}</div></header>
            <Timeline plan={plan} objective={o}/>
            <div className="f27-actions" style={{ justifyContent: 'space-between' }}><small>{clock(e.battle.start)}</small><small>{clock(e.battle.end)} UTC</small></div>
            <Substitutes plan={plan} objective={o} subs={allSubs[o.id]} byId={byId} act={act} hasPrimary={Boolean(cfg.primary)}/>
            {mine.length ? mine.map(g => <p key={g.key} className={g.acknowledged ? 'f27-muted' : 'f27-delta-down'} role="status">{g.acknowledged ? '✓ Reviewed: ' : '⚠ '}{g.title}.{' '}
              {!g.acknowledged && <button type="button" className="f27-btn f27-quiet" onClick={() => { const r = window.prompt('Why is this gap acceptable?'); if (r) act('acknowledge', { key: g.key, reason: r }) }}>Accept gap…</button>}</p>)
              : cfg.primary && <p className="f27-delta-up">✓ Covered for the whole battle.</p>}
            <DropZone id={`${o.id}:primary`} over={mover.over} props={mover.zoneProps(`${o.id}:primary`, { objectiveId: o.id, role: 'primary' })} title="Primary leader" empty="Drop or tap a leader, then choose Make primary."
              actions={slotSelected && <button type="button" className="f27-btn" onClick={() => mover.moveSelected({ objectiveId: o.id, role: 'primary' })}>Make primary</button>}>
              {cfg.primary ? leaderCard(cfg.primary) : null}</DropZone>
            <DropZone id={`${o.id}:handover`} over={mover.over} props={mover.zoneProps(`${o.id}:handover`, { objectiveId: o.id, role: 'handover' })} title="Scheduled replacements" count={cfg.handovers.length} empty="No handovers. Add one for any time the primary is away."
              actions={slotSelected && <div className="f27-actions">
                <select aria-label="Replacement starts" value={w.from} onChange={ev => setPickRole(r => ({ ...r, [o.id]: { ...w, from: Number(ev.target.value) } }))} style={{ width: 90 }}>{times(e.battle).slice(0, -1).map(t => <option key={t} value={t}>{clock(t)}</option>)}</select>
                <select aria-label="Replacement ends" value={w.to} onChange={ev => setPickRole(r => ({ ...r, [o.id]: { ...w, to: Number(ev.target.value) } }))} style={{ width: 90 }}>{times(e.battle).slice(1).map(t => <option key={t} value={t}>{clock(t)}</option>)}</select>
                <button type="button" className="f27-btn" onClick={() => mover.moveSelected({ objectiveId: o.id, role: 'handover' })}>Schedule replacement</button></div>}>
              {cfg.handovers.length ? cfg.handovers.map(h => <div key={h.leaderId}><Chip kind="info">{clockRange({ start: h.from, end: h.to })} UTC</Chip>{leaderCard(h.leaderId)}</div>) : null}</DropZone>
            <DropZone id={`${o.id}:flex`} over={mover.over} props={mover.zoneProps(`${o.id}:flex`, { objectiveId: o.id, role: 'flexible' })} title="Flexible support" count={cfg.flexible.length} empty="Optional. Conditional help, not a scheduled takeover."
              actions={slotSelected && <button type="button" className="f27-btn" onClick={() => mover.moveSelected({ objectiveId: o.id, role: 'flexible' })}>Add flexible support</button>}>
              {cfg.flexible.length ? cfg.flexible.map(id => leaderCard(id)) : null}</DropZone>
          </section>
        })}
        <AddObjective onAdd={name => act('addObjective', name)}/>
      </div>
    </div>
    <SelectionTray selected={mover.selected} names={mover.selected.map(id => byId.get(id)?.username)} onClear={mover.clear}
      destinations={mover.selected.length === 1 ? destinations(mover.selected[0]) : undefined} onPick={d => mover.moveSelected(d)} moveTitle="Assign to a job…">
      {mover.selected.length > 1 && <small>Select one leader at a time to assign a job.</small>}
    </SelectionTray>
  </Page>
}

function Substitutes({ plan, objective, subs, byId, act, hasPrimary }) {
  if (!subs) return null
  const name = id => byId.get(id)?.username ?? id
  if (subs.gaps.length) return <div className="f27-subs" aria-label={`Who can stand in for ${objective.name}`}>
    {subs.gaps.map(g => <div key={g.from}>
      <p><b>Nobody confirmed {clockRange({ start: g.from, end: g.to })} UTC.</b>{' '}{g.candidates.length ? 'These leaders can cover all of it:' : 'No leader is confirmed for all of it.'}</p>
      {g.candidates.length > 0 && <div className="f27-actions">{g.candidates.slice(0, 4).map(id => <button key={id} type="button" className="f27-btn"
        onClick={() => act('assignLeader', { objectiveId: objective.id, leaderId: id, role: 'handover', from: g.from, to: g.to })}>+ {name(id)}</button>)}</div>}
      {!g.candidates.length && g.partial.length > 0 && <p className="f27-muted">Closest: {g.partial.map(p => `${name(p.id)} (${p.covers} of ${p.of} half hours)`).join(', ')}. Pair two replacements to cover the gap.</p>}
    </div>)}
  </div>
  if (hasPrimary && subs.backups.length) return <div className="f27-subs" aria-label={`Backups for ${objective.name}`}>
    <p><b>Backups if the primary can’t play:</b></p>
    <div className="f27-actions">{subs.backups.map(b => <button key={b.id} type="button" className="f27-btn" title="Adds as flexible support"
      onClick={() => act('assignLeader', { objectiveId: objective.id, leaderId: b.id, role: 'flexible' })}>+ {name(b.id)} · {b.covers} of {b.of} half hours</button>)}</div>
  </div>
  return null
}

function AddObjective({ onAdd }) {
  const [name, setName] = useState('')
  return <form className="f27-actions" onSubmit={ev => { ev.preventDefault(); if (name.trim() && onAdd(name)) setName('') }}>
    <label style={{ flex: '1 1 200px' }}>Add another objective<input type="text" value={name} maxLength={40} placeholder="e.g. Spire 4" onChange={ev => setName(ev.target.value)}/></label>
    <button type="submit" className="f27-btn" style={{ alignSelf: 'end' }}>Add objective</button>
  </form>
}
