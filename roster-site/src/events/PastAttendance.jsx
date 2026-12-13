import { Sheet, PlayerSearch } from '../foundry/PlayerSearch.jsx';
import { createPortal, flushSync } from 'react-dom';
import { EventHistory } from './EventHistory.jsx';
import { useImperativeHandle, useState, useMemo, useEffect, useRef } from 'react';
import { PlayerAvatar } from '../../../src/components/players/PlayerAvatar.jsx';
import { fields, fold, readRows, editBlock } from '../foundry/registrationLines.js';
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
import { isPreviousEvent } from '../../../src/services/eventVisibility.js';
import './past.css';

const uid = () => crypto.randomUUID();
const blank = (state, alliance, date = '', kind = 'foundry', legion = 1) => ({
  state,
  alliance: stateWide(kind) ? '' : alliance,
  date,
  kind,
  legion: legionKind(kind) ? legion : null,
  time: '',
  method: 'known',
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
const prompts = {
  attended: ['Which combatants attended?', 'Combatants attended'],
  participated: ['Which substitutes attended?', 'Substitutes attended'],
  'no-show': ['Which combatants were absent?', 'Combatants absent'],
  excused: ['Who was excused?', 'Excused'],
};
function pathFor(d) {
  return Object.keys(prompts).filter(
    (k) =>
      !(d.method === 'absent' && ['attended', 'participated'].includes(k)) &&
      !(k === 'participated' && stateWide(d.kind)),
  );
}
function belongs(r, k) {
  return r.status === k && (k !== 'no-show' || r.role !== 'sub');
}
function initialBlock(d, k) {
  const rows = d.rows.filter((r) => belongs(r, k));
  return {
    text: rows.map((r) => r.name).join('\n') + (d.paste ? (rows.length ? '\n' : '') + d.paste : ''),
    pins: Object.fromEntries(rows.map((r, i) => [i, { id: r.id, name: r.name }])),
  };
}
const plain = { autoCorrect: 'off', autoCapitalize: 'none', spellCheck: false, autoComplete: 'off' };
function Attendance({ d, patch, index, advance, actions }) {
  const k = d.question || pathFor(d)[0],
    role = k === 'participated' ? 'sub' : 'join';
  const [search, showSearch] = useState(false);
  const input = useRef(),
    check = useRef();
  const block = useMemo(() => d.block || initialBlock(d, k), [d.block, d.rows, d.paste, k]);
  const [ready, setReady] = useState(block);
  useEffect(() => {
    const timer = setTimeout(() => setReady(block), 300);
    return () => clearTimeout(timer);
  }, [block]);
  const current = useMemo(() => new Map(d.rows.map((r) => [r.id, r])), [d.rows]);
  function resolve(b) {
    const matches = [],
      issues = [],
      seen = new Set();
    for (const line of readRows(b, role, d.legion || 1, index)) {
      const { player: p, pin } = line;
      const old = current.get(p?.id || pin?.id);
      let reason = line.issue;
      if (pin && !p && old) reason = '';
      if (!reason) {
        const id = p?.id || old.id;
        if (seen.has(id)) reason = 'Already in this list.';
        else if (old && !belongs(old, k) && !['pending', 'not-called', 'unknown'].includes(old.status))
          reason = 'Already recorded as ' + statuses[old.status] + '. Edit that result first.';
        else if (old && old.role !== role && k !== 'excused')
          reason = 'Registered as a ' + (old.role === 'sub' ? 'substitute.' : 'combatant.');
        else if (!old && d.alliance && p.allianceTag !== d.alliance && pin?.alliance !== d.alliance)
          reason = 'Confirm membership of ' + d.alliance + ' for this event.';
        else {
          seen.add(id);
          matches.push({
            ...old,
            id,
            name: old?.name || p.name,
            role: old?.role || role,
            status: k,
            confirmed: false,
          });
        }
      }
      if (reason)
        issues.push({
          ...line,
          reason,
          choices: reason.startsWith('Confirm membership')
            ? [p]
            : ['Possible match', 'Choose the correct player'].includes(line.issue)
              ? line.choices
              : [],
        });
    }
    return { matches, issues, seen };
  }
  const result = useMemo(() => resolve(ready), [ready, current, index, k, d.alliance, d.legion]);
  const { matches, issues, seen } = result;
  function update(next) {
    patch({ block: next });
  }
  function choose(p, i) {
    const lines = block.text.split('\n');
    if (i === undefined) i = lines.at(-1)?.trim() ? lines.length : lines.length - 1;
    lines[i] = p.name;
    const next = editBlock(block, lines.join('\n'));
    next.pins[i] = {
      id: p.id,
      name: p.name,
      alliance:
        p.allianceTag === d.alliance ||
        !d.alliance ||
        issues.some((x) => x.i === i && x.reason.startsWith('Confirm membership'))
          ? d.alliance
          : null,
    };
    flushSync(() => {
      update(next);
      setReady(next);
      showSearch(false);
    });
    input.current.focus();
    input.current.setSelectionRange(next.text.length, next.text.length);
    input.current.scrollTop = input.current.scrollHeight;
  }
  function go(answer, reverse = false) {
    const res = ready === block ? result : resolve(block);
    setReady(block);
    if (res.issues.length) {
      requestAnimationFrame(() => check.current?.scrollIntoView({ block: 'nearest' }));
      return;
    }
    const rows = d.rows.flatMap((r) =>
      res.seen.has(r.id)
        ? []
        : !belongs(r, k)
          ? [r]
          : !res.seen.has(r.id) && d.roster?.includes(r.id)
            ? [{ ...r, status: r.role === 'sub' ? 'not-called' : 'unknown', note: '', confirmed: false }]
            : [],
    );
    advance([...rows, ...res.matches], answer, reverse);
  }
  useImperativeHandle(actions, () => go);
  return (
    <>
      <h3 className="pa-question">{prompts[k][0]}</h3>
      <div className="pa-row pa-find">
        <small>{k === 'no-show' ? 'Only agreed commitments' : 'One username per line'}</small>
        <button
          aria-haspopup="dialog"
          onClick={() => {
            setReady(block);
            showSearch(true);
          }}
        >
          Search players
        </button>
      </div>
      {search &&
        createPortal(
          <Sheet label="Search players" close={() => showSearch(false)}>
            <PlayerSearch
              roster={[...index.byId.values()]}
              local={(p) => !d.alliance || p.allianceTag === d.alliance}
              excluded={(p) => {
                const r = current.get(p.id);
                return (
                  seen.has(p.id) ||
                  (!!r &&
                    ((!belongs(r, k) && !['pending', 'unknown', 'not-called'].includes(r.status)) ||
                      (k !== 'excused' && r.role !== role)))
                );
              }}
              identity={(p) => <Person p={p} />}
              insert={(p) => choose(p)}
            />
          </Sheet>,
          document.body,
        )}
      <textarea
        {...plain}
        ref={input}
        rows={4}
        aria-label="Usernames"
        placeholder="Type or paste names"
        value={block.text}
        onChange={(e) => update(editBlock(block, e.target.value))}
      />
      <div className="pa-row" aria-live="polite">
        <span data-result="attended">✓ {matches.length} matched</span>
        {ready !== block
          ? 'Matching…'
          : issues.length > 0 && <span data-result="excused">{issues.length} to check</span>}
      </div>
      {ready === block && issues.length > 0 && (
        <div ref={check} className="pa-check">
          <strong>Check “{issues[0].name}”</strong>
          <p>{issues[0].reason}</p>
          {issues[0].choices.map((p) => (
            <button key={p.id} className="pa-row" onClick={() => choose(p, issues[0].i)}>
              <Person p={p} />
              Confirm
            </button>
          ))}
          <button
            onClick={() => {
              const i = issues[0].i;
              const text = block.text
                .split('\n')
                .filter((_, j) => j !== i)
                .join('\n');
              const pins = Object.fromEntries(
                Object.entries(block.pins)
                  .filter(([j]) => +j !== i)
                  .map(([j, v]) => [+j > i ? j - 1 : j, v]),
              );
              update({ text, pins });
            }}
          >
            Remove entry
          </button>
        </div>
      )}
      <div className="pa-row">
        Recently matched<small>{matches.length} total</small>
      </div>
      {matches
        .slice(-4)
        .reverse()
        .map((r) => (
          <div key={r.id} className="pa-row pa-recent">
            <Person r={r} p={index.byId.get(r.id)} />
            <span data-result="attended">✓</span>
          </div>
        ))}
      {!block.text.trim() && (
        <div className="pa-row pa-skip">
          {['None', 'I don’t know'].map((a) => (
            <button key={a} aria-pressed={d.answers?.[k] === a} onClick={() => go(a)}>
              {a}
            </button>
          ))}
        </div>
      )}
    </>
  );
}

function Review({ d, index, patch, open }) {
  const full = d.method === 'full',
    eligible = d.rows.filter((r) => r.role === 'join' && r.status === 'pending').length;
  function edit(id, change) {
    patch({ rows: d.rows.map((r) => (r.id === id ? { ...r, ...change } : r)) });
  }
  return (
    <>
      <h3 className="pa-question">Review attendance</h3>
      {pathFor(d).map((k) => {
        const count = d.rows.filter((r) => belongs(r, k)).length;
        return (
          <button className="pa-row pa-total" key={k} onClick={() => open(k)}>
            <span>{prompts[k][1]}</span>
            <strong data-result={k}>{count || (d.answers?.[k] === 'None' ? 0 : '—')}</strong> Edit
          </button>
        );
      })}
      <small>
        {partial(d)
          ? 'Partial record · Unrecorded players will not be marked absent or attended.'
          : 'Complete roster'}
      </small>
      {['pending', 'unknown', 'not-called', 'no-show'].map((s) => {
        const n = d.rows.filter((r) => r.status === s && (s !== 'no-show' || r.role === 'sub')).length;
        return n ? (
          <small key={s}>
            {s === 'no-show' ? 'Missed call-ups' : statuses[s]} · {n}
          </small>
        ) : null;
      })}
      <small>Substitutes who weren’t called up are excluded from reliability.</small>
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
      <details>
        <summary>Players and notes · {d.rows.length}</summary>
        {d.rows.map((r) => (
          <div className="pa-player" key={r.id}>
            <div className="pa-row pa-edit">
              <Person r={r} p={index.byId.get(r.id)} />
              <select
                aria-label={'Role for ' + r.name}
                value={r.role}
                onChange={(e) => {
                  const role = e.target.value;
                  edit(r.id, {
                    role,
                    status: options(d.method, role).includes(r.status)
                      ? r.status
                      : options(d.method, role)[0],
                    confirmed: false,
                  });
                }}
              >
                <option value="join">Combatant</option>
                <option value="sub">Substitute</option>
              </select>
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
      </details>
    </>
  );
}
function Summary({ e, index, remove }) {
  const [filter, setFilter] = useState('');
  const visible = e.rows.filter((r) => !filter || r.status === filter);

  return (
    <>
      <h3>
        {e.method === 'full' ? 'Full roster' : e.method === 'absent' ? 'Absences only' : 'Partial roster'} ·{' '}
        {pending(e) ? 'To review' : 'Reviewed'}
      </h3>
      <div className="pa-totals" role="group" aria-label="Filter attendance">
        {['', 'no-show', 'excused', 'pending', 'unknown', 'attended', 'participated', 'not-called'].map(
          (key) => {
            const n = key ? e.rows.filter((r) => r.status === key).length : e.rows.length;
            return n ? (
              <button
                key={key}
                aria-pressed={filter === key}
                onClick={() => setFilter(filter === key ? '' : key)}
              >
                <span data-result={key}>
                  {key === 'no-show' ? 'No-shows' : statuses[key] || 'All'} <strong>{n}</strong>
                </span>
              </button>
            ) : null;
          },
        )}
      </div>
      {partial(e) && (
        <small>
          {!e.rows.some((r) => ['attended', 'participated'].includes(r.status)) &&
            'Attendance not recorded. '}
          Unrecorded players will not be marked absent or attended.
        </small>
      )}
      {e.note && <p>{e.note}</p>}
      {visible.map((r) => (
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
      <details>
        <summary>Event options</summary>
        <button className="pa-delete" onClick={remove}>
          Remove event
        </button>
      </details>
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
function Wizard({ initial, store, index, all, now, tags, actor, onSave, close, viewPlan, notice }) {
  const [d, set] = useState(initial),
    [error, warn] = useState(''),
    [busy, wait] = useState(false),
    [count, increment] = useState(0),
    [storageError, fail] = useState(false);
  const body = useRef(),
    actions = useRef();
  const path = pathFor(d),
    question = d.question || path[0];
  const position = d.step === 0 ? 0 : d.step === 2 ? path.length + 1 : path.indexOf(question) + 1;
  const importText = d.importText || '';
  const [savingDraft, markDraft] = useState(false);
  function useRoster(rows) {
    if (!rows.length) return warn('Enter a registration roster first.');
    const ids = new Set(d.rows.map((r) => r.id));
    const add = [];
    for (const { id, name, role } of rows) {
      if (ids.has(id)) continue;
      ids.add(id);
      add.push({ id, name, role, status: role === 'sub' ? 'not-called' : 'pending' });
    }
    patch({
      importText: '',
      method: 'full',
      roster: [...new Set([...(d.roster || []), ...rows.map((r) => r.id)])],
      rows: [...d.rows, ...add],
    });
  }
  function advance(rows, answer, reverse) {
    const next = path[path.indexOf(question) + (reverse ? -1 : 1)];
    const target = d.returnReview ? 2 : next ? 1 : reverse ? 0 : 2;
    if (target === 2) {
      if (
        question === 'excused' &&
        (answer === 'I don’t know' ||
          d.answers?.attended === 'I don’t know' ||
          d.answers?.['no-show'] === 'I don’t know')
      ) {
        rows = rows.map((r) =>
          r.status === 'pending' && d.roster?.includes(r.id) ? { ...r, status: 'unknown' } : r,
        );
      }
      if (!rows.length) return warn('Enter at least one name before review. Use Back to add players.');
      try {
        validate({ ...d, rows: rows.map((r) => ({ ...r, confirmed: true })) });
      } catch (e) {
        return warn(e.message);
      }
    }
    patch({
      rows,
      step: target,
      question: target === 1 ? next : null,
      answers: { ...d.answers, [question]: answer },
      block: null,
      paste: '',
      returnReview: false,
    });
  }
  const typing = useRef(false);
  function leave() {
    if (!d.view && typing.current) {
      try {
        localStorage.setItem(store, JSON.stringify(d));
      } catch {
        fail(true);
        return;
      }
    }
    close();
  }
  const ref = useRef(),
    original = all.find((r) => r.id === d.id);
  const similar = all.filter(
    (e) => duplicate(e, d) && !d.separate?.includes(e.id) && !e.separate?.includes(d.id),
  );
  // iOS shrinks the visual viewport while leaving the layout viewport intact.
  useEffect(() => {
    if (!window.visualViewport) return;
    const viewport = window.visualViewport;
    const sheet = ref.current;
    const scroller = body.current;
    let frame;
    let height = viewport.height;
    let reveal = false;
    function fit() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        // Follow Safari's viewport, but never pull a manual scroll back to the input.
        const shrinking = viewport.height < height;
        const field = document.activeElement;
        const editing = scroller.contains(field) && field.matches('input,textarea,select');
        const wasVisible =
          editing && field.getBoundingClientRect().top >= scroller.getBoundingClientRect().top;
        height = viewport.height;
        sheet.style.setProperty('--pa-height', height + 'px');
        sheet.style.setProperty('--pa-top', viewport.offsetTop + 'px');
        const shouldReveal = editing && (reveal || (shrinking && wasVisible));
        reveal = false;
        if (!shouldReveal) return;
        const bounds = scroller.getBoundingClientRect();
        const rect = field.getBoundingClientRect();
        if (rect.bottom > bounds.bottom - 8) scroller.scrollTop += rect.bottom - bounds.bottom + 8;
        else if (rect.top < bounds.top + 8) scroller.scrollTop += rect.top - bounds.top - 8;
      });
    }
    function focusField() {
      reveal = true;
      fit();
    }
    fit();
    scroller.addEventListener('focusin', focusField);
    viewport.addEventListener('resize', fit);
    viewport.addEventListener('scroll', fit);
    return () => {
      cancelAnimationFrame(frame);
      scroller.removeEventListener('focusin', focusField);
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
  }, [d.step, d.id, question]);
  useEffect(() => {
    if (d.view) return;
    function persist() {
      try {
        localStorage.setItem(store, JSON.stringify(d));
        fail(false);
        markDraft(false);
      } catch {
        fail(true);
      }
    }
    if (!typing.current) {
      persist();
      return;
    }
    const timer = setTimeout(persist, 250);
    window.addEventListener('pagehide', persist);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('pagehide', persist);
    };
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
    typing.current =
      (Object.hasOwn(next, 'block') || Object.hasOwn(next, 'importText')) && Object.keys(next).length === 1;
    markDraft(typing.current);
    set({ ...d, ...next });
  }
  function step(n) {
    if (n > 0 && detailsError(d, Date.now())) return warn(detailsError(d, Date.now()));
    if (n > 0 && similar.length) return warn('Check the similar event first.');
    patch({ step: n, question: n === 1 ? path[0] : null });
  }
  async function save(again, remove = false) {
    if (!remove) {
      try {
        validate({ ...d, rows: d.rows.map((r) => ({ ...r, confirmed: true })) });
      } catch (e) {
        return warn(e.message);
      }
    }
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
      const { step, role, paste, view, question, block, answers, roster, importText, returnReview, ...data } =
        d;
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
  const prev = useMemo(
    () =>
      all.filter(
        (e) =>
          e.kind === d.kind &&
          e.alliance === d.alliance &&
          e.legion === d.legion &&
          e.rows.length &&
          e.id !== d.id,
      ),
    [all, d.kind, d.alliance, d.legion, d.id],
  );
  return (
    <dialog
      ref={ref}
      className="past pa-sheet"
      data-entry="true"
      data-question={d.step === 1}
      aria-label="Past event"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) leave();
      }}
    >
      <div className="pa-row pa-header">
        <h2 tabIndex={-1}>
          {d.view ? 'Attendance history' : d.baseVersion ? 'Edit attendance' : 'Record event'}
        </h2>
        {!d.view && !storageError && (
          <small style={{ marginLeft: 'auto' }}>{savingDraft ? 'Saving…' : 'Draft saved ✓'}</small>
        )}
        <button type="button" aria-label="Close" disabled={busy} onClick={leave}>
          ×
        </button>
      </div>
      <fieldset disabled={busy} ref={body} className="pa-content">
        {count > 0 && <small role="status">{count} saved · Next event</small>}
        {!d.view && (
          <div className="pa-progress">
            <div className="pa-row">
              <small>
                Step {position + 1} of {path.length + 2}
              </small>
              <small>{d.step === 0 ? 'Event details' : d.step === 1 ? 'Attendance' : 'Review'}</small>
            </div>
            <div className="pa-row">
              {Array.from({ length: path.length + 2 }, (_, i) => (
                <i key={i} data-lit={i <= position} />
              ))}
            </div>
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
                      roster: [],
                      answers: {},
                      importText: '',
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
                  if (method !== 'full' && importText.trim())
                    return warn('Import or clear the roster first.');
                  if (method === 'absent' && d.rows.some((r) => !['no-show', 'excused'].includes(r.status)))
                    return warn('Keep known attendance to preserve existing results.');
                  patch({ method });
                }}
              >
                {name}
                <small>{desc}</small>
              </button>
            ))}
            {d.method === 'full' && (
              <>
                {prev.length > 0 && (
                  <details className="pa-rosters">
                    <summary>Use a previous roster</summary>
                    {prev.map((e) => (
                      <button key={e.id} onClick={() => useRoster(e.rows)}>
                        {title(e)} · {e.rows.length}
                      </button>
                    ))}
                  </details>
                )}
                <details open={importText ? true : undefined}>
                  <summary>Paste a registration roster</summary>
                  <textarea
                    {...plain}
                    placeholder="Names or registration list"
                    value={importText}
                    onChange={(e) => patch({ importText: e.target.value })}
                  />
                  <button
                    onClick={() => {
                      try {
                        const found = matchList(importText, index, d.legion, 'join');
                        if (
                          d.alliance &&
                          found.some(({ player }) => player.allianceTag !== d.alliance) &&
                          !confirm('Include players outside ' + d.alliance + ' for this event?')
                        )
                          return;
                        useRoster(
                          found.map(({ player, role }) => ({ id: player.id, name: player.name, role })),
                        );
                      } catch (e) {
                        warn(e.message);
                      }
                    }}
                  >
                    Import roster
                  </button>
                </details>
                {d.rows.length > 0 && (
                  <small>{d.rows.length} players · Only names and roles are copied.</small>
                )}
              </>
            )}
          </>
        ) : (
          <>
            <small>{title(d)}</small>
            {d.step === 1 ? (
              <Attendance key={question} {...{ d, index, patch, actions, advance }} />
            ) : d.view ? (
              <Summary e={d} index={index} remove={() => save(false, true)} />
            ) : (
              <Review
                {...{ d, index, patch }}
                open={(question) => patch({ question, step: 1, returnReview: true })}
              />
            )}
          </>
        )}
      </fieldset>
      <fieldset disabled={busy} className="pa-footer">
        {error && (
          <p style={{ gridColumn: '1/-1' }} role="alert">
            {error}
          </p>
        )}
        {d.view ? (
          <>
            <button
              className="primary"
              onClick={() => patch({ view: false, step: 2, role: 'join', paste: '' })}
            >
              Edit attendance
            </button>
          </>
        ) : d.step === 2 ? (
          <>
            <div className="pa-row">
              <button onClick={() => patch({ step: 1, question: path.at(-1) })}>Back</button>
              <button onClick={() => step(0)}>Event details</button>
            </div>
            <button className="primary" onClick={() => save(false)}>
              {busy ? 'Saving…' : 'Save attendance'}
            </button>
            <button onClick={() => save(true)}>Save and record another</button>
          </>
        ) : d.step === 1 ? (
          <>
            <button onClick={() => actions.current(null, true)}>Back</button>
            <button className="primary" onClick={() => actions.current(null)}>
              Continue
            </button>
          </>
        ) : (
          <button
            className="primary"
            onClick={() =>
              importText.trim() ? warn('Import or clear the registration roster first.') : step(1)
            }
          >
            Continue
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
}) {
  const [historyLegion, setLegion] = useState(initialLegion || 0);
  const state = scopeOf(workspace),
    store = 'past-v1:' + state + ':' + scope;
  useEffect(() => {
    notice('');
  }, [view, alliance]);
  const [date, setDate] = useState(day(now - 86400000)),
    [draft, start] = useState(null),
    [message, notice] = useState('');
  const index = useMemo(() => {
    const people = new Map((workspace.players || []).map((p) => [String(p.id), p]));
    for (const e of saved(workspace))
      for (const r of e.rows) {
        const p = people.get(r.id);
        if (!p) people.set(r.id, { id: r.id, username: r.name, allianceTag: 'Former' });
        else if (r.name && r.name !== p.username)
          people.set(r.id, { ...p, pastUsernames: [...new Set([...(p.pastUsernames || []), r.name])] });
      }
    return rosterIndex([...people.values()]);
  }, [workspace]);
  const tags = [
    ...new Set([...available, ...[...index.byId.values()].map((p) => p.allianceTag).filter(Boolean)]),
  ];
  const all = useMemo(
    () =>
      [...saved(workspace), ...plannerHistory(events, state, now)].sort(
        (a, b) => b.date.localeCompare(a.date) || (b.time || '').localeCompare(a.time || ''),
      ),
    [workspace, events, state, now],
  );
  const finished = new Set(events.filter((e) => isPreviousEvent(e, now)).map((e) => e.key));
  const visible = all.filter(
    (e) =>
      (!alliance || !e.alliance || e.alliance === alliance) &&
      (!previousKind ||
        (previousKind === e.kind &&
          (!historyLegion || historyLegion === e.legion) &&
          (!e.planner || finished.has(e.id)))),
  );
  const cal = view === 'Calendar',
    resume = read(store);
  function open(e) {
    if (e.planner) return viewPlan(e.id);
    start({ ...e, baseVersion: e.version, step: 2, view: true });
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
    start(
      blank(state, alliance || tags[0] || '', cal ? date : '', previousKind || 'foundry', historyLegion || 1),
    );
  }
  const feedback = (
    <>
      {message && <p role="status">{message}</p>}
      {resume && !draft && <button onClick={() => start(resume)}>Resume draft · {title(resume)}</button>}
    </>
  );
  return (
    <div className="past">
      {previousKind ? (
        <EventHistory
          kind={previousKind}
          alliance={alliance}
          legion={historyLegion}
          events={visible}
          {...{ setLegion, open, back, record }}
        >
          {feedback}
        </EventHistory>
      ) : (
        <>
          {feedback}
          <button className="pa-new" onClick={record}>
            Record a past event
          </button>
        </>
      )}
      {!previousKind &&
        (view === 'Reliability' ? (
          <ReliabilityList all={visible} index={index} open={open} />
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
      {draft && (
        <Wizard
          initial={draft}
          {...{ store, index, all, now, tags, actor, onSave, viewPlan, notice }}
          close={() => start(null)}
        />
      )}
    </div>
  );
}
