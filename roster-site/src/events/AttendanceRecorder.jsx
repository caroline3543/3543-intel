import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { plannerSlot } from '../../../src/services/eventPlanner.js';
import { kinds, stateWide, legionKind, title, day, duplicate, validate } from './history.js';
import {
  CATEGORY,
  question,
  nameOf,
  categories,
  entryCategories,
  steps,
  limits,
  parseLine,
  label,
  sameName,
  candidates,
  prefer,
  analyse,
  summary,
  totalsWarnings,
  recalc,
  rosterFrom,
  classified,
  search,
  toRecord,
  eventError,
  aliasKey,
} from './recorder.js';
import { fold } from '../foundry/registrationLines.js';
import { PlayerSearchSheet, Avatar } from './PlayerSearchSheet.jsx';
import { transferredRow, transferLabel } from './recorder.js';
import './recorder.css';

const uid = () => crypto.randomUUID();
export const Icon = {
  back: (
    <svg width="12" height="20" viewBox="0 0 13 22" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M11 2 2 11l9 9" />
    </svg>
  ),
  ok: (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
      <circle cx="12" cy="12" r="9.5" />
      <path d="m7.8 12.2 2.9 2.9 5.5-6.2" />
    </svg>
  ),
  warn: (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <circle cx="12" cy="12" r="9.5" />
      <path d="M12 7v6M12 16.5v.6" />
    </svg>
  ),
  unknown: (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <circle cx="12" cy="12" r="9.5" />
      <path d="M9.6 9.4a2.5 2.5 0 1 1 3.4 2.4c-.6.3-1 .9-1 1.6v.4M12 17v.5" />
    </svg>
  ),
  search: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" aria-hidden="true">
      <circle cx="10.5" cy="10.5" r="7" />
      <path d="m20 20-4.4-4.4" />
    </svg>
  ),
  chev: (
    <svg width="8" height="14" viewBox="0 0 8 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <path d="m1 1 6 6-6 6" />
    </svg>
  ),
};
export const shortDate = (date) =>
  date ? new Date(date + 'T00:00:00Z').toLocaleDateString('en-NZ', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }) : '';

// Keeps a full-screen page sized to the visible area above the iPhone keyboard, and reports whether
// the keyboard is open while a given field has focus.
export function useKeyboardFit(ref, field) {
  const [kb, setKb] = useState(false);
  useEffect(() => {
    const vv = window.visualViewport,
      el = ref.current;
    let frame;
    function fit() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (vv && el) {
          el.style.setProperty('--ar-h', vv.height + 'px');
          el.style.setProperty('--ar-top', vv.offsetTop + 'px');
        }
        const typing = field ? document.activeElement === field.current : /^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName || '');
        setKb(Boolean(typing && vv && window.innerHeight - vv.height > 120));
      });
    }
    fit();
    vv?.addEventListener('resize', fit);
    vv?.addEventListener('scroll', fit);
    document.addEventListener('focusin', fit);
    document.addEventListener('focusout', fit);
    return () => {
      cancelAnimationFrame(frame);
      vv?.removeEventListener('resize', fit);
      vv?.removeEventListener('scroll', fit);
      document.removeEventListener('focusin', fit);
      document.removeEventListener('focusout', fit);
    };
  }, [ref, field]);
  return kb;
}

