import { EventHistory, UnfinishedRecord } from './EventHistory.jsx';
import { useState, useMemo, useEffect, useRef } from 'react';
import { PlayerAvatar } from '../../../src/components/players/PlayerAvatar.jsx';
import { fields, fold } from '../foundry/registrationLines.js';
import {
  day,
  scopeOf,
  title,
  partial,
  pending,
  duplicate,
  options,
  remaining,
  detailsError,
  validate,
  saved,
  plannerHistory,
  summaries,
  rosterIndex,
  matchList,
  kinds,
  stateWide,
  legionKind,
  statuses,
  methods,
} from './history.js';
import {isPreviousEvent} from '../../../src/services/eventVisibility.js';
import { AttendanceRecorder } from './AttendanceRecorder.jsx';
import { AttendancePage } from './AttendancePage.jsx';
import { blankDraft, fromRecord } from './recorder.js';
import './past.css';
import { EventCalendar } from './EventCalendar.jsx';
import { calendarItems } from './calendarModel.js';

const uid = () => crypto.randomUUID();
const blank = (state, alliance, date = '', kind = 'foundry', legion = 1) => ({
  state,
  alliance: stateWide(kind) ? '' : alliance,
  date,
  kind,
  legion: legionKind(kind) ? legion : null,
  time: '',
  method: 'absent',
  rows: [],
  id: uid(),
  step: 0,
  paste: '',
  role: 'join',
});
const read = (key) => {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    return null;
  }
};
function Person({ p, r }) {
  return (
    <>
      <PlayerAvatar player={p || { username: r.name }} size={34} />
      <span className="pa-name">
        {r?.name || p.name}
        <small>
          {[r?.role === 'sub' ? 'Substitute' : '', p?.allianceTag, p?.fid || r?.id]
            .filter(Boolean)
            .join(' · ')}
        </small>
      </span>
    </>
  );
}
function Attendance({ d, patch, index, plans }) {
  const [rosterOpen, setRosterOpen] = useState(false);
  const [q, query] = useState(''),
    [error, warn] = useState(''),
    [limit, more] = useState(6);
  const used = new Set(d.rows.map((r) => r.id));
  const choices = [...index.byId.values()]
    .filter(
      (p) =>
        !used.has(p.id) &&
        (!q || fields(p).some((n) => fold(q) && n.includes(fold(q))) || p.name.includes(q)),
    )
    .sort((a, b) => Number(b.allianceTag === d.alliance) - Number(a.allianceTag === d.alliance));
  function add(list, extra = {}) {
    warn('');
    if (!list.length) return warn('Enter a player name.');
    const rows = [];
    for (const { player: p, role } of list) {
      if (!p) return warn('A registered player is missing. Check the roster.');
      if (used.has(p.id)) return warn(p.name + ' is already on the list.');
      used.add(p.id);
      if (
        d.alliance &&
        p.allianceTag !== d.alliance &&
        !confirm(
          'Include ' + p.name + ' for ' + d.alliance + ' at this event? Historical membership is unverified.',
        )
      )
        return;
      rows.push({ id: p.id, name: p.name, role, status: options(d.method, role)[0] });
    }
    patch({ rows: [...d.rows, ...rows], ...extra });
    query('');
  }
  function edit(id, change) {
    patch({ rows: d.rows.map((r) => (r.id === id ? { ...r, ...change } : r)) });
  }
  const full = d.method === 'full',
    abs = d.method === 'absent',
    eligible = d.rows.filter((r) => r.status === 'pending' && r.role === 'join').length;
  return (
    <>
      <h3>{abs ? 'Who was absent?' : 'Who was registered?'}</h3>
      <small>
        {abs
          ? 'Choose players who committed to attend and missed the event.'
          : 'Choose a player to record their attendance.'}
      </small>
      {!stateWide(d.kind) && (
        <div className="pa-seg">
          {['join', 'sub'].map((role) => (
            <button key={role} aria-pressed={d.role === role} onClick={() => patch({ role })}>
              {role === 'join' ? 'Combatants' : 'Substitutes'}
            </button>
          ))}
        </div>
      )}
      {full && (
        <>
          <textarea
            aria-label="Registration list"
            rows={3}
            value={d.paste}
            placeholder="Paste names or a registration list"
            onChange={(e) => patch({ paste: e.target.value })}
          />
          <button disabled={!d.paste?.trim()}
              onClick={() => {
                try {
                  add(matchList(d.paste, index, d.legion, d.role), { paste: '' });
                } catch (e) {
                  warn(e.message);
                }
              }}
            >
              Use list
            </button>
          {plans.length > 0 && (
            <div className="pa-rosters">
              <button type="button" aria-expanded={rosterOpen} aria-controls="previous-rosters"
                onClick={event=>{event.stopPropagation();setRosterOpen(open=>!open)}}>
                Use a previous roster <span aria-hidden="true">{rosterOpen?'−':'+'}</span>
              </button>
              <div id="previous-rosters" hidden={!rosterOpen}>
              {plans.map((e) => (
                <button
                  key={e.id}
                  onClick={() => add(e.rows.map((r) => ({ player: index.byId.get(r.id), role: r.role })))}
                >
                  {title(e)} · {e.rows.length}
                </button>
              ))}
              </div>
            </div>
          )}
        </>
      )}
      <input
        type="search"
        aria-label="Search players"
        placeholder="Search players"
        value={q}
        onChange={(e) => {
          query(e.target.value);
          more(6);
        }}
      />
      {error && <p role="alert">{error}</p>}
      <div className="pa-results" aria-label="Roster results">
        {choices.slice(0, limit).map((p) => (
          <button key={p.id} className="pa-row" onClick={() => add([{ player: p, role: d.role }])}>
            <Person p={p} />
            <b>＋</b>
          </button>
        ))}
        {!choices.length && <small>No more matches. Try a former name or player ID.</small>}
        {choices.length > limit && <button onClick={() => more(limit + 25)}>Show more players</button>}
      </div>
      <strong>{d.rows.length} selected</strong>
      {full && eligible > 0 && (
        <button
          onClick={() => {
            if (confirm('Mark ' + eligible + ' pending combatants as attended?'))
              patch({ rows: remaining(d.rows) });
          }}
        >
          Mark remaining combatants as attended ({eligible})
        </button>
      )}
      {d.rows.map((r) => (
        <div className="pa-player" key={r.id}>
          <div className="pa-row">
            <Person r={r} p={index.byId.get(r.id)} />
            <select
              aria-label={'Attendance for ' + r.name}
              data-result={r.status}
              value={r.status}
              onChange={(e) => edit(r.id, { status: e.target.value, confirmed: false })}
            >
              {options(d.method, r.role).map((s) => (
                <option value={s} key={s}>
                  {statuses[s]}
                </option>
              ))}
            </select>
            <button
              aria-label={'Remove ' + r.name}
              onClick={() => patch({ rows: d.rows.filter((x) => x !== r) })}
            >
              ×
            </button>
          </div>
          <details>
            <summary>{r.note ? 'Edit note' : 'Add a note'}</summary>
            <input
              maxLength={160}
              aria-label={'Note for ' + r.name}
              value={r.note || ''}
              onChange={(e) => edit(r.id, { note: e.target.value })}
            />
          </details>
        </div>
      ))}
    </>
  );
}
function Summary({ e, index }) {
  return (
    <>
      <h3>{partial(e) ? 'Partial record' : 'Complete roster'}</h3>
      <div className="pa-totals">
        {Object.entries(statuses).map(([key, label]) => {
          const n = e.rows.filter((r) => r.status === key).length;
          return n || (key === 'attended' && !partial(e)) ? (
            <span key={key} data-result={key}>
              {label} <strong>{n}</strong>
            </span>
          ) : null;
        })}
      </div>
      {partial(e) && (
        <small>
          {!e.rows.some((r) => ['attended', 'participated'].includes(r.status)) &&
            'Attendance not recorded. '}
          Unrecorded players will not be marked absent or attended.
        </small>
      )}
      {e.note && <p>{e.note}</p>}
      {e.rows.map((r) => (
        <div key={r.id}>
          <div className="pa-row">
            <Person p={index.byId.get(r.id)} r={r} />
            <span data-result={r.status}>{statuses[r.status]}</span>
          </div>
          {r.note && (
            <details>
              <summary>Note</summary>
              {r.note}
            </details>
          )}
        </div>
      ))}
      {e.audit?.length > 0 && (
        <details>
          <summary>Changes</summary>
          {e.audit.map((a) => (
            <p key={a.at}>
              {a.by} · {a.at} · {a.date}{' '}
              {a.changes.map((c) => c.name + ' (' + statuses[c.status] + ')').join(', ')}
            </p>
          ))}
        </details>
      )}
    </>
  );
}
function Wizard({ initial, store, index, all, now, tags, actor, onSave, close, viewPlan, notice, guided }) {
  const [d, set] = useState(initial),
    [error, warn] = useState(''),
    [busy, wait] = useState(false),
    [count, increment] = useState(0),
    [storageError, fail] = useState(false);
  const body = useRef();
  const ref = useRef(),
    original = all.find((r) => r.id === d.id);
  const similar = all.filter(
    (e) => duplicate(e, d) && !d.separate?.includes(e.id) && !e.separate?.includes(d.id),
  );
  // iOS shrinks the visual viewport while leaving the layout viewport intact.
  useEffect(() => {
    if (d.step !== 1 || !window.visualViewport) return;
    const viewport = window.visualViewport;
    const sheet = ref.current;
    let frame;
    function fit() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        sheet.style.setProperty('--pa-height', viewport.height + 'px');
        sheet.style.setProperty('--pa-top', viewport.offsetTop + 'px');
        const field = document.activeElement;
        if (!body.current?.contains(field) || !field.matches('input,textarea,select')) return;
        const bounds = body.current.getBoundingClientRect();
        const rect = field.getBoundingClientRect();
        if (rect.bottom > bounds.bottom - 8) body.current.scrollTop += rect.bottom - bounds.bottom + 8;
        else if (rect.top < bounds.top + 8) body.current.scrollTop += rect.top - bounds.top - 8;
      });
    }
    fit();
    viewport.addEventListener('resize', fit);
    viewport.addEventListener('scroll', fit);
    return () => {
      cancelAnimationFrame(frame);
      viewport.removeEventListener('resize', fit);
      viewport.removeEventListener('scroll', fit);
      sheet.style.removeProperty('--pa-height');
      sheet.style.removeProperty('--pa-top');
    };
  }, [d.step]);
  useEffect(() => {
    ref.current.showModal();
  }, []);
  useEffect(() => {
    body.current.scrollTop = 0;
    ref.current.scrollTop = 0;
    ref.current.querySelector('h2').focus({ preventScroll: true });
  }, [d.step, d.id]);
  useEffect(() => {
    if (d.view) return;
    try {
      localStorage.setItem(store, JSON.stringify(d));
      fail(false);
    } catch {
      fail(true);
    }
  }, [d, store]);
  function patch(next) {
    if (
      d.view &&
      next.view === false &&
      read(store) &&
      read(store).id !== d.id &&
      !confirm('Replace your unfinished draft with this event?')
    )
      return;
    warn('');
    set({ ...d, ...next });
  }
  function step(n) {
    if (n > 0 && detailsError(d, Date.now())) return warn(detailsError(d, Date.now()));
    if (n > 0 && similar.length) return warn('Check the similar event first.');
    if (n === 2) {
      if (d.paste?.trim()) return warn('Use the pasted list or clear it first.');
      try {
        validate({ ...d, rows: d.rows.map((r) => ({ ...r, confirmed: true })) });
      } catch (e) {
        return warn(e.message);
      }
    }
    patch({ step: n });
  }
  async function save(again, remove = false) {
    if (remove && !confirm('Remove this event and its attendance from history?')) return;
    if (!remove && similar.length) return warn('Check similar events in Event first.');
    if (
      !remove &&
      d.rows.some((r) => r.status === 'no-show') &&
      !confirm('Confirm all no-shows missed an agreed commitment, including call-ups for substitutes.')
    )
      return;
    wait(true);
    try {
      const { step, role, paste, view, ...data } = d;
      const changes = (original?.rows || [])
        .filter((r) => !d.rows.some((x) => x.id === r.id && x.status === r.status))
        .map(({ name, status }) => ({ name, status }));
      const record = {
        ...data,
        version: uid(),
        deleted: remove,
        rows: d.rows.map((r) => ({ ...r, confirmed: r.status === 'no-show' })),
        audit: [...(d.audit || []), { date: d.date, at: new Date().toISOString(), by: actor, changes }],
      };
      const msg = await onSave(record);
      try {
        if (read(store)?.id === d.id) localStorage.removeItem(store);
      } catch {}
      notice(msg);
      if (again) {
        increment(count + 1);
        set(blank(d.state, d.alliance, '', d.kind, d.legion));
      } else close();
    } catch (e) {
      warn(e.message || 'Unable to save. Try again.');
    } finally {
      wait(false);
    }
  }
  const prev = all.filter(
    (e) =>
      e.kind === d.kind &&
      e.alliance === d.alliance &&
      e.legion === d.legion &&
      e.rows.length &&
      e.id !== d.id,
  );
  return (
    <dialog
      ref={ref}
      className="past pa-sheet" data-entry={d.step===1}
      aria-label="Past event"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <fieldset disabled={busy} ref={body}>
        <div className="pa-row">
          <h2 tabIndex={-1}>
            {d.view ? 'Attendance history' : d.baseVersion ? 'Edit attendance' : 'Record a past event'}
          </h2>
          <button aria-label="Close" onClick={close}>
            ×
          </button>
        </div>
        {count > 0 && <small role="status">{count} saved · Next event</small>}
        {!d.view && (
          <div className="pa-steps">
            {['Event', 'Attendance', 'Review'].map((s, i) => (
              <button
                key={s}
                disabled={i > d.step}
                aria-current={i === d.step ? 'step' : undefined}
                onClick={() => step(i)}
              >
                {s}
              </button>
            ))}
          </div>
        )}
        {storageError && <small role="alert">Draft unavailable on this device. Keep this window open.</small>}
        {d.step === 0 ? (
          <>
            <div className="pa-grid">
              <label>
                Event type
                <select
                  value={d.kind}
                  onChange={(e) => {
                    const kind = e.target.value;
                    if (d.rows.length && !confirm('Clear selected players for a different event type?'))
                      return;
                    patch({
                      kind,
                      rows: [],
                      role: 'join',
                      legion: legionKind(kind) ? 1 : null,
                      alliance: stateWide(kind) ? '' : d.alliance || tags[0],
                      separate: [],
                    });
                  }}
                >
                  {Object.entries(kinds).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Event date
                <input
                  type="date"
                  max={day(now)}
                  value={d.date}
                  onChange={(e) => patch({ date: e.target.value, separate: [] })}
                />
              </label>
              {!stateWide(d.kind) ? (
                <label>
                  Alliance
                  <input
                    list="pa-tags"
                    maxLength={16}
                    value={d.alliance || ''}
                    onChange={(e) => patch({ alliance: e.target.value.toUpperCase(), separate: [] })}
                  />
                  <datalist id="pa-tags">
                    {tags.map((t) => (
                      <option key={t}>{t}</option>
                    ))}
                  </datalist>
                </label>
              ) : (
                <strong>State-wide</strong>
              )}
              {d.legion && (
                <label>
                  Legion
                  <select
                    value={d.legion}
                    onChange={(e) => patch({ legion: Number(e.target.value), separate: [] })}
                  >
                    <option>1</option>
                    <option>2</option>
                  </select>
                </label>
              )}
              <label>
                Battle time · UTC (optional)
                <input
                  type="time"
                  value={d.time}
                  onChange={(e) => patch({ time: e.target.value, separate: [] })}
                />
              </label>
            </div>
            <details>
              <summary>Event notes</summary>
              <textarea
                maxLength={500}
                value={d.note || ''}
                aria-label="Event notes"
                onChange={(e) => patch({ note: e.target.value })}
              />
            </details>
            {similar.length > 0 && (
              <div className="pa-warning">
                Possible duplicate
                {similar.map((e) => (
                  <button
                    key={e.id}
                    onClick={() => {
                      if (e.planner) {
                        close();
                        viewPlan(e.id);
                      } else set({ ...e, baseVersion: e.version, step: 2, view: true });
                    }}
                  >
                    Open {title(e)}
                  </button>
                ))}
                <button onClick={() => patch({ separate: similar.map((e) => e.id) })}>
                  This is a separate event
                </button>
              </div>
            )}
            <h3>What would you like to record?</h3>
            {Object.entries(methods).map(([method, [name, desc]]) => (
              <button
                key={method}
                className="pa-choice"
                aria-pressed={method === d.method}
                onClick={() => {
                  if (method === 'absent' && d.rows.some((r) => !['no-show', 'excused'].includes(r.status)))
                    return warn('Keep known attendance to preserve existing results.');
                  patch({ method });
                }}
              >
                {name}
                <small>{desc}</small>
              </button>
            ))}
          </>
        ) : (
          <>
            <small>{title(d)}</small>
            {d.step === 1 ? (
              <Attendance {...{ d, patch, index, plans: prev }} />
            ) : (
              <Summary e={d} index={index} />
            )}
          </>
        )}
        {error && <p role="alert">{error}</p>}
      </fieldset>
      <fieldset disabled={busy} className="pa-footer">
          {d.view ? (
            <>
              <button
                className="primary"
                onClick={() => {
                  // Records the guided flow can hold reopen there; anything else keeps the original editor.
                  const next = fromRecord(d, index);
                  if (next && guided) {
                    if (read(store) && read(store).id !== d.id && !confirm('Replace your unfinished draft with this event?')) return;
                    return guided(next);
                  }
                  patch({ view: false, step: 1, role: 'join', paste: '' });
                }}
              >
                Edit attendance
              </button>
              <button onClick={() => save(false, true)}>Remove event</button>
            </>
          ) : d.step === 2 ? (
            <>
              <button className="primary" onClick={() => save(false)}>
                {busy ? 'Saving…' : 'Save attendance'}
              </button>
              <button onClick={() => save(true)}>Save and record another</button>
            </>
          ) : (
            <button className="primary" onClick={() => step(d.step + 1)}>
              {d.step ? 'Review attendance' : 'Continue'}
            </button>
          )}
      </fieldset>
    </dialog>
  );
}

