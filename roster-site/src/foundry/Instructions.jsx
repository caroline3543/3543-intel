import { useState } from 'react'
import { briefing, message } from './orders.js'
import { sites, owner } from './phases.js'
import { sameWorkspaceValue } from '../../shared/workspace.js'

function exportMap(title, time, p, teams, handover) {
  const canvas = document.createElement('canvas')
  canvas.width = 1200
  canvas.height = 1430
  const c = canvas.getContext('2d')
  c.fillStyle = '#101720'
  c.fillRect(0, 0, 1200, 1430)
  function text(line, x, y, width = 1100, colour = '#f0f3f7') {
    c.fillStyle = colour
    c.font = '26px system-ui'
    c.textAlign = 'center'
    c.fillText(line, x, y, width)
  }
  text(title, 600, 55)
  text(time + '–' + (time === 0 ? 15 : time === 15 ? 30 : 60) + ' min', 600, 108)
  for (const s of sites) {
    const id = owner(p, s, time),
      index = teams.findIndex((d) => d.id === id)
    const x = s.x * 12,
      y = s.y * 9 + 115
    c.fillStyle = teams[index]?.colour || '#a8b5c3'
    c.beginPath()
    c.arc(x, y, 31, 0, 2 * Math.PI)
    c.fill()
    text(
      index >= 0 ? index + 1 : id === 'closed' ? '×' : id === 'defer' ? '…' : id === 'leave' ? '–' : '?',
      x,
      y + 9,
      55,
      '#101720',
    )
    text(s.name, x, y + 66, 296)
  }
  teams.forEach((d, i) =>
    text(i + 1 + ' · ' + d.name, 300 + 600 * (i % 2), 1060 + Math.floor(i / 2) * 50, 560, d.colour),
  )
  text('× Closed     ? Needs review     – Undefended     … Decide in battle', 600, 1240)
  if (p.gather) {
    text(handover, 600, 1310)
  }
  if (time === 30) text('Weapon Workshops open', 600, 1370)
  const a = document.createElement('a')
  a.href = canvas.toDataURL()
  a.download = 'Foundry-' + time + '.png'
  a.click()
}
export function Instructions({
  blocked,
  saved,
  active,
  joined,
  chosen,
  legion,
  update,
  change,
  phasePicker,
  time,
}) {
  const [audience, who] = useState('Commander'),
    [format, style] = useState('In-game chat'),
    [delta, changes] = useState(false),
    [copied, set] = useState('')
  const rows = briefing(saved, active, joined, chosen, legion),
    last = saved.lastBriefing,
    p = saved.strategy || {}
  const different = last && !sameWorkspaceValue(rows, last)
  const body = message(rows, last, audience, format === 'Discord', delta && different)
  return (
    <section className="bf-panel">
      <h3>Prepare instructions</h3>
      {last && (
        <p>
          {different
            ? 'Instructions have changed since the last recorded plan.'
            : 'Matches the last recorded plan.'}
        </p>
      )}
      <div className="bf-line">
        <select aria-label="Audience" value={audience} onChange={(e) => who(e.target.value)}>
          {['Commander', 'Team leaders', 'Players'].map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
        <select aria-label="Format" value={format} onChange={(e) => style(e.target.value)}>
          <option>In-game chat</option>
          <option>Discord</option>
        </select>
      </div>
      {different && (
        <label>
          <input type="checkbox" checked={delta} onChange={() => changes(!delta)} /> Changes only
        </label>
      )}
      <details>
        <summary>Role instructions</summary>
        {['lead', 'loot'].map((k) => (
          <label key={k}>
            {k === 'lead' ? 'Team leaders' : 'Looters'}
            <textarea
              maxLength={240}
              value={p.templates?.[k] || ''}
              onChange={(e) => change({ templates: { ...p.templates, [k]: e.target.value } })}
            />
          </label>
        ))}
      </details>
      <pre>{body}</pre>
      {blocked && <p>Resolve team assignments before marking instructions as shared.</p>}
      <div className="bf-line">
        <button
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(body)
              set(body)
            } catch {
              set('error')
            }
          }}
        >
          Copy draft instructions
        </button>
        <button
          disabled={blocked || (!!last && !different)}
          onClick={() => {
            if (
              confirm(
                'Record the current plan as shared for future comparisons? This does not send messages.',
              )
            )
              update({ lastBriefing: rows })
          }}
        >
          Mark as shared
        </button>
      </div>
      <small role="status">
        {copied === body
          ? 'Instructions copied'
          : copied === 'error'
            ? 'Select the instructions to copy manually.'
            : 'Copying does not send instructions.'}
      </small>
      {phasePicker}
      <button onClick={() => exportMap(rows.event, time, p, active, rows.handover)}>
        Download phase map
      </button>
    </section>
  )
}
