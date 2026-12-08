import { useMemo, useState } from 'react'
import { usePlan } from '../context.js'
import { Bar, Chip, DropZone, Page, SelectionTray, useMover, useWide, fixed1 } from '../ui.jsx'
import { OBJECTIVE_CATALOG } from '../plan.js'
import { STRATEGIES, applyAllianceSuggestion, previewTeamMove, suggestAlliances } from '../alliances.js'

const billions = n => `${(n / 1e9).toFixed(1)}B`

function Impact({ preview, onConfirm, onCancel, name, to }) {
  return <div className="f27-impact" role="region" aria-label="Move impact">
    <b>Moving {name}'s complete team to {to}</b>
    {preview.alliances.filter(a => a.deltaCount !== 0).map(a => <div key={a.alliance}>
      <b>{a.alliance}</b>: {a.before.count} → <b className={a.after.overCapacity ? 'f27-delta-down' : ''}>{a.after.count}</b> of {a.after.capacity} players
      {a.after.overCapacity && <b className="f27-delta-down"> · over capacity</b>}
      <br/><small>Tier Troop Power {fixed1(a.before.tier.total)} → {fixed1(a.after.tier.total)} ({a.deltaTier > 0 ? '+' : ''}{fixed1(a.deltaTier)}) · City Power {billions(a.before.cityPower)} → {billions(a.after.cityPower)} · Norah {a.before.norah} → {a.after.norah}</small></div>)}
    <small>{preview.transfers} of this team would need to transfer from their home alliance.</small>
    <div className="f27-actions"><button type="button" className="f27-btn f27-primary" onClick={onConfirm}>Move team</button><button type="button" className="f27-btn" onClick={onCancel}>Cancel</button></div>
  </div>
}

function Pane({ alliance, plan, derived, mover, active, onPreview, byId }) {
  const stat = derived.allianceStats[alliance]
  const teams = Object.entries(plan.teams).filter(([, t]) => t.alliance === alliance).map(([id]) => id)
  const shared = Object.entries(plan.shared).filter(([, a]) => a === alliance).map(([id]) => byId.get(id))
  const idx = plan.event.alliances.indexOf(alliance)
  const kind = ['blue', 'pink', 'green', 'yellow'][idx % 4]
  return <DropZone id={alliance} over={mover.over} props={mover.zoneProps(alliance, { alliance })} title={`${alliance}${alliance === plan.event.primary ? ' · primary' : ' · support'}`} className={active ? '' : 'f27-hide-narrow'}
    actions={mover.selected.length > 0 && <button type="button" className="f27-btn" onClick={() => onPreview(mover.selected[0], alliance)}>Move selected here</button>}>
    <Bar label="Players" value={stat.count} max={stat.capacity} text={`${stat.count} / ${stat.capacity}`} kind={stat.overCapacity ? 'bad' : kind}/>
    <div className="f27-card-line">
      <span className="f27-ttp"><b>{fixed1(stat.tier.total)}</b><small>Tier Troop Power</small></span>
      <Chip title="Unique members only. Broad development proxy.">City Power {billions(stat.cityPower)}</Chip>
      <Chip kind="info">{stat.norah} Norah L5</Chip>
      <Chip>Helios INF {stat.helios.INF} · LAN {stat.helios.LAN} · MM {stat.helios.MM}</Chip>
    </div>
    <div className="f27-list">
      {teams.map(id => {
        const s = derived.teamStats[id]
        const leader = byId.get(id)
        const locked = plan.locks.teams.includes(id)
        return <article key={id} className={`f27-card f27-team f27-team-${Object.keys(plan.teams).sort().indexOf(id) % 4} ${mover.selected.includes(id) ? 'is-selected' : ''}`} {...mover.rowProps(id)} data-team={id} style={mover.selected.includes(id) ? { outline: '2px solid var(--gold)' } : undefined}>
          <div className="f27-actions" style={{ justifyContent: 'space-between' }}>
            <button type="button" className="f27-btn f27-quiet" style={{ textAlign: 'left', flex: 1 }} aria-pressed={mover.selected.includes(id)} onClick={() => mover.toggle(id)} aria-label={`${mover.selected.includes(id) ? 'Deselect' : 'Select'} ${leader.username}'s team`}>
              <b>{leader.username}'s team</b> <small>· {s.size} players</small></button>
            <button type="button" className="f27-btn f27-quiet" aria-pressed={locked} onClick={() => mover.setLock(id, !locked)}>{locked ? '🔒 Locked' : 'Lock'}</button>
          </div>
          <div className="f27-card-line"><span className="f27-ttp"><b>{fixed1(s.tier.total)}</b><small>Tier Troop Power</small></span><Chip>{s.regularCount + 1} regular</Chip><Chip>{s.dedicatedCount} dedicated · moves with team</Chip><Chip kind={s.norah >= plan.event.norahPerRally ? 'ok' : 'warn'}>{s.norah} Norah L5</Chip><Chip>City {billions(s.cityPower)}</Chip></div>
          <label>Move team to<select value="" aria-label={`Move ${leader.username}'s team to`} onChange={ev => ev.target.value && onPreview(id, ev.target.value)}><option value="">Choose alliance…</option>{plan.event.alliances.filter(a => a !== alliance).map(a => <option key={a} value={a}>{a}</option>)}</select></label>
        </article>
      })}
      {!teams.length && <p className="f27-empty">No teams here yet.</p>}
    </div>
    <details className="f27-more"><summary>Shared support staying in {alliance} ({shared.length})</summary>
      {shared.length ? <ul style={{ paddingLeft: 18, paddingBottom: 8 }}>{shared.map(p => <li key={p.id}>{p.username} <small>· stays when teams move</small></li>)}</ul> : <p className="f27-empty">No shared players.</p>}</details>
  </DropZone>
}