export function ConfirmDialog({ dialog, onClose }) {
  if (!dialog) return null;
  return (
    <div className="ar-dlg" role="alertdialog" aria-modal="true" aria-labelledby="ar-dlg-t">
      <div>
        <h3 id="ar-dlg-t">{dialog.title}</h3>
        <p>{dialog.body}</p>
        {dialog.buttons.map((b) => (
          <button
            type="button"
            key={b.label}
            className={b.danger ? 'ar-danger' : ''}
            onClick={() => {
              onClose();
              b.run?.();
            }}
          >
            {b.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function AttendanceRecorder({ initial, store, index: baseIndex, all, now, tags, actor, onSave, close, workspace, openExisting, onSaved }) {
  const [d, setD] = useState(() => ({ remembered: {}, ...initial }));
  const [sheet, setSheet] = useState(null);
  const [dialog, setDialog] = useState(null);
  const [toast, setToast] = useState('');
  const [showAll, setShowAll] = useState(false);
  const [caret, setCaret] = useState(-1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [storageError, setStorageError] = useState(false);
  const page = useRef(),
    names = useRef(),
    pendingCaret = useRef(null),
    heading = useRef(),
    body = useRef();
  const kb = useKeyboardFit(page, names);
  // Remembered corrections from the workspace, plus any made in this record (saved with it).
  const index = useMemo(() => ({ ...baseIndex, aliases: { ...(baseIndex.aliases || {}), ...(d.remembered || {}) } }), [baseIndex, d.remembered]);
  const original = all.find((e) => e.id === d.id && !e.planner);

  // ---------- registration rosters: suggestions only ----------
  const sources = useMemo(() => {
    const out = [];
    if (legionKind(d.kind) && d.alliance && d.legion) {
      const slot = plannerSlot(workspace?.foundry, d.kind, d.alliance, d.legion);
      if (Object.values(slot.registrations || {}).some((r) => r === 'join' || r === 'sub'))
        out.push({ key: 'current', name: 'Current registration', roles: slot.registrations });
    }
    for (const e of all) {
      if (out.filter((s) => s.key !== 'current').length >= 2) break;
      if (e.id === d.id || e.kind !== d.kind || e.alliance !== (stateWide(d.kind) ? '' : d.alliance) || e.legion !== d.legion) continue;
      if (e.method !== 'full' || !e.rows.length) continue;
      out.push({
        key: e.id,
        name: 'Roster from ' + shortDate(e.date) + (e.time ? ' · ' + e.time + ' UTC' : ''),
        roles: Object.fromEntries(e.rows.map((r) => [String(r.id), r.role])),
      });
    }
    return out.map((s) => rosterFrom(s, index)).filter((s) => s.count.join + s.count.sub > 0);
  }, [all, d.kind, d.alliance, d.legion, d.id, index, workspace]);
  const roster = sources.find((s) => s.key === d.rosterKey) || null;

  const st = steps(d);
  const key = d.step === 'event' || d.step === 'review' || st.includes(d.step) ? d.step : 'totals';
  const similar = all.filter((e) => duplicate(e, d) && !d.separate?.includes(e.id) && !e.separate?.includes(d.id));

  // ---------- persistence ----------
  useEffect(() => {
    try {
      localStorage.setItem(store, JSON.stringify(d));
      setStorageError(false);
    } catch {
      setStorageError(true);
    }
  }, [d, store]);
  useEffect(() => {
    page.current.showModal();
  }, []);
  useEffect(() => {
    setError('');
    setShowAll(false);
    if (body.current) body.current.scrollTop = 0;
    heading.current?.focus({ preventScroll: true });
  }, [key]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 3000);
    return () => clearTimeout(t);
  }, [toast]);
  useLayoutEffect(() => {
    if (pendingCaret.current == null || !names.current) return;
    const pos = Math.min(pendingCaret.current, names.current.value.length);
    pendingCaret.current = null;
    names.current.focus();
    names.current.setSelectionRange(pos, pos);
    setCaret(names.current.value.slice(0, pos).split('\n').length - 1);
  });
  // With the keyboard open, show as many of the newest matches as fit above it.
  useLayoutEffect(() => {
    const rows = [...(body.current?.querySelectorAll('.ar-recent .ar-prow') || [])];
    rows.forEach((r) => (r.hidden = false));
    if (!kb || !body.current) return;
    for (let i = rows.length - 1; i > 0 && body.current.scrollHeight > body.current.clientHeight + 1; i--) rows[i].hidden = true;
  });

  // ---------- state helpers ----------
  const patch = (next) => setD((cur) => ({ ...cur, ...(typeof next === 'function' ? next(cur) : next) }));
  const go = (step) => {
    setSheet(null);
    patch({ step });
  };
  function next() {
    const k = key;
    names.current?.blur();
    setD((cur) => {
      let partial = cur.partial;
      if (CATEGORY[k]) {
        const a = analyse(cur, k, index, roster);
        if (a.E != null && a.n === a.E) {
          partial = { ...partial };
          delete partial[k];
        }
      }
      const list = steps(cur),
        i = list.indexOf(k);
      return { ...cur, partial, step: list[Math.min(i + 1, list.length - 1)] || 'review' };
    });
    setSheet(null);
  }
  function back() {
    if (key === 'event') return cancel();
    if (key === 'totals') return go('event');
    const list = steps(d),
      i = key === 'review' ? list.length - 1 : list.indexOf(key);
    if (i > 0) go(list[i - 1]);
  }
  const forget = () => {
    try {
      if (JSON.parse(localStorage.getItem(store))?.id === d.id) localStorage.removeItem(store);
    } catch {}
  };
  function cancel() {
    const entered = Object.values(d.text || {}).some((t) => t.trim()) || Object.values(d.totals || {}).some((v) => v != null);
    if (!entered) {
      forget();
      return close();
    }
    setDialog({
      title: 'Discard this record?',
      body: 'The totals and names you’ve entered will be lost. You can also keep it as a draft and finish later.',
      buttons: [
        { label: 'Discard', danger: true, run: () => (forget(), close()) },
        { label: 'Keep as draft', run: close },
        { label: 'Keep editing' },
      ],
    });
  }
  const setText = (k, value) => patch((cur) => ({ text: { ...cur.text, [k]: value } }));
  const lines = (k) => (d.text[k] || '').split('\n');
  function addNames(k, list) {
    const cur = (d.text[k] || '').replace(/\s+$/, '');
    setText(k, (cur ? cur + '\n' : '') + list.join('\n') + '\n');
  }
  function removeLine(k, i) {
    const l = lines(k);
    l.splice(i, 1);
    setText(k, l.join('\n'));
  }
  function removePlayer(k, id, text = d.text[k]) {
    return (text || '')
      .split('\n')
      .filter((raw) => {
        const former = d.transferred?.find(p => transferLabel(p) === raw.trim());
        if (former) return former.id !== id;
        const { text: t, fid } = parseLine(raw);
        const list = prefer(candidates(index, t, fid, CATEGORY[k].role), d, k, roster);
        return !(list.length === 1 && list[0].id === id);
      })
      .join('\n');
  }
  // Remember a correction when the typed text wasn't already this player's own unique name.
  function remember(typed, p, k) {
    const f = fold(typed);
    if (!f) return;
    const same = index.byName.get(f) || [];
    if (same.length === 1 && same[0].id === p.id) return;
    const role = CATEGORY[k].role;
    patch((cur) => ({ remembered: { ...(cur.remembered || {}), [aliasKey(typed, role)]: p.id } }));
    setToast(
      f === fold(p.name)
        ? `Next time, “${typed}” in ${role === 'sub' ? 'substitute' : 'combatant'} lists means this ${p.name}`
        : `Next time, “${typed}” will match ${p.name}`,
    );
  }

  // ---------- save ----------
  async function save() {
    if(busy)return;
    setError('');
    const record = toRecord(d, index, roster);
    if (!record.rows.length) return setError('Add at least one player before saving.');
    const changes = (original?.rows || [])
      .filter((r) => !record.rows.some((x) => x.id === r.id && x.status === r.status))
      .map(({ name, status }) => ({ name, status }));
    const full = {
      ...record,
      version: uid(),
      deleted: false,
      audit: [...(d.audit || []), { date: d.date, at: new Date().toISOString(), by: actor, changes }],
    };
    try {
      validate(full);
    } catch (e) {
      return setError(e.message);
    }
    setBusy(true);
    try {
      const remembered = d.remembered && Object.keys(d.remembered).length ? d.remembered : undefined;
      await onSave(remembered ? { ...full, rememberedMatches: remembered } : full);
      forget();
      onSaved(full, '');
    } catch (e) {
      setError(e.message || 'Unable to save. Try again.');
    } finally {
      setBusy(false);
    }
  }

  // ---------- views ----------
  const meta = [kinds[d.kind], d.alliance || (stateWide(d.kind) ? 'State-wide' : ''), d.legion && 'Legion ' + d.legion].filter(Boolean).join(' · ');
  const stepNo = key === 'totals' ? 1 : key === 'review' ? 3 : CATEGORY[key] ? 2 : 0;
  const bars = (n) => (
    <div className="ar-bars" aria-hidden="true">
      {[1, 2, 3].map((i) => (
        <i key={i} className={i <= n ? 'on' : ''} />
      ))}
    </div>
  );

  let content, footer;
  if (key === 'event') [content, footer] = eventView();
  else if (key === 'totals') [content, footer] = totalsView();
  else if (key === 'review') [content, footer] = reviewView();
  else [content, footer] = entryView(key);

  function eventView() {
    const wide = stateWide(d.kind);
    function change(next) {
      setD((cur) => {
        const changed = { ...cur, ...next, separate: [], rosterKey: '' };
        return { ...changed, ...recalc(changed, null) };
      });
    }
    return [
      <>
        <h1 className="ar-t1" tabIndex={-1} ref={heading}>
          Record attendance
        </h1>
        <p className="ar-meta">Which event are you recording?</p>
        <div className="ar-gap" />
        <label className="ar-field">
          <span>Event</span>
          <select
            className="ar-inp"
            value={d.kind}
            onChange={(e) => {
              const kind = e.target.value;
              change({ kind, legion: legionKind(kind) ? d.legion || 1 : null, alliance: stateWide(kind) ? '' : d.alliance || tags[0] || '' });
            }}
          >
            {Object.entries(kinds).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <div className="ar-two">
          <label className="ar-field">
            <span>Date</span>
            <input className="ar-inp" type="date" max={day(now)} value={d.date} onChange={(e) => change({ date: e.target.value })} />
          </label>
          <label className="ar-field">
            <span>Battle time · UTC</span>
            <input className="ar-inp" type="time" value={d.time} onChange={(e) => change({ time: e.target.value })} />
          </label>
        </div>
        {!wide && (
          <div className="ar-two">
            <label className="ar-field">
              <span>Alliance</span>
              <input className="ar-inp" list="ar-tags" maxLength={16} value={d.alliance} onChange={(e) => change({ alliance: e.target.value.toUpperCase() })} />
              <datalist id="ar-tags">
                {tags.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </datalist>
            </label>
            {d.legion != null && (
              <div className="ar-field">
                <span id="ar-legion">Legion</span>
                <div className="ar-seg" role="group" aria-labelledby="ar-legion">
                  {[1, 2].map((n) => (
                    <button key={n} type="button" aria-pressed={d.legion === n} onClick={() => change({ legion: n })}>
                      {n}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
        <div className="ar-field">
          <span id="ar-mode">What do you know?</span>
          <div className="ar-seg" role="group" aria-labelledby="ar-mode">
            <button type="button" aria-pressed={d.mode === 'full'} onClick={() => patch({ mode: 'full' })}>
              Full attendance
            </button>
            <button type="button" aria-pressed={d.mode === 'absent'} onClick={() => patch({ mode: 'absent' })}>
              Absences only
            </button>
          </div>
        </div>
        {sources.length > 0 && (
          <div className="ar-field">
            <span>Registration roster · optional, used only for suggestions</span>
            {sources.map((s) => (
              <label key={s.key} className="ar-roster">
                <span>
                  <b>{s.name}</b>
                  <small>
                    {s.count.join} combatant{s.count.join === 1 ? '' : 's'}
                    {s.count.sub ? ' · ' + s.count.sub + ' substitute' + (s.count.sub === 1 ? '' : 's') : ''}
                  </small>
                </span>
                <input
                  type="checkbox"
                  checked={d.rosterKey === s.key}
                  onChange={(e) =>
                    setD((cur) => {
                      const next = { ...cur, rosterKey: e.target.checked ? s.key : '' };
                      return { ...next, ...recalc(next, e.target.checked ? s : null) };
                    })
                  }
                />
              </label>
            ))}
          </div>
        )}
        <details className="ar-details">
          <summary>{d.note ? 'Edit event notes' : 'Add event notes'}</summary>
          <textarea className="ar-inp ar-notes" maxLength={500} value={d.note || ''} aria-label="Event notes" onChange={(e) => patch({ note: e.target.value })} />
        </details>
        {similar.length > 0 && (
          <div className="ar-card" role="group" aria-label="Possible duplicate">
            <span className="ar-c-g">{Icon.warn}</span>
            <span>
              <b>This event may already be recorded</b>
              <small>Open it to make corrections, or confirm it’s a separate event.</small>
              <span className="ar-acts">
                {similar.map((e) => (
                  <button key={e.id} type="button" className="ar-mini" onClick={() => openExisting(e)}>
                    Open {title(e)}
                  </button>
                ))}
                <button type="button" className="ar-mini ar-plain" onClick={() => patch({ separate: similar.map((e) => e.id) })}>
                  Separate event
                </button>
              </span>
            </span>
          </div>
        )}
      </>,
      <button
        type="button"
        className="ar-btn ar-primary"
        onClick={() => {
          const problem = eventError(d, now);
          if (problem) return setError(problem);
          if (similar.length) return setError('Check the possible duplicate first.');
          go('totals');
        }}
      >
        Continue
      </button>,
    ];
  }

  function totalsView() {
    const t = d.totals,
      cats = categories(d),
      lim = limits(d),
      wide = stateWide(d.kind);
    const cap = (g) => (roster ? roster.count[g] : lim?.[g]);
    const row = (k, text) =>
      cats.includes(k) && (
        <div className="ar-crow" key={k}>
          <label htmlFor={'ar-t-' + k}>
            {text}
            {d.calc[k] && <small>Calculated from roster</small>}
          </label>
          <input
            id={'ar-t-' + k}
            className={'ar-pill' + (d.calc[k] ? ' ar-calc' : '')}
            inputMode="numeric"
            pattern="[0-9]*"
            placeholder="—"
            aria-label={nameOf(d, k)}
            value={t[k] ?? ''}
            onChange={(e) => {
              const v = e.target.value.replace(/\D/g, '').slice(0, 3);
              setD((cur) => {
                const calc = { ...cur.calc };
                delete calc[k];
                const next = { ...cur, calc, totals: { ...cur.totals, [k]: v === '' ? null : Number(v) } };
                return { ...next, ...recalc(next, roster) };
              });
            }}
          />
        </div>
      );
    const group = (ks) => {
      const inUse = ks.filter((k) => cats.includes(k)),
        known = inUse.filter((k) => t[k] != null);
      return { v: known.reduce((a, k) => a + t[k], 0), all: known.length === inUse.length, any: known.length > 0 };
    };
    // Slots not accounted for are shown, never filled in: an event can run with fewer players.
    const total = (ks, g, labelText) => {
      const x = group(ks),
        c = cap(g),
        left = c != null && x.any ? c - x.v : 0;
      return (
        <div className="ar-ctot">
          <span>
            {labelText}
            {left > 0 && <small className="ar-left">{left} not entered{x.all ? '' : ' yet'}</small>}
          </span>
          <b className={c != null && x.v > c ? 'ar-c-e' : ''}>
            {x.any ? x.v + (x.all ? '' : '+') : '—'}
            {c != null ? ' / ' + c : ''}
          </b>
        </div>
      );
    };
    const warnings = totalsWarnings(d, roster);
    return [
      <>
        <h1 className="ar-t1" tabIndex={-1} ref={heading}>
          Record attendance
        </h1>
        <p className="ar-meta">
          {meta} · {shortDate(d.date)}
        </p>
        {bars(1)}
        <h2 className="ar-t2">How many players?</h2>
        <p className="ar-sub">
          {d.mode === 'absent' ? 'Enter the absences you know. Leave a total blank if you don’t know it.' : 'Enter the totals you know. You can add player names next.'}
        </p>
        <div className="ar-cgrp">
          <p className="ar-cap">{wide ? 'Players' : 'Combatants'}</p>
          {row('ca', 'Attended')}
          {row('cb', 'Absent')}
          {row('ce', 'Excused')}
          {total(['ca', 'cb', 'ce'], 'join', wide ? 'Total players' : 'Total combatants')}
        </div>
        {cats.includes('sa') && (
          <>
            <div className="ar-sep" />
            <div className="ar-cgrp">
              <p className="ar-cap">Substitutes</p>
              {row('sa', 'Attended')}
              {row('sn', 'Not called up')}
              {total(['sa', 'sn'], 'sub', 'Total substitutes')}
            </div>
          </>
        )}
        {warnings.length > 0 && (
          <p className="ar-warn" role="alert">
            {warnings.join(' ')}
          </p>
        )}
      </>,
      <>
        <button
          type="button"
          className="ar-btn ar-primary"
          onClick={() => {
            if (warnings.length) return setError('Correct the totals that are over the limit.');
            next();
          }}
        >
          Continue to players
        </button>
        <button
          type="button"
          className="ar-link"
          onClick={() =>
            setD((cur) => {
              const list = ['event', 'totals', ...categories(cur), 'review'];
              return { ...cur, totals: { ca: null, sa: null, cb: null, sn: null, ce: null }, calc: {}, step: list[2] };
            })
          }
        >
          I don’t know the totals
        </button>
      </>,
    ];
  }

  function entryView(k) {
    const caretLine = caret >= 0 && document.activeElement === names.current ? caret : -1;
    const a = analyse(d, k, index, roster),
      E = a.E,
      n = a.n;
    const l = lines(k);
    const tone = E == null ? 'unk' : n === E ? 'ok' : n > E ? 'over' : '';
    // Live feedback for the line being typed.
    const parsed = parseLine(caretLine >= 0 ? l[caretLine] || '' : '');
    const typedEntry = caretLine >= 0 && (parsed.text || parsed.fid) ? a.es.find((e) => e.i === caretLine) : null;
    const typing = typedEntry && typedEntry.state !== 'matched' && typedEntry.state !== 'duplicate' ? typedEntry : null;
    function pickLine(i, p, keepFocus) {
      const ls = lines(k),
        typed = parseLine(ls[i]).text;
      ls[i] = label(index, p);
      remember(typed, p, k);
      if (!keepFocus) return setText(k, ls.join('\n'));
      const atEnd = i === ls.length - 1;
      setText(k, ls.join('\n') + (atEnd ? '\n' : ''));
      pendingCaret.current = ls.slice(0, i + 1).join('\n').length + 1;
    }

    function transferAction(e) {
      return <button type="button" className="ar-mini ar-plain"
        aria-label={'Transferred out · Save ' + e.text + ' without a profile'}
        onMouseDown={ev=>ev.preventDefault()} onClick={()=>{
          const name = e.text.trim();
          const p = d.transferred?.find(x => x.name.normalize().toLowerCase() === name.normalize().toLowerCase()) || transferredRow(name);
          const next = lines(k);
          next[e.i] = transferLabel(p);
          patch({ transferred: [...(d.transferred || []).filter(x => x.id !== p.id), p], text: {...d.text,[k]:next.join('\n')} });
          setToast('Added to this event only');
        }}>Transferred out</button>;
    }
    const issues = [];
    for (const e of a.unresolved) {
      if (e.i === caretLine) continue;
      if (e.state === 'unmatched') {
        const guess = search(index, e.text, 1)[0];
        issues.push([
          e.i,
          <div className="ar-iss" style={{flexWrap:"wrap"}} key={'u' + e.i}>
            <span className="ar-st">{Icon.warn}</span>
            <span className="ar-nm">
              {e.text}
              <small className="ar-c-e">No player found{guess ? ' · ' + guess.name + '?' : ''}</small>
            </span>
            {guess && (
              <button type="button" className="ar-mini" onClick={() => pickLine(e.i, guess)}>
                Use
              </button>
            )}
            <button type="button" className="ar-mini ar-plain" onClick={() => setSheet({ type: 'search', q: e.text, line: e.i })}>
              Search
            </button>
            {transferAction(e)}
          </div>,
        ]);
      } else
        issues.push([
          e.i,
          <div className="ar-iss" style={{flexWrap:"wrap"}} key={'a' + e.i}>
            <span className="ar-st ar-amb">{Icon.unknown}</span>
            <span className="ar-nm">
              {e.text}
              <small className="ar-c-g">{e.list.length} players have this name</small>
            </span>
            <button type="button" className="ar-mini" onClick={() => setSheet({ type: 'choose', line: e.i })}>
              Choose
            </button>
            {transferAction(e)}
          </div>,
        ]);
    }
    for (const e of a.dup)
      issues.push([
        e.i,
        <div className="ar-iss" key={'d' + e.i}>
          <span className="ar-st">{Icon.warn}</span>
          <span className="ar-nm">
            {e.p.name}
            <small className="ar-c-e">Listed twice</small>
          </span>
          <button type="button" className="ar-mini" onClick={() => removeLine(k, e.i)}>
            Remove
          </button>
        </div>,
      ]);
    for (const c of a.conf) {
      const p = index.byId.get(c.id) || d.transferred?.find(x=>x.id===c.id);
      issues.push([
        1e6,
        <div className="ar-iss" key={'c' + c.id}>
          <span className="ar-st">{Icon.warn}</span>
          <span className="ar-nm">
            {p.name}
            <small className="ar-c-e">Also in {nameOf(d, c.other).toLowerCase()}</small>
          </span>
          <button type="button" className="ar-mini" onClick={() => setText(c.other, removePlayer(c.other, c.id, d.text[c.other]))}>
            Keep here
          </button>
        </div>,
      ]);
    }
    issues.sort((x, y) => y[0] - x[0]);

    // Roster suggestions: the organiser confirms each one. Substitutes are never marked as participated.
    let rosterBox = null;
    if (roster) {
      const named = classified(d, index, roster);
      const remaining = roster.players.filter((p) => roster.roles[p.id] === 'join' && !named.has(p.id));
      const absences = analyse(d, 'cb', index, roster).n + analyse(d, 'ce', index, roster).n;
      if (k === 'ca' && remaining.length && (absences || (E != null && remaining.length === E - n)))
        rosterBox = (
          <div className="ar-sug">
            <p>
              {remaining.length} registered combatant{remaining.length > 1 ? 's aren’t' : ' isn’t'} recorded yet.
            </p>
            <button type="button" className="ar-mini" onClick={() => addNames(k, remaining.map((p) => label(index, p)))}>
              Mark remaining combatants as attended ({remaining.length})
            </button>
          </div>
        );
      if ((k === 'cb' || k === 'ce') && remaining.length > 1)
        rosterBox = (
          <div className="ar-sug">
            <p>{remaining.length} registered combatants aren’t recorded as attended.</p>
            <button type="button" className="ar-mini" onClick={() => addNames(k, remaining.map((p) => label(index, p)))}>
              Add all {remaining.length} as {k === 'cb' ? 'absent' : 'excused'}
            </button>
          </div>
        );
      if (k === 'sn') {
        const subs = roster.players.filter((p) => roster.roles[p.id] === 'sub' && !named.has(p.id));
        if (subs.length)
          rosterBox = (
            <div className="ar-sug">
              <p>
                {subs.length} registered substitute{subs.length > 1 ? 's aren’t' : ' isn’t'} recorded as attended.
              </p>
              <button type="button" className="ar-mini" onClick={() => addNames(k, subs.map((p) => label(index, p)))}>
                Add all {subs.length} as not called up
              </button>
            </div>
          );
      }
    }

    const recent = a.ok.slice().sort((x, y) => y.i - x.i),
      shown = showAll ? recent : recent.slice(0, 4);
    let foot;
    if (E == null && !n && !a.es.length)
      foot = (
        <>
          <button
            type="button"
            className="ar-btn ar-primary"
            onClick={() =>
              setD((cur) => {
                const partial = { ...cur.partial };
                delete partial[k];
                const nextCur = { ...cur, totals: { ...cur.totals, [k]: 0 }, text: { ...cur.text, [k]: '' }, partial };
                const order = categories(cur),
                  after = order.slice(order.indexOf(k) + 1).find((x) => entryCategories(nextCur).includes(x));
                return { ...nextCur, step: after || 'review' };
              })
            }
          >
            None
          </button>
          <button
            type="button"
            className="ar-link"
            onClick={() => {
              patch((cur) => ({ partial: { ...cur.partial, [k]: true } }));
              next();
            }}
          >
            I don’t know who
          </button>
        </>
      );
    else if (E != null && n < E && !issues.length)
      foot = (
        <button
          type="button"
          className="ar-btn ar-primary"
          onClick={() => {
            patch((cur) => ({ partial: { ...cur.partial, [k]: true } }));
            next();
          }}
        >
          Continue with {n} of {E}
        </button>
      );
    else if (E != null && n > E)
      foot = (
        <button type="button" className="ar-btn ar-primary" onClick={next}>
          Continue with {n - E} extra
        </button>
      );
    else
      foot = (
        <button type="button" className="ar-btn ar-primary" onClick={next}>
          Continue
        </button>
      );

    const updateCaret = (e) => setCaret(e.target.value.slice(0, e.target.selectionStart).split('\n').length - 1);
    return [
      <>
        <div className="ar-ehead">
          <h1 tabIndex={-1} ref={heading}>
            {question(d, k)}
          </h1>
          <button
            type="button"
            className={'ar-ecount ' + tone}
            aria-label={E == null ? `${n} matched, expected total unknown. Set expected total` : `${n} of ${E} matched. Adjust expected total`}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setSheet({ type: 'adjust', value: E ?? '' })}
          >
            {E == null ? (n ? n + ' of ?' : 'Set total') : n + ' of ' + E}
          </button>
        </div>
        <div className={'ar-ebar ' + tone} aria-hidden="true">
          <i style={{ width: (E ? Math.min(100, (100 * n) / E) : n ? 100 : 0) + '%' }} />
        </div>
        {k === 'sn' && !kb && <p className="ar-sub ar-hint">Substitutes who weren’t needed. This doesn’t affect their reliability.</p>}
        <textarea
          ref={names}
          className="ar-names"
          rows={4}
          aria-label={question(d, k) + ' One name per line.'}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="words"
          spellCheck={false}
          enterKeyHint="enter"
          placeholder="Type or paste names, one per line"
          value={d.text[k] || ''}
          onChange={(e) => {
            setText(k, e.target.value);
            updateCaret(e);
          }}
          onSelect={updateCaret}
          onFocus={updateCaret}
          onBlur={() => setTimeout(() => setCaret(-1), 150)}
        />
        <div className="ar-erow">
          <button type="button" className="ar-srch" onClick={() => setSheet({ type: 'search' })}>
            {Icon.search} Search players
          </button>
          <span className="ar-mcount" aria-live="polite">
            {n} matched
          </span>
        </div>
        {typing && (
          <div className="ar-sec">
            <p className="ar-matching">
              <span className="ar-dot" />
              Matching “{typing.text}”
            </p>
            {transferAction(typing)}
            {(typing.list.length > 1 ? typing.list : search(index, typing.text, 3)).map((p) => (
              <button type="button" className="ar-prow" key={p.id} onMouseDown={(e) => e.preventDefault()} onClick={() => pickLine(typing.i, p, true)}>
                <Avatar p={p} />
                <span className="ar-nm">
                  {p.name}
                  {sameName(index, p) && <small>{[p.allianceTag, 'ID ' + (p.fid ?? p.id)].filter(Boolean).join(' · ')}</small>}
                </span>
                <span className="ar-tag">{typing.list.length > 1 ? 'Choose' : 'Use'}</span>
              </button>
            ))}
          </div>
        )}
        {issues.length > 0 && (
          <div className="ar-sec ar-issues">
            <p className="ar-cap">Needs attention</p>
            {issues.map(([, el], j) => (j === 0 ? <div className="ar-first" key="first">{el}</div> : el))}
            {issues.length > 1 && (
              <button
                type="button"
                className="ar-kbsum"
                onClick={() => {
                  names.current?.blur();
                  setTimeout(() => body.current?.querySelector('.ar-issues .ar-iss')?.scrollIntoView({ block: 'center' }), 120);
                }}
              >
                <span>
                  {issues.length - 1} more need{issues.length === 2 ? 's' : ''} attention
                </span>
                {Icon.chev}
              </button>
            )}
          </div>
        )}
        {recent.length > 0 && (
          <div className="ar-sec ar-recent">
            <p className="ar-cap">
              <span>{showAll ? 'All matches' : 'Recent matches · Newest first'}</span>
              {recent.length > 4 && (
                <button type="button" onClick={() => setShowAll(!showAll)}>
                  {showAll ? 'Show recent' : 'Show all ' + recent.length}
                </button>
              )}
            </p>
            {shown.map((e) => (
              <button type="button" className="ar-prow" key={e.p.id} onClick={() => setSheet({ type: 'player', id: e.p.id, note: d.notes[e.p.id] || '' })}>
                <Avatar p={e.p} />
                <span className="ar-nm">
                  {e.p.name}{e.p.transferredOut && <small>Transferred out</small>}
                  {(e.how === 'alias' || e.how === 'loose' || sameName(index, e.p) || d.notes[e.p.id]) && (
                    <small>
                      {[
                        e.how === 'alias' ? `Remembered match for “${e.text}”` : e.how === 'loose' ? `Matched from “${e.text}”` : '',
                        !e.p.transferredOut && sameName(index, e.p) && 'ID ' + (e.p.fid ?? e.p.id),
                        d.notes[e.p.id],
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </small>
                  )}
                </span>
                <span className="ar-okicon" aria-label="Matched">
                  {Icon.ok}
                </span>
              </button>
            ))}
          </div>
        )}
        {!recent.length && !typing && !issues.length && <p className="ar-sub ar-gap">Type a name, then Return for the next one. You can paste a whole list.</p>}
        {rosterBox}
      </>,
      foot,
    ];
  }

  function reviewView() {
    const s = summary(d, index, roster);
    const order = { err: 0, miss: 1, extra: 1, unk: 2, ok: 3 };
    const rows = s.rows.slice().sort((x, y) => order[x.state] - order[y.state]);
    const partialMarked = categories(d).some((k) => d.partial?.[k]);
    const status = s.errors ? ['err', 'Needs attention'] : !s.complete || partialMarked ? ['part', 'Incomplete record'] : ['ok', 'Ready to save'];
    const icon = (r) =>
      r.state === 'ok' ? (
        <span className="ar-c-m">{Icon.ok}</span>
      ) : r.state === 'unk' ? (
        <span className="ar-c-q">{Icon.unknown}</span>
      ) : (
        <span className={r.state === 'miss' ? 'ar-c-g' : 'ar-c-e'}>{Icon.warn}</span>
      );
    const goCat = (k) => go(entryCategories(d).includes(k) ? k : 'totals');
    const cards = [];
    for (const r of rows) {
      const name = nameOf(d, r.k).toLowerCase();
      if (r.errors)
        cards.push(
          <button type="button" key={r.k} className="ar-card" onClick={() => goCat(r.k)}>
            <span className="ar-c-e">{Icon.warn}</span>
            <span>
              <b className="ar-c-e">
                {r.errors} to resolve in {name}
              </b>
              <small>
                {[r.a.unresolved.length && r.a.unresolved.length + ' not matched', r.a.dup.length && r.a.dup.length + ' listed twice', r.a.conf.length && r.a.conf.length + ' in two groups']
                  .filter(Boolean)
                  .join(' · ')}
              </small>
            </span>
            <span className="ar-chev">{Icon.chev}</span>
          </button>,
        );
      else if (r.state === 'miss') {
        const m = r.a.E - r.a.n;
        cards.push(
          <button type="button" key={r.k} className="ar-card" onClick={() => goCat(r.k)}>
            <span className="ar-c-g">{Icon.warn}</span>
            <span>
              <b className="ar-c-g">
                {m === 1 ? 'One player is' : m + ' players are'} missing from {name}
              </b>
              <small>
                {r.a.n} of {r.a.E} recorded
              </small>
            </span>
            <span className="ar-chev">{Icon.chev}</span>
          </button>,
        );
      } else if (r.state === 'extra')
        cards.push(
          <button type="button" key={r.k} className="ar-card" onClick={() => goCat(r.k)}>
            <span className="ar-c-e">{Icon.warn}</span>
            <span>
              <b className="ar-c-e">
                {r.a.n - r.a.E} more than expected in {name}
              </b>
              <small>Check the names or correct the total.</small>
            </span>
            <span className="ar-chev">{Icon.chev}</span>
          </button>,
        );
    }
    let primary;
    if (s.errors) {
      const first = rows.find((r) => r.errors);
      primary = (
        <>
          <button type="button" className="ar-btn ar-primary" onClick={() => goCat(first.k)}>
            Resolve {s.errors === 1 ? 'issue' : s.errors + ' issues'}
          </button>
          <p className="ar-sub ar-center">Resolve these before saving.</p>
        </>
      );
    } else if (s.missing || s.extra) {
      const first = rows.find((r) => r.state === 'miss' || r.state === 'extra');
      primary = (
        <>
          <button type="button" className="ar-btn ar-primary" onClick={() => goCat(first.k)}>
            {s.missing === 1 && !s.extra ? 'Find missing player' : s.missing && !s.extra ? 'Find ' + s.missing + ' missing players' : 'Check differences'}
          </button>
          <button type="button" className="ar-link ar-gold" onClick={save} disabled={busy}>
            {busy ? 'Saving attendance…' : 'Save as incomplete record'}
          </button>
        </>
      );
    } else if (s.unknown || partialMarked)
      primary = (
        <button type="button" className="ar-btn ar-primary" onClick={save} disabled={busy}>
          {busy ? 'Saving attendance…' : 'Save as incomplete record'}
        </button>
      );
    else
      primary = (
        <button type="button" className="ar-btn ar-primary" onClick={save} disabled={busy}>
          {busy ? 'Saving attendance…' : error.startsWith('Couldn’t save attendance') ? 'Try again' : 'Save attendance'}
        </button>
      );
    return [
      <>
        <h1 className="ar-t1" tabIndex={-1} ref={heading}>
          Review attendance
        </h1>
        <p className="ar-meta">
          {meta} · {shortDate(d.date)}
          {d.time ? ' · ' + d.time + ' UTC' : ''}
        </p>
        {bars(3)}
        <span style={{visibility:busy?'hidden':undefined}} className={'ar-hl ar-hl-' + status[0]}>{status[1]}</span>
        <table className="ar-rv">
          <thead>
            <tr>
              <th scope="col">Group</th>
              <th scope="col">Recorded</th>
              <th scope="col">Expected</th>
              <th aria-hidden="true" />
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.k}>
                <td colSpan={4}>
                  <button type="button" onClick={() => goCat(r.k)} aria-label={`${nameOf(d, r.k)}: ${r.a.n} recorded, ${r.a.E ?? 'unknown'} expected`}>
                    <span>{nameOf(d, r.k)}</span>
                    <span className={r.state === 'miss' ? 'ar-c-g' : r.state === 'err' || r.state === 'extra' ? 'ar-c-e' : ''}>{r.a.n}</span>
                    <span className="ar-c-q">{r.a.E ?? '—'}</span>
                    {icon(r)}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="ar-big">
          <div>
            <span>Records completed</span>
            <b>
              {s.recorded}
              {s.expected != null ? ' / ' + s.expected : ''}
            </b>
          </div>
          <div>
            <span>{s.extra && !s.missing ? 'Extra players' : 'Missing players'}</span>
            <b className={s.missing || s.extra ? 'ar-c-g' : ''}>{s.expected == null && !s.missing && !s.extra ? '—' : s.extra && !s.missing ? s.extra : s.missing}</b>
          </div>
        </div>
        {cards}
        {!s.errors && (!s.complete || partialMarked) && (
          <p className="ar-sub ar-gap">An incomplete record keeps what you know. Attendance isn’t calculated, and players who aren’t listed aren’t marked absent.</p>
        )}
      </>,
      primary,
    ];
  }

  // ---------- sheets ----------
  function sheetView() {
    if (!sheet) return null;
    const k = key;
    if (sheet.type === 'search') {
      const recorded = new Set(categories(d).flatMap((c) => analyse(d, c, index, roster).ok.map((e) => e.p.id)));
      const role = CATEGORY[k].group;
      const suggestions = (roster ? roster.players.filter((p) => roster.roles[p.id] === role) : [...index.byId.values()].filter((p) => p.allianceTag === d.alliance))
        .filter((p) => !recorded.has(p.id))
        .sort((x, y) => x.name.localeCompare(y.name));
      return (
        <PlayerSearchSheet
          index={index}
          alliance={d.alliance}
          suggestions={suggestions}
          recorded={recorded}
          initialQuery={sheet.q || ''}
          onClose={() => setSheet(null)}
          onPick={(p) => {
            setSheet(null);
            if (sheet.line != null) {
              const ls = lines(k),
                typed = parseLine(ls[sheet.line]).text;
              ls[sheet.line] = label(index, p);
              setText(k, ls.join('\n'));
              remember(typed, p, k);
              return;
            }
            // A chosen player goes on a new line, ready for the next name.
            const cur = (d.text[k] || '').replace(/\s+$/, ''),
              value = (cur ? cur + '\n' : '') + label(index, p) + '\n';
            setText(k, value);
            pendingCaret.current = value.length;
          }}
        />
      );
    }
    if (sheet.type === 'choose') {
      const e = analyse(d, k, index, roster).es.find((x) => x.i === sheet.line);
      if (!e) return null;
      return (
        <div className="ar-scrim" onClick={(ev) => ev.target === ev.currentTarget && setSheet(null)}>
          <div className="ar-sheet" role="dialog" aria-modal="true" aria-label={'Which ' + e.text + '?'}>
            <div className="ar-sh">
              <b>Which {e.text}?</b>
              <button type="button" className="ar-txt" onClick={() => setSheet(null)}>
                Cancel
              </button>
            </div>
            {e.list.map((p) => (
              <button
                type="button"
                className="ar-prow"
                key={p.id}
                onClick={() => {
                  const ls = lines(k);
                  ls[sheet.line] = label(index, p);
                  setText(k, ls.join('\n'));
                  remember(e.text, p, k);
                  setSheet(null);
                }}
              >
                <Avatar p={p} />
                <span className="ar-nm">
                  {p.name}
                  <small>{[p.allianceTag, roster?.roles[p.id] === 'sub' ? 'Substitute' : roster?.roles[p.id] === 'join' ? 'Combatant' : '', 'ID ' + (p.fid ?? p.id)].filter(Boolean).join(' · ')}</small>
                </span>
                <span className="ar-tag">Choose</span>
              </button>
            ))}
          </div>
        </div>
      );
    }
    if (sheet.type === 'player') {
      const p = index.byId.get(sheet.id) || d.transferred?.find(x=>x.id===sheet.id);
      if (!p) return null;
      const saveNote = () =>
        patch((cur) => {
          const notes = { ...cur.notes };
          if (sheet.note.trim()) notes[p.id] = sheet.note.trim().slice(0, 160);
          else delete notes[p.id];
          return { notes };
        });
      const done = () => {
        saveNote();
        setSheet(null);
      };
      return (
        <div className="ar-scrim" onClick={(ev) => ev.target === ev.currentTarget && done()}>
          <div className="ar-sheet" role="dialog" aria-modal="true" aria-label={p.name}>
            <div className="ar-sh">
              <Avatar p={p} />
              <b>{p.name}</b>
              <button type="button" className="ar-txt" onClick={done}>
                Done
              </button>
            </div>
            <label className="ar-field">
              <span>Note (optional)</span>
              <input className="ar-inp" maxLength={160} value={sheet.note} placeholder="Late, left early…" onChange={(e) => setSheet({ ...sheet, note: e.target.value })} />
            </label>
            <div className="ar-field">
              <span>Move to</span>
              <div className="ar-acts">
                {categories(d)
                  .filter((c) => c !== k)
                  .map((c) => (
                    <button
                      type="button"
                      key={c}
                      className="ar-mini ar-plain"
                      onClick={() => {
                        saveNote();
                        setD((cur) => {
                          const from = removePlayer(k, p.id, cur.text[k]);
                          const to = (cur.text[c] || '').replace(/\s+$/, '');
                          const totals = cur.totals[c] === 0 ? { ...cur.totals, [c]: null } : cur.totals;
                          return { ...cur, totals, text: { ...cur.text, [k]: from, [c]: (to ? to + '\n' : '') + (p.transferredOut ? transferLabel(p) : label(index, p)) } };
                        });
                        setSheet(null);
                      }}
                    >
                      {nameOf(d, c)}
                    </button>
                  ))}
              </div>
            </div>
            <button
              type="button"
              className="ar-link ar-red"
              onClick={() => {
                setText(k, removePlayer(k, p.id));
                setSheet(null);
              }}
            >
              Remove from this list
            </button>
          </div>
        </div>
      );
    }
    if (sheet.type === 'adjust') {
      const apply = () => {
        const v = String(sheet.value).trim();
        setD((cur) => {
          const calc = { ...cur.calc };
          delete calc[k];
          return { ...cur, calc, totals: { ...cur.totals, [k]: v === '' ? null : Math.max(0, parseInt(v, 10) || 0) } };
        });
        setSheet(null);
      };
      return (
        <div className="ar-scrim" onClick={(ev) => ev.target === ev.currentTarget && apply()}>
          <div className="ar-sheet" role="dialog" aria-modal="true" aria-label="Expected total">
            <div className="ar-sh">
              <b>Expected {nameOf(d, k).toLowerCase()}</b>
              <button type="button" className="ar-txt" onClick={apply}>
                Done
              </button>
            </div>
            <p className="ar-sub">Names you’ve entered are kept. Leave blank if you don’t know.</p>
            <input
              className="ar-inp"
              autoFocus
              inputMode="numeric"
              pattern="[0-9]*"
              aria-label="Expected total"
              placeholder="Unknown"
              value={sheet.value}
              onChange={(e) => setSheet({ ...sheet, value: e.target.value.replace(/\D/g, '').slice(0, 3) })}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  apply();
                }
              }}
            />
          </div>
        </div>
      );
    }
    return null;
  }

  return createPortal(
    <dialog
      ref={page}
      className={'ar' + (kb ? ' ar-kb' : '')}
      aria-label="Record attendance"
      onCancel={(e) => {
        e.preventDefault();
        if (busy) return;
        if (dialog) setDialog(null);
        else if (sheet) setSheet(null);
        else cancel();
      }}
    >
      <div className="ar-hd" inert={busy?'':undefined}>
        <button type="button" className="ar-icon" disabled={busy} aria-label={key === 'event' ? 'Close' : 'Back'} onClick={back}>
          {Icon.back}
        </button>
        <span className="ar-hd-r">
          {stepNo > 0 && <span className="ar-step">Step {stepNo} of 3</span>}
          {(key === 'event' || key === 'totals') && (
            <button type="button" className="ar-txt" onClick={cancel}>
              Cancel
            </button>
          )}
        </span>
      </div>
      <div className={'ar-bd' + (CATEGORY[key] ? ' ar-entry' : '')} ref={body} inert={busy?'':undefined}>
        {storageError && (
          <p className="ar-warn" role="alert">
            Draft unavailable on this device. Keep this page open.
          </p>
        )}
        {content}
        {error && !(key==='review') && (
          <p className="ar-warn" role="alert" style={{whiteSpace:'pre-line'}}>
            {error}
          </p>
        )}
      </div>
      <div className="ar-ft">{key==='review' && error && <p role="alert" className="sf-error" style={{whiteSpace:'pre-line'}}>{error}</p>}{key==='review'&&<div data-save-slot=""/>}{footer}</div>
      {toast && (
        <div className="ar-toast" role="status">
          {toast}
        </div>
      )}
      {sheetView()}
      <ConfirmDialog dialog={dialog} onClose={() => setDialog(null)} />
    </dialog>,
    document.body,
  );
}