export function ReliabilityList({ all, index, playerId, open }) {
  const [kind, filter] = useState(''),
    [complete, toggle] = useState(false),
    [q, query] = useState('');
  const results = useMemo(
    () =>
      [...summaries(all, kind, complete).values()].filter((v) =>
        playerId != null
          ? v.id === String(playerId)
          : !q ||
            fold(v.name).includes(fold(q)) ||
            fields(index.byId.get(v.id) || {}).some((n) => n.includes(fold(q))),
      ),
    [all, kind, complete, q, index, playerId],
  );
  return (
    <section className="past pa-panel">
      <h3>Attendance history</h3>
      <div className="pa-grid">
        <select aria-label="Event filter" value={kind} onChange={(e) => filter(e.target.value)}>
          <option value="">All events</option>
          {Object.entries(kinds).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <select
          aria-label="Coverage"
          value={complete ? 'full' : 'all'}
          onChange={(e) => toggle(e.target.value === 'full')}
        >
          <option value="all">All records</option>
          <option value="full">Complete rosters</option>
        </select>
      </div>
      {playerId == null && (
        <input
          type="search"
          aria-label="Find player history"
          placeholder="Search players"
          value={q}
          onChange={(e) => query(e.target.value)}
        />
      )}
      {all.some(partial) && !complete && (
        <small>
          History is incomplete. Partial records may include absences without all successful attendance.
        </small>
      )}
      {!results.length && <p>Not enough attendance history</p>}
      {results.map((v) => (
        <details key={v.id} open={playerId != null || undefined}>
          <summary>
            <span className="pa-row">
              <Person r={v} p={index.byId.get(v.id)} />
              <b>{v.rate}</b>
            </span>
            <small>
              {v.total} confirmed · {v.hits} attended · {v.misses} missed · {v.excluded} excluded
              {v.partial ? ' · ' + v.partial + ' partial' : ''}
            </small>
          </summary>
          <small>
            {Object.entries(v.counts)
              .map(([key, n]) => statuses[key] + ' ' + n)
              .join(' · ')}
          </small>
          {v.history.map(({ e, r }) => (
            <div key={e.id} className="pa-line">
              {open ? <button onClick={() => open(e)}>{title(e)}</button> : title(e)}{' '}
              <span data-result={r.status}>{statuses[r.status]}</span>
            </div>
          ))}
        </details>
      ))}
    </section>
  );
}
function Month({ date, setDate, events, now }) {
  const start = Date.parse(date.slice(0, 7) + '-01'),
    stamp = new Date(start),
    offset = (stamp.getUTCDay() + 6) % 7;
  function move(delta) {
    return day(Date.UTC(stamp.getUTCFullYear(), stamp.getUTCMonth() + delta, 1));
  }
  return (
    <div className="pa-month">
      <div className="pa-row">
        <button aria-label="Previous month" onClick={() => setDate(move(-1))}>
          ‹
        </button>
        <strong>
          {stamp.toLocaleDateString('en-NZ', { timeZone: 'UTC', month: 'long', year: 'numeric' })}
        </strong>
        <button aria-label="Next month" disabled={move(1) > day(now)} onClick={() => setDate(move(1))}>
          ›
        </button>
      </div>
      <div className="pa-days">
        {[...'MTWTFSS'].map((l, i) => (
          <small key={i}>{l}</small>
        ))}
        {Array.from({ length: (Date.parse(move(1)) - start) / 86400000 }, (_, i) => {
          const iso = day(start + i * 86400000);
          return (
            <button
              key={iso}
              style={{ gridColumnStart: i === 0 ? offset + 1 : undefined }}
              aria-label={iso}
              aria-pressed={iso === date}
              disabled={iso > day(now)}
              onClick={() => setDate(iso)}
            >
              {i + 1}
              {events.some((e) => e.date === iso) && '•'}
            </button>
          );
        })}
      </div>
    </div>
  );
}
export function PastAttendance({
  workspace,
  events,
  now,
  alliance,
  scope,
  view,
  actor,
  onSave,
  viewPlan,
  available,
  previousKind,
  historyLegion: initialLegion,
  back,
  openPlanner,
  onAddEvent,
  calendarExtras,
}) {
  const [historyLegion,setLegion]=useState(initialLegion||0);
  // Event history opens on the event type it was reached from; the pills switch type without leaving the page.
  const [historyKind,setHistoryKind]=useState(previousKind||'');
  useEffect(()=>{setHistoryKind(previousKind||'');},[previousKind]);
  const chooseKind=(k)=>{setHistoryKind(k);setLegion(0);};
  const state = scopeOf(workspace),
    store = 'past-v1:' + state + ':' + scope;
  useEffect(() => {
    notice('');
  }, [view, alliance]);
  const [date, setDate] = useState(day(now - 86400000)),
    [draft, start] = useState(null),
    [viewing, setViewing] = useState(null),
    [message, notice] = useState('');
  // A save confirmation dismisses itself.
  useEffect(() => {
    if (!message) return;
    const t = setTimeout(() => notice(''), 2600);
    return () => clearTimeout(t);
  }, [message]);
  const index = useMemo(() => {
    const people = new Map((workspace.players || []).map((p) => [String(p.id), p]));
    for (const e of saved(workspace))
      for (const r of e.rows) {
        const p = people.get(r.id);
        if (!p) people.set(r.id, { id: r.id, username: r.name, allianceTag: 'Former' });
        else if (r.name && r.name !== p.username)
          people.set(r.id, { ...p, pastUsernames: [...new Set([...(p.pastUsernames || []), r.name])] });
      }
    // Remembered name corrections from earlier events, shared by every organiser.
    return { ...rosterIndex([...people.values()]), aliases: workspace.foundry?.attendanceAliases || {} };
  }, [workspace]);
  const tags = [
    ...new Set([...available, ...[...index.byId.values()].map((p) => p.allianceTag).filter(Boolean)]),
  ];
  const all = useMemo(
    () =>
      [...saved(workspace), ...plannerHistory(events, state, now)].sort((a, b) =>
        b.date.localeCompare(a.date) || (b.time||'').localeCompare(a.time||''),
      ),
    [workspace, events, state, now],
  );
  const finished = new Set(events.filter(e=>isPreviousEvent(e,now)).map(e=>e.key));
  const visible = all.filter(
    (e) =>
      (!alliance || !e.alliance || e.alliance === alliance) && (!previousKind || ((!historyKind || historyKind === e.kind) && (!legionKind(historyKind) || !historyLegion || historyLegion===e.legion) && (!e.planner||finished.has(e.id)))),
  );
  const kindOptions = previousKind ? Object.keys(kinds).filter(k => all.some(e =>
    e.kind === k && (!alliance || !e.alliance || e.alliance === alliance) && (!e.planner || finished.has(e.id)))) : [];
  const cal = view === 'Calendar',
    resume = read(store);
  function open(e) {
    if (e.planner) return viewPlan(e.id);
    // Viewing an event opens its page; editing is a separate step from there.
    setViewing({ id: e.id, toast: '' });
  }
  function list(rows) {
    return rows.map((e) => (
      <button
        className="pa-event"
        data-date={e.date}
        key={e.id}
        onClick={() => open(e)}
        style={{
          borderLeftColor: ['#92bfff', '#9ce0c3', '#f5ad36', '#eba8bd'][
            (e.alliance || '').split('').reduce((n, c) => n + c.charCodeAt(0), 0) % 4
          ],
        }}
      >
        <strong>
          <span aria-hidden="true">
            {{ foundry: '⚒', canyon: '△', tal: '♜', castle: '♖', frostdragon: '❄' }[e.kind]}
          </span>{' '}
          {title(e)}
        </strong>
        <small>
          {pending(e) ? 'To review · ' : ''}
          {partial(e) ? 'Partial record' : 'Complete roster'} · {e.rows.length} recorded · View attendance ›
        </small>
      </button>
    ));
  }
  const recent = visible.filter((e) => e.date >= day(now - 30 * 86400000)),
    older = visible.filter((e) => !recent.includes(e));
  function record() {
    if (resume && !confirm('Replace the unfinished draft?')) return;
    start(blankDraft(state, alliance || tags[0] || '', cal ? date : '', historyKind || previousKind || 'foundry', historyLegion || 1, legionKind));
  }
  // The unfinished record follows the page's event type, alliance and legion filter.
  const draftFits = resume && (!previousKind || ((!historyKind || resume.kind === historyKind) &&
    (!historyLegion || !resume.legion || resume.legion === historyLegion) && (!alliance || !resume.alliance || resume.alliance === alliance)));
  const feedback = <>
    {message && <p role="status" className="pa-confirmation">{message}</p>}
    {draftFits && !draft && (previousKind ? <UnfinishedRecord draft={resume} onResume={() => start(resume)}/>
      : <button onClick={() => start(resume)}>Unfinished record · {title(resume)}</button>)}
  </>;
  return (
    <div className="past">
      {previousKind ? (
        <EventHistory kind={historyKind} kindOptions={kindOptions} setKind={chooseKind} alliance={alliance} legion={historyLegion}
          events={visible} {...{setLegion,open,back,record}}>{feedback}</EventHistory>
      ) : <>
        {feedback}
        {!(cal && openPlanner) && <button className="pa-new" onClick={record}>Record a past event</button>}
      </>}
      {!previousKind && (view === 'Reliability' ? (
        // The Attendance history card is no longer shown on Reliability; player profiles still use ReliabilityList.
        null
      ) : cal && openPlanner ? (
        <EventCalendar items={calendarItems({ events, records: saved(workspace), alliance, now })}
          {...{ date, setDate, now, onAddEvent }} onRecordPast={record} stateWide={calendarExtras}
          open={(i) => i.source === 'record' ? open(i.record)
            : i.start > now ? openPlanner(i.kind, { alliance: i.alliance, legion: i.legion, view: 'players', occurrenceId: i.event.occurrenceId })
            : viewPlan(i.event.key)}
          act={(i) => i.source === 'record' ? open(i.record)
            : openPlanner(i.kind, { alliance: i.alliance, legion: i.legion, view: 'attendance', occurrenceId: i.event.occurrenceId })} />
      ) : cal ? (
        <section className="pa-panel pa-calendar">
          <Month {...{ date, setDate, now, events: visible }} />
          <div className="pa-agenda">
            <label>
              Past date · UTC
              <input
                type="date"
                max={day(now)}
                value={date}
                onChange={(e) => {
                  if (e.target.value && e.target.value <= day(now)) setDate(e.target.value);
                }}
              />
            </label>
            {list(visible.filter((e) => e.date === date))}
            {!visible.some((e) => e.date === date) && <small>No events recorded.</small>}
          </div>
        </section>
      ) : (
        visible.length > 0 && (
          <section className="pa-panel">
            <h3>Attendance history</h3>
            {list(recent.filter(pending))}
            <details>
              <summary>Recent events ({recent.filter((e) => !pending(e)).length})</summary>
              {list(recent.filter((e) => !pending(e)))}
            </details>
            {!!older.length && (
              <details>
                <summary>View older events · {older.filter(pending).length} to review</summary>
                {list(older)}
              </details>
            )}
          </section>
        )
      ))}
      {viewing && saved(workspace).some((e) => e.id === viewing.id) && (
        <AttendancePage
          key={viewing.id}
          record={saved(workspace).find((e) => e.id === viewing.id)}
          initialToast={viewing.toast}
          {...{ index, actor, onSave }}
          close={(msg) => {
            setViewing(null);
            if (msg) notice(msg);
          }}
        />
      )}
      {draft?.v2 && (
        <AttendanceRecorder
          key={draft.id}
          initial={draft}
          {...{ store, index, all, now, tags, actor, onSave, notice, workspace }}
          close={() => start(null)}
          onSaved={(record, msg) => {
            start(null);
            setViewing({ id: record.id, toast: msg });
          }}
          openExisting={(e) => {
            start(null);
            setTimeout(() => open(e), 0);
          }}
        />
      )}
      {draft && !draft.v2 && (
        <Wizard
          guided={start}
          initial={draft}
          {...{ store, index, all, now, tags, actor, onSave, viewPlan, notice }}
          close={() => start(null)}
        />
      )}
    </div>
  );
}
