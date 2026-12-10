import { useMemo, useState } from 'react'
import { usePlan } from '../context.js'
import { Chip, Page } from '../ui.jsx'
import { approvedPlan, allocationTable } from '../approval.js'
import { battleSlots, clock } from '../time.js'

const STATUSES = [['participated', 'Took part'], ['no-show', 'No-show'], ['excused', 'Excused'], ['unknown', 'Unknown']]

export function Battle() {
  const { plan, act, mode, open, reading, setReading } = usePlan()
  const [clockAt, setClockAt] = useState(() => { const now = Date.now(); const b = plan.event.battle; return now >= b.start && now < b.end ? Math.floor(now / 1800000) * 1800000 : b.start })
  const approved = plan.approval ? approvedPlan(plan) : null
  const rows = useMemo(() => plan.approval ? allocationTable(plan) : [], [plan])
  const upcoming = useMemo(() => {
    if (!approved) return []
    const items = []
    for (const o of approved.objectives) {
      const cfg = approved.leaders[o.id]; if (!cfg) continue
      const name = id => plan.players.find(p => p.id === id)?.username ?? id
      for (const h of cfg.handovers) {
        items.push({ at: h.from, text: `${o.name}: ${name(h.leaderId)} takes over from ${cfg.primary ? name(cfg.primary) : 'nobody'}` })
        items.push({ at: h.to, text: `${o.name}: ${name(h.leaderId)} hands back${cfg.primary ? ` to ${name(cfg.primary)}` : ''}` })
      }
    }
    return items.filter(i => i.at >= clockAt).sort((a, b) => a.at - b.at || a.text.localeCompare(b.text))
  }, [approved, clockAt, plan.players])
  const attendance = plan.attendance ?? {}
  const counts = Object.fromEntries(STATUSES.map(([k]) => [k, rows.filter(r => (attendance[r.id] ?? 'unknown') === k).length]))
  const noShowLeaders = rows.filter(r => r.role === 'Rally leader' && attendance[r.id] === 'no-show')
  if (!approved) return <Page id="battle" mode={mode} onOverview={() => open('home')} reading={reading} onReading={setReading}
    primary={<button type="button" className="f27-btn f27-primary" onClick={() => open('approval')}>Approve the plan first →</button>}>
    <p className="f27-empty">Battle day uses the approved plan, so there is nothing to run yet. Handovers and attendance appear here once you approve.</p></Page>
  return <Page id="battle" mode={mode} onOverview={() => open('home')} reading={reading} onReading={setReading}
    primary={<button type="button" className="f27-btn f27-primary" onClick={() => open('approval')}>Back to instructions</button>}>
    <section className="f27-card" aria-label="Upcoming handovers">
      <label>Battle clock (UTC)<select value={clockAt} onChange={ev => setClockAt(Number(ev.target.value))}>{battleSlots(plan.event.battle).map(s => <option key={s.start} value={s.start}>{clock(s.start)} UTC</option>)}</select></label>
      <h3>Coming up</h3>
      {upcoming.length ? <ul style={{ paddingLeft: 18 }}>{upcoming.map(i => <li key={i.text + i.at}><b>{clock(i.at)}</b> {i.text}</li>)}</ul> : <p className="f27-muted">No scheduled handovers after {clock(clockAt)} UTC.</p>}
      {noShowLeaders.length > 0 && <p className="f27-delta-down" role="alert">⚠ Leader no-show: {noShowLeaders.map(r => r.name).join(', ')}. Check the replacements above or the readiness page.</p>}
    </section>
    <section className="f27-card" aria-label="Attendance">
      <h3>Attendance</h3>
      <p role="status">{STATUSES.map(([k, l]) => `${counts[k]} ${l.toLowerCase()}`).join(' · ')}</p>
      <p><small>Scheduled availability is the plan. This list is what actually happened. It is never filled in for you.</small></p>
      <div className="f27-scroll"><table className="f27-table"><thead><tr><th>Player</th><th>Role</th><th>What happened</th><th>History</th></tr></thead><tbody>
        {rows.map(r => <tr key={r.id}><td>{r.name}</td><td>{r.role}</td>
          <td><select aria-label={`Attendance for ${r.name}`} value={attendance[r.id] ?? 'unknown'} onChange={ev => act('setAttendance', r.id, ev.target.value)}>{STATUSES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></td>
          <td>{r.player?.attendancePercent == null ? <Chip>No history</Chip> : <Chip>{r.player.attendancePercent}% before</Chip>}</td></tr>)}</tbody></table></div>
    </section>
  </Page>
}
