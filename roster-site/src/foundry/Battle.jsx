import { Instructions } from './Instructions.jsx'
import { duplicateSources } from '../../../src/services/eventLifecycle.js'
import { sameWorkspaceValue } from '../../shared/workspace.js'
import { useState } from 'react'
import { teamDefs } from '../../../src/services/teamPlanning.js'
import { conflicts } from '../../../src/services/relationships.js'
import {
  assess,
  omissionKey,
  suggest,
  gatheringNames,
  initialRanks,
  omissions,
  owner,
  phases,
  points,
  sites,
  strategyCopy,
} from './phases.js'
import './battle.css'

const hints = {
  players: 'Add the players registered for this battle.',
  strategy: 'Decide what your teams should focus on.',
  teams: 'Organise players around your strategy.',
  plan: 'Confirm what each team should do during battle.',
  review: 'Check outstanding decisions and prepare instructions.',
}
const fmt = (n) => n.toLocaleString('en-NZ')
export function Battle(props) {
  if (!props.isFoundry || !hints[props.view]) return props.children
  return <Workspace {...props} />
}
function Workspace({
  screenshotStorage,
  registrationSummary,
  saved,
  view,
  setView,
  joined,
  subs,
  chosen,
  legion,
  update,
  teamworkPreferences: prefs,
  onSaveTeamworkPreferences: save,
  children,
}) {
  const [time, phase] = useState(0),
    [guide, help] = useState(true),
    [detail, details] = useState(false),
    [group, byTeam] = useState(false)
  const [minutes, duration] = useState(15),
    [first, capture] = useState(false)
  const p = saved.strategy || {},
    defs = teamDefs(saved),
    members = (id) => joined.filter((x) => saved.teams[x.id] === id)
  const active = defs.filter((d) => members(d.id).length),
    ids = active.map((d) => d.id)
  const { missing, spread, intent } = assess(p, ids)
  const ranks = p.ranks || initialRanks
  const label = (id) => active.find((d) => d.id === id)?.name || omissions[id] || 'Needs review'
  const [history, remember] = useState(null)
  const write = (fields, msg) => {
    const previous = { strategy: saved.strategy || {}, teamMeta: saved.teamMeta || {} }
    const expected = { ...previous, ...fields }
    remember({ previous, expected, redo: false })
    update(fields, msg)
  }
  const change = (patch) => write({ strategy: { ...p, version: 1, ...patch } })
  const safe =
    history &&
    sameWorkspaceValue(history.expected, { strategy: saved.strategy || {}, teamMeta: saved.teamMeta || {} })
  function reverse() {
    if (!safe) return
    update(history.previous)
    remember({ previous: history.expected, expected: history.previous, redo: !history.redo })
  }

  const scope = 'foundry:' + chosen,
    lib = prefs.libraries?.[scope] || {}
  const strategies = { ...lib.strategies }
  for (const old of view !== 'strategy'
    ? []
    : duplicateSources(screenshotStorage || {}, { kind: 'foundry', alliance: chosen, legion })) {
    if (old.occurrenceId === saved.occurrenceId || !old.strategy) continue
    strategies['past-' + old.occurrenceId] = {
      name: 'Previous battle · ' + (old.date || 'Unscheduled'),
      count: old.teamCount,
      plan: strategyCopy({
        ...old.strategy,
        roles: Object.fromEntries(teamDefs(old).map((d) => [d.id, old.teamMeta?.[d.id]?.role || 'standard'])),
      }),
    }
  }
  function store() {
    const name = prompt('Strategy name')?.trim()
    if (!name || name.length > 80) return
    const item = {
      name,
      count: defs.length,
      plan: strategyCopy({
        ...p,
        roles: Object.fromEntries(defs.map((d) => [d.id, saved.teamMeta?.[d.id]?.role || 'standard'])),
      }),
    }
    save({
      ...prefs,
      libraries: {
        ...prefs.libraries,
        [scope]: { ...lib, strategies: { ...lib.strategies, [crypto.randomUUID()]: item } },
      },
    })
  }
  const unplaced = joined.filter((x) => !ids.includes(saved.teams[x.id])).length
  const unknown = joined.filter((x) => !x.hasPower).length
  const leaders = active.filter((d) => !members(d.id).some((x) => x.id === saved.teamLeaders?.[d.id]))
  const ack = omissionKey(p)
  const blocked =
    conflicts(saved, prefs).length > 0 ||
    joined.some((x) => !ids.includes(saved.teams[x.id])) ||
    !joined.length
  const boiler = owner(p, sites[0], 15)
  const gatherers = gatheringNames(p, saved, joined)
  const coverage = suggest(
    p,
    time,
    active.map((d) => ({
      id: d.id,
      role: saved.teamMeta?.[d.id]?.role,
      power: members(d.id).reduce((n, x) => n + (x.power || 0), 0),
    })),
  )
  const warnings = [
    p.gather && p.partial && !gatherers.length && 'Select players to gather',
    ...active
      .filter(
        (d) =>
          sites.some((s) => owner(p, s, 30) === d.id) &&
          (saved.teamMeta?.[d.id]?.role === 'gather' || (p.gather && !p.partial && d.id === boiler)),
      )
      .map((d) => d.name + ' has both gathering and building duties at 30 minutes.'),
    ...defs
      .filter((d) => p.sizes?.[d.id] && members(d.id).length !== Number(p.sizes[d.id]))
      .map((d) => d.name + ' needs ' + p.sizes[d.id] + ' players'),
    Object.keys(saved.teamVacancies || {}).length > 0 && 'Review registration changes in Teams',
    p.gather &&
      ids.includes(p.handover) &&
      owner(p, sites[0], 15) === p.handover &&
      'Choose a different team to take over the Boiler Room',
    joined.length !== 30 && joined.length + ' of 30 combatants registered',
    (!saved.date || !saved.time) && 'Set the battle time',
    unknown > 0 && unknown + ' with unknown troop power. Team balance is provisional.',
    unplaced > 0 && unplaced + ' unassigned',
    conflicts(saved, prefs).length > 0 && 'Review player relationships',
    leaders.length > 0 && 'Choose leaders for ' + leaders.map((d) => d.name).join(', '),
    missing.length > 0 && 'Review coverage for ' + missing.join(', '),
    p.gather && !ids.includes(owner(p, sites[0], 15)) && 'Choose the Boiler Room team before gathering',
    ...spread.map((id) => label(id) + ' covers distant buildings. Consider assigning a closer team.'),
  ].filter(Boolean)
  const next = !joined.length
    ? 'players'
    : view === 'players' && !p.mode
      ? 'strategy'
      : !active.length || unplaced || conflicts(saved, prefs).length
        ? 'teams'
        : missing.length && view !== 'plan'
          ? 'plan'
          : view === 'review' && leaders.length
            ? 'teams'
            : 'review'
  const go = (id) => {
    if (id === view) {
      document
        .querySelector(
          id === 'players'
            ? '.planner-registration-actions button'
            : id === 'teams'
              ? '[data-tw-settings-toggle]:not([hidden]),[data-tw-settings] select'
              : '.bf-main button',
        )
        ?.focus()
      return
    }
    setView(id)
    window.scrollTo(0, 0)
  }
  const phasePicker = (
    <div className="bf-line" role="group" aria-label="Battle phase">
      {phases.map((t, i) => (
        <button key={t} aria-pressed={t === time} onClick={() => phase(t)}>
          {t}–{phases[i + 1] || 60} min
        </button>
      ))}
    </div>
  )
  const options = Object.entries(omissions)
    .concat(active.map((d) => [d.id, d.name]))
    .map(([id, n]) => (
      <option key={id} value={id}>
        {n}
      </option>
    ))
  const card = (s) => {
    const id = owner(p, s, time),
      key = time + '-' + s.id,
      hand = time === 30 && s.id === 'boiler' && p.gather
    return (
      <div className="bf-line" key={s.id}>
        <span>
          {hand ? 'Boiler Room handover' : s.name}
          <small>
            {fmt(s.rate)} pts/min
            {detail &&
              ' · ' +
                fmt(s.rate * 5) +
                ' first occupation · ' +
                fmt(points(s, minutes, first)) +
                ' theoretical points'}
          </small>
        </span>
        <select
          aria-label={'Assign ' + s.name}
          value={ids.includes(id) ? id : omissions[id] ? id : 'open'}
          onChange={(e) =>
            hand
              ? change({ handover: e.target.value })
              : change({ orders: { ...p.orders, [key]: e.target.value } })
          }
        >
          {options}
        </select>
        {!hand && p.orders?.[key] && time > s.opens && (
          <button onClick={() => change({ orders: { ...p.orders, [key]: '' } })}>Inherit</button>
        )}
      </div>
    )
  }
  const open = sites.filter((s) => s.opens <= time).sort((a, b) => ranks[a.id] - ranks[b.id])
  const summary = (
    <>
      <h3>{view === 'review' ? 'Readiness' : 'Registration'}</h3>
      {[
        ['Combatants', joined.length + '/30'],
        ['Substitutes', subs.length + '/10'],
        ['Troop power', joined.length > unknown ? fmt(joined.reduce((n, x) => n + (x.power || 0), 0)) : '—'],
        ['Unknown power', unknown],
      ].map(([n, v]) => (
        <div className="bf-line" key={n}>
          {n}
          <strong>{v}</strong>
        </div>
      ))}
    </>
  )
  const map = (
    <>
      <h3>Battlefield</h3>
      {phasePicker}
      <div className="bf-map">
        {sites.map((s, i) => {
          const id = owner(p, s, time),
            d = active.find((x) => x.id === id)
          return (
            <span key={s.id} style={{ left: s.x + '%', top: s.y + '%', opacity: 1 }}>
              <b style={{ background: d?.colour || '#a8b5c3' }}>
                {d
                  ? ids.indexOf(id) + 1
                  : id === 'closed'
                    ? '×'
                    : id === 'leave'
                      ? '–'
                      : id === 'defer'
                        ? '…'
                        : '?'}
              </b>
              {
                [
                  'Boiler',
                  'Repair IV',
                  'Mercenary',
                  'Prototype I',
                  'Repair I',
                  'Imperial',
                  'Repair II',
                  'Prototype II',
                  'Munitions',
                  'Repair III',
                  'Transit',
                ][i]
              }
            </span>
          )
        })}
      </div>
      <div className="bf-legend">
        {active.map((d, i) => (
          <small key={d.id}>
            {i + 1} · {d.name}
          </small>
        ))}
      </div>
      <small>× Closed · ? Review · – Undefended · … Decide in battle</small>
      {time === 30 && (
        <small>
          Weapon Workshops open
          {p.gather
            ? ' · ' + (p.partial ? gatherers.join(', ') || 'Select players' : label(boiler)) + ' to gather'
            : ''}
        </small>
      )}
    </>
  )
  const side = ['strategy', 'plan'].includes(view) ? map : summary
  return (
    <div className={'bf bf-' + view}>
      <div className="bf-ui bf-line">
        {guide ? <span>{hints[view]}</span> : <span />}{' '}
        {history &&
          (safe ? (
            <button onClick={reverse}>{history.redo ? 'Redo' : 'Undo'}</button>
          ) : (
            <small>Plan changed. Review the latest decisions.</small>
          ))}
        <button onClick={() => help(!guide)}>{guide ? 'Guided' : 'Compact'}</button>
      </div>
      <div className="bf-grid">
        {view === 'players' ? (
          <aside className="bf-registration">{registrationSummary}</aside>
        ) : (
          view !== 'teams' && (
            <aside className="bf-ui bf-panel">
              <details open={view === 'plan' || window.innerWidth >= 768}>
                <summary>{['plan', 'strategy'].includes(view) ? 'Phase map' : 'Battle summary'}</summary>
                {side}
              </details>
            </aside>
          )
        )}
        <div className="bf-main">
          {view === 'strategy' && (
            <div className="bf-ui">
              <section className="bf-panel">
                <h2>Battle strategy</h2>
                <div className="bf-line">
                  {['Simple', 'Advanced'].map((n) => (
                    <button key={n} aria-pressed={p.mode === n} onClick={() => change({ mode: n })}>
                      {n}
                    </button>
                  ))}
                </div>
                <small>
                  {p.mode === 'Advanced'
                    ? 'Plan building coverage and responsibilities throughout the battle.'
                    : 'Simple is a good starting point. You can change styles without losing your work.'}
                </small>
                <label className="bf-line">
                  Starting point
                  <select
                    value={p.template || ''}
                    onChange={(e) => {
                      const template = e.target.value
                      if (
                        (p.template || p.ranks || p.gather) &&
                        !confirm(
                          'Replace priority groups and the gathering switch? Team assignments stay in place.',
                        )
                      )
                        return
                      change({
                        template,
                        gather: template === 'Gathering support',
                        ranks:
                          template === 'High-value buildings'
                            ? { ...initialRanks, one: 2, two: 2, i: 3, ii: 3, iii: 3, iv: 3 }
                            : template === 'Custom'
                              ? ranks
                              : initialRanks,
                      })
                    }}
                  >
                    <option value="" disabled>
                      Choose
                    </option>
                    {['Balanced control', 'High-value buildings', 'Gathering support', 'Custom'].map((n) => (
                      <option key={n}>{n}</option>
                    ))}
                  </select>
                </label>
              </section>
              <section className="bf-panel">
                <h3>Team setup</h3>
                <small>
                  Set a player count or leave it blank to distribute remaining players. Standard strength is
                  100%.
                </small>
                {defs.map((d) => (
                  <div className="bf-line" key={d.id}>
                    <span>{d.name}</span>
                    <select
                      aria-label={d.name + ' role'}
                      value={saved.teamMeta?.[d.id]?.role || 'standard'}
                      onChange={(e) => {
                        const role = e.target.value
                        write({
                          teamMeta: { ...saved.teamMeta, [d.id]: { ...saved.teamMeta?.[d.id], role } },
                          strategy: { ...p, version: 1, roles: { ...p.roles, [d.id]: role } },
                        })
                      }}
                    >
                      <option value="standard">Building</option>
                      <option value="gather">Gathering</option>
                      <option value="loot">Looting</option>
                    </select>
                    {['sizes', 'weights'].map((k) => (
                      <label key={k}>
                        <input
                          type="number"
                          min="1"
                          max={k === 'sizes' ? 30 : 500}
                          aria-label={d.name + (k === 'sizes' ? ' players' : ' strength')}
                          placeholder="Auto"
                          value={p[k]?.[d.id] ?? (k === 'sizes' ? '' : 100)}
                          onChange={(e) =>
                            change({
                              [k]: {
                                ...Object.fromEntries(defs.map((x) => [x.id, k === 'sizes' ? '' : 100])),
                                ...p[k],
                                [d.id]: e.target.value,
                              },
                            })
                          }
                        />
                        {k === 'weights' ? '%' : ''}
                      </label>
                    ))}
                  </div>
                ))}
                {p.mode === 'Advanced' && (
                  <details>
                    <summary>Relative strength</summary>
                    <small>Use a starting point or enter an exact percentage above.</small>
                    {defs.map((d) => (
                      <label key={d.id} className="bf-line">
                        {d.name}
                        <select
                          value={Number(p.weights?.[d.id] ?? 100)}
                          onChange={(e) =>
                            change({
                              weights: {
                                ...Object.fromEntries(defs.map((x) => [x.id, 100])),
                                ...p.weights,
                                [d.id]: Number(e.target.value),
                              },
                            })
                          }
                        >
                          <option value={80}>Lighter · 80%</option>
                          <option value={100}>Similar · 100%</option>
                          <option value={120}>Stronger · 120%</option>
                          {![80, 100, 120].includes(Number(p.weights?.[d.id] ?? 100)) && (
                            <option value={p.weights[d.id]}>{p.weights[d.id]}%</option>
                          )}
                        </select>
                      </label>
                    ))}
                  </details>
                )}
                <label className="bf-line">
                  Boiler team gathers after 30 minutes
                  <input
                    type="checkbox"
                    checked={!!p.gather}
                    onChange={() => change({ gather: !p.gather })}
                  />
                </label>
                {p.gather && (
                  <details>
                    <summary>Gathering players</summary>
                    <label className="bf-line">
                      Select individual players
                      <input
                        type="checkbox"
                        checked={!!p.partial}
                        onChange={() => change({ partial: !p.partial })}
                      />
                    </label>
                    {!ids.includes(boiler) ? (
                      <small>Assign the Boiler Room in Plan first.</small>
                    ) : p.partial ? (
                      members(boiler).map((x) => (
                        <label className="bf-line" key={x.id}>
                          {x.name}
                          <input
                            type="checkbox"
                            checked={!!p.gatherers?.[x.id]}
                            onChange={(e) =>
                              change({ gatherers: { ...p.gatherers, [x.id]: e.target.checked } })
                            }
                          />
                        </label>
                      ))
                    ) : (
                      <small>Whole team · {label(boiler)}</small>
                    )}
                  </details>
                )}
                <details>
                  <summary>Organiser handover</summary>
                  <label>
                    Private note
                    <textarea
                      maxLength={600}
                      value={p.note || ''}
                      onChange={(e) => change({ note: e.target.value })}
                    />
                  </label>
                  <button onClick={() => change({ checkpoint: strategyCopy(p) })}>Save restore point</button>
                  {p.checkpoint && (
                    <button
                      onClick={() =>
                        confirm(
                          'Restore coverage and targets as a new edit? Current players and team identities are kept.',
                        ) && change({ ...p.checkpoint, ack: '' })
                      }
                    >
                      Restore decisions
                    </button>
                  )}
                </details>
                <details>
                  <summary>Reuse strategy</summary>
                  {!Object.keys(strategies).length && <small>No saved strategies</small>}
                  {Object.entries(strategies).map(([id, item]) => (
                    <button
                      key={id}
                      onClick={() => {
                        if (
                          confirm(
                            item.name +
                              ' · ' +
                              item.count +
                              ' teams' +
                              (item.count !== defs.length
                                ? ' · Different team counts. Review unmatched assignments.'
                                : '') +
                              ' Replace priorities, roles and coverage? Players, locks and power stay in place.',
                          )
                        ) {
                          const teamMeta = { ...saved.teamMeta }
                          defs.forEach((d) => {
                            if (item.plan.roles[d.id])
                              teamMeta[d.id] = { ...teamMeta[d.id], role: item.plan.roles[d.id] }
                          })
                          write({
                            teamMeta,
                            strategy: {
                              ...structuredClone(item.plan),
                              mode: p.mode || 'Simple',
                              note: p.note || '',
                              checkpoint: strategyCopy(p),
                            },
                          })
                        }
                      }}
                    >
                      {item.name}
                    </button>
                  ))}
                  {save && <button onClick={store}>Save strategy</button>}
                </details>
              </section>
              {p.mode === 'Advanced' && (
                <section className="bf-panel">
                  <h3>Building priorities</h3>
                  <small>Buildings in the same group have equal priority.</small>
                  {[...sites]
                    .sort((a, b) => ranks[a.id] - ranks[b.id])
                    .map((s) => (
                      <label className="bf-line" key={s.id}>
                        {s.name}
                        <select
                          value={ranks[s.id]}
                          onChange={(e) => change({ ranks: { ...ranks, [s.id]: Number(e.target.value) } })}
                        >
                          {[1, 2, 3, 4, 5].map((n) => (
                            <option key={n} value={n}>
                              Priority {n}
                            </option>
                          ))}
                        </select>
                      </label>
                    ))}
                </section>
              )}
            </div>
          )}
          {view === 'plan' && (
            <div className="bf-ui bf-panel">
              <h2>Battle responsibilities</h2>
              {phasePicker}
              {time === 30 && p.gather && (
                <p>
                  Gather at Weapon Workshops ·{' '}
                  {p.partial ? gatherers.join(', ') || 'Select players' : label(boiler)}
                </p>
              )}
              <div className="bf-line">
                <button onClick={() => byTeam(!group)}>{group ? 'By team' : 'By building'}</button>
                <button onClick={() => details(!detail)}>{detail ? 'Compact' : 'Details'}</button>
              </div>
              {Object.keys(coverage).length > 0 && (
                <details>
                  <summary>Suggest coverage</summary>
                  <small>
                    Uses priority, current workload, map distance and recorded power. Later phases inherit
                    changes unless already set.
                  </small>
                  {open
                    .filter((s) => coverage[time + '-' + s.id])
                    .map((s) => (
                      <div key={s.id} className="bf-line">
                        {s.name}
                        <strong>{label(coverage[time + '-' + s.id])}</strong>
                      </div>
                    ))}
                  <button
                    onClick={() => {
                      const orders = { ...p.orders, ...coverage }
                      const handover = p.gather && time === 30 ? coverage['30-boiler'] : null
                      if (handover) delete orders['30-boiler']
                      change(handover ? { orders, handover } : { orders })
                    }}
                  >
                    Apply suggested coverage
                  </button>
                </details>
              )}
              {detail && (
                <div className="bf-line">
                  <label>
                    Minutes{' '}
                    <input
                      type="number"
                      min="0"
                      max="60"
                      value={minutes}
                      onChange={(e) => duration(e.target.value)}
                    />
                  </label>
                  <label>
                    First occupation{' '}
                    <input type="checkbox" checked={first} onChange={() => capture(!first)} />
                  </label>
                </div>
              )}
              {group ? (
                [...new Set(open.map((s) => owner(p, s, time)))].map((id) => (
                  <section key={id}>
                    <h3>{label(id)}</h3>
                    {open.filter((s) => owner(p, s, time) === id).map(card)}
                  </section>
                ))
              ) : time === 0 ? (
                open.map(card)
              ) : (
                <>
                  {open
                    .filter(
                      (s) => s.opens === time || owner(p, s, time) !== owner(p, s, time === 15 ? 0 : 15),
                    )
                    .map(card)}
                  <details open>
                    <summary>Unchanged responsibilities</summary>
                    {open
                      .filter(
                        (s) => s.opens < time && owner(p, s, time) === owner(p, s, time === 15 ? 0 : 15),
                      )
                      .map(card)}
                  </details>
                </>
              )}
              <button onClick={() => go('buildings')}>Individual building assignments</button>
            </div>
          )}
          {view === 'review' && (
            <div className="bf-ui">
              <section className="bf-panel">
                <h2>Review battle plan</h2>
                {warnings.map((w) => (
                  <p key={w}>{w}</p>
                ))}
                {intent.length > 0 && (
                  <label>
                    <input
                      type="checkbox"
                      checked={p.ack === ack}
                      onChange={() => change({ ack: p.ack === ack ? '' : ack })}
                    />{' '}
                    Reviewed · {intent.join(', ')}
                  </label>
                )}
              </section>
              <Instructions
                {...{ blocked, saved, active, joined, chosen, legion, update, change, phasePicker, time }}
              />
            </div>
          )}
          {children}
        </div>
      </div>
      {next !== view && (
        <div className="bf-ui bf-foot">
          <small>Next step</small>
          <button onClick={() => go(next)}>
            {
              {
                players: 'Add registrations',
                strategy: 'Prepare strategy',
                teams: 'Prepare teams',
                plan: 'Review coverage',
                review: 'Review battle plan',
              }[next]
            }
          </button>
        </div>
      )}
    </div>
  )
}