export function Alliances({ stage, embedded = false }) {
  const { plan, act, actFn, say, derived, analysis, mode, open, reading, setReading, reduce } = usePlan()
  const e = plan.event
  const byId = derived.byId
  const [left, setLeft] = useState(e.primary)
  const [right, setRight] = useState(e.alliances.find(a => a !== e.primary) ?? e.primary)
  const [mobile, setMobile] = useState(e.primary)
  const [preview, setPreview] = useState(null)
  const wide = useWide()
  const [suggestion, setSuggestion] = useState(null)
  const unplaced = Object.keys(plan.teams).filter(id => !plan.teams[id].alliance)

  const move = (leaderId, to) => {
    try {
      const p = previewTeamMove(plan, leaderId, to, reduce)
      return { ok: true, p }
    } catch (error) { say(error.message, 'error'); return { ok: false } }
  }
  const mover = useMover((ids, dest) => {
    let ok = true
    for (const id of ids) {
      if (!plan.teams[id]) continue
      const r = move(id, dest.alliance)
      if (!r.ok) { ok = false; continue }
      if (act('setTeamAlliance', id, dest.alliance)) {
        const a = r.p.alliances.find(x => x.alliance === dest.alliance)
        say(`${byId.get(id).username}'s team moved to ${dest.alliance}: now ${a.after.count} of ${a.after.capacity} players.`, 'ok', true)
      } else ok = false
    }
    return ok
  })
  mover.setLock = (id, locked) => act('setLock', 'teams', id, locked)
  const requestMove = (id, to) => { const r = move(id, to); if (r.ok) setPreview({ id, to, p: r.p }) }

  const run = () => { const s = suggestAlliances(plan, plan.strategy); setSuggestion(s) }
  const ok = unplaced.length === 0 && Object.keys(plan.teams).length > 0 && Object.values(derived.allianceStats).every(x => !x.overCapacity)
  const primary = !Object.keys(plan.teams).length
    ? <button type="button" className="f27-btn f27-primary" onClick={() => open('selection')}>Choose rally leaders first →</button>
    : ok && !suggestion ? <button type="button" className="f27-btn f27-primary" onClick={() => open('readiness')}>Next: Check readiness →</button>
      : <button type="button" className="f27-btn f27-primary" onClick={run}>Suggest alliances</button>
  const secondary = ok && !suggestion ? <button type="button" className="f27-btn" onClick={run}>Suggest alliances again</button> : null
  const spireRows = OBJECTIVE_CATALOG.filter(o => o.kind === 'spire' && plan.objectives.some(x => x.id === o.id)).map(o => {
    const lead = plan.leaders[o.id]?.primary
    const holder = lead ? plan.teams[lead]?.alliance ?? null : null
    const target = plan.spireTargets?.[o.id] ?? plan.event.primary
    return { id: o.id, name: o.name, stat: o.stat, color: o.color, holder, target, mismatch: Boolean(holder) && holder !== target }
  })
  const strategy = STRATEGIES.find(s => s.id === plan.strategy)
  const cmp = (r) => r ? `${r.transfers} transfers · lowest half-hour headcount ${Math.min(...Object.values(r.minHead))}` : ''

  const body = <>
  {embedded && <div className="f27-actions"><button type="button" className={`f27-btn${ok ? '' : ' f27-primary'}`} onClick={run} disabled={!Object.keys(plan.teams).length}>Suggest alliances</button></div>}
    <details className="f27-how" aria-label="Choose what matters most"><summary>Balance priority: {strategy.label} (change)</summary>
      <div style={{ display: 'grid', gap: 10, paddingBottom: 12 }}>
      <div className="f27-seg" role="group" aria-label="Strategy" style={{ gridAutoFlow: 'row', gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))' }}>
        {STRATEGIES.map(s => <button key={s.id} type="button" aria-pressed={plan.strategy === s.id} onClick={() => { act('setStrategy', s.id); setSuggestion(null) }}>{s.label}</button>)}
      </div>
      <p className="f27-muted">{strategy.plain}</p></div>
    </details>

    {suggestion && <section className="f27-card" aria-label="Suggested alliances" role="region">
      <h3>Suggestion: {strategy.label}</h3>
      <p>{suggestion.moves.length ? `This moves ${suggestion.moves.length} ${suggestion.moves.length === 1 ? 'team' : 'teams'}.` : 'No team needs to move.'} {suggestion.statusText}</p>
      <table className="f27-table"><thead><tr><th>Plan</th>{e.alliances.map(a => <th key={a}>{a}</th>)}<th>Transfers</th></tr></thead><tbody>
        <tr><td>Simple first-fit</td>{e.alliances.map(a => <td key={a}>{suggestion.baseline.counts[a]} · {fixed1(suggestion.baseline.total[a])}</td>)}<td>{suggestion.baseline.transfers}</td></tr>
        <tr><td><b>Suggested</b></td>{e.alliances.map(a => <td key={a}><b>{suggestion.result.counts[a]} · {fixed1(suggestion.result.total[a])}</b></td>)}<td><b>{suggestion.result.transfers}</b></td></tr>
      </tbody></table>
      <small>Cells show players and combined Tier Troop Power. {suggestion.beatsBaseline ? 'This is better than the simple first-fit plan for what you chose.' : 'This is no better than first-fit for what you chose, so there is little to gain from moving.'}</small>
      {suggestion.moves.length > 0 && <ul style={{ paddingLeft: 18 }}>{suggestion.moves.map(m => <li key={m.leaderId}>{byId.get(m.leaderId).username}'s team: {m.from ?? 'not placed'} → <b>{m.to}</b></li>)}</ul>}
      <div className="f27-actions"><button type="button" className="f27-btn f27-primary" onClick={() => { if (actFn(p => applyAllianceSuggestion(p, suggestion), 'Alliances updated. Undo restores the previous arrangement.')) setSuggestion(null) }}>Apply suggestion</button>
        <button type="button" className="f27-btn" onClick={() => setSuggestion(null)}>Dismiss</button></div>
    </section>}

    {preview && <Impact preview={preview.p} name={byId.get(preview.id).username} to={preview.to}
      onConfirm={() => { const { id, to } = preview; setPreview(null); mover.setSelected(s => s.filter(x => x !== id)); act('setTeamAlliance', id, to) && say(`${byId.get(id).username}'s team moved to ${to}.`, 'ok', true) }} onCancel={() => setPreview(null)}/>}

    {unplaced.length > 0 && <section className="f27-banner" role="status"><span><b>{unplaced.length} {unplaced.length === 1 ? 'team is' : 'teams are'} not in an alliance:</b> {unplaced.map(id => byId.get(id).username).join(', ')}. Use Suggest alliances or move them below.</span></section>}

    {spireRows.length > 0 && <section aria-label="Potential spire buffs"><h3 className="f27-section">Potential spire buffs</h3>
      <div className="f27-rows">{spireRows.map(r => <div key={r.id} className="f27-line f27-static"><span><b>{r.name}</b><small>+20% {r.stat} · alliance-wide · 30 min</small>
        {r.mismatch && <small className="f27-warn">Planned for {r.target}, but the leader's team is in {r.holder}.</small>}</span>
        <b className={`f27-value${r.holder ? '' : ' is-none'}`} style={r.holder ? { color: r.color } : undefined}>{r.holder ?? 'Not placed'}</b></div>)}</div>
      <small className="f27-muted">Potential buffs are not guaranteed or necessarily simultaneous. Mechanics are provisional.{e.alliances.map(a => { const mine = spireRows.filter(r => r.holder === a); return mine.length ? ` ${a}: ${mine.map(r => `+20% ${r.stat}`).join(', ')}.` : '' }).join('')}</small></section>}

    {!wide && <div className="f27-seg" role="group" aria-label="Alliance">{e.alliances.map(a => <button key={a} type="button" aria-pressed={mobile === a} onClick={() => setMobile(a)}>{a}</button>)}</div>}
    {wide
      ? <div className="f27-two">{[[left, setLeft], [right, setRight]].map(([a, set], i) => <div key={i} className="f27-list" style={{ alignContent: 'start' }}>
        <label>Show alliance<select value={a} onChange={ev => set(ev.target.value)} aria-label={`Alliance shown in column ${i + 1}`}>{e.alliances.map(x => <option key={x} value={x}>{x}</option>)}</select></label>
        <Pane alliance={a} plan={plan} derived={derived} mover={mover} active onPreview={requestMove} byId={byId}/></div>)}</div>
      : <Pane alliance={mobile} plan={plan} derived={derived} mover={mover} active onPreview={requestMove} byId={byId}/>}
    <SelectionTray selected={mover.selected} names={mover.selected.map(id => byId.get(id)?.username + "'s team")} onClear={mover.clear}>
      {e.alliances.map(a => <button key={a} type="button" className="f27-btn" onClick={() => requestMove(mover.selected[0], a)}>Move to {a}</button>)}
    </SelectionTray>
  </>
  return embedded ? body : <Page id="alliances" stageNumber={4} status={stage.status === 'done' ? 'Done' : undefined} mode={mode} onOverview={() => open('home')} reading={reading} onReading={setReading} primary={primary} secondary={secondary} criteria={stage.criteria}>{body}</Page>
}
