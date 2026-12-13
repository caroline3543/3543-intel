import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { PlayerAvatar } from '../../../src/components/players/PlayerAvatar.jsx';
import { plannerSlot } from '../../../src/services/eventPlanner.js';
import { kinds, stateWide, legionKind, title, day, duplicate, ledgerAttendance, validate } from './history.js';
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
  blankDraft,
  eventError,
} from './recorder.js';
import './recorder.css';

const uid = () => crypto.randomUUID();
const Icon = {
  ok: (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="m8 12 3 3 5-6" />
    </svg>
  ),
  warn: (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v6M12 16.5v.5" />
    </svg>
  ),
  unknown: (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14M12 17v.5" />
    </svg>
  ),
  search: (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  ),
};
const Avatar = ({ p, size = 34 }) => (
  <span className="ar-av" aria-hidden="true">
    <PlayerAvatar player={{ ...p, username: p.username || p.name }} size={size} />
  </span>
);
const shortDate = (date) =>
  date ? new Date(date + 'T00:00:00Z').toLocaleDateString('en-NZ', { day: 'numeric', month: 'short', timeZone: 'UTC' }) : '';

export function AttendanceRecorder({ initial, store, index, all, now, tags, actor, onSave, close, notice, workspace, openExisting }) {
  const [d, setD] = useState(initial);
  const [sheet, setSheet] = useState(null);
  const [showAll, setShowAll] = useState(false);
  const [caret, setCaret] = useState(-1);
  const [kb, setKb] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(null);
  const [storageError, setStorageError] = useState(false);
  const dialog = useRef(),
    names = useRef(),
    pendingCaret = useRef(null),
    heading = useRef();
  const original = all.find((e) => e.id === d.id && !e.planner);

  // ---------- roster sources: the slot's registration and earlier rosters for the same event ----------
  const sources = useMemo(() => {
    const out = [];
    if (legionKind(d.kind) && d.alliance && d.legion) {
      const slot = plannerSlot(workspace?.foundry, d.kind, d.alliance, d.legion);
      if (Object.values(slot.registrations || {}).some((r) => r === 'join' || r === 'sub'))
        out.push({ key: 'current', name: 'Current registration', roles: slot.registrations });
    }
    for (const e of all) {
      if (out.length >= 3) break;
      if (e.id === d.id || e.kind !== d.kind || e.alliance !== (stateWide(d.kind) ? '' : d.alliance) || e.legion !== d.legion) continue;
      if (e.method !== 'full' || !e.rows.length) continue;
      if (out.filter((s) => s.key !== 'current').length >= 2) break;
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
  const key = d.step === 'review' || st.includes(d.step) ? d.step : 'totals';
  const similar = all.filter((e) => duplicate(e, d) && !d.separate?.includes(e.id) && !e.separate?.includes(d.id));

  // ---------- persistence ----------
  useEffect(() => {
    if (done) return;
    try {
      localStorage.setItem(store, JSON.stringify(d));
      setStorageError(false);
    } catch {
      setStorageError(true);
    }
  }, [d, store, done]);
  useEffect(() => {
    dialog.current.showModal();
  }, []);
  useEffect(() => {
    setError('');
    setShowAll(false);
    const body = dialog.current.querySelector('.ar-bd');
    if (body) body.scrollTop = 0;
    heading.current?.focus({ preventScroll: true });
  }, [key, done]);

  // ---------- keyboard awareness (iOS shrinks the visual viewport, not the layout viewport) ----------
  useEffect(() => {
    const vv = window.visualViewport,
      el = dialog.current;
    let frame;
    function fit() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (vv) {
          el.style.setProperty('--ar-h', vv.height + 'px');
          el.style.setProperty('--ar-top', vv.offsetTop + 'px');
        }
        const typing = document.activeElement === names.current;
        const shrunk = vv ? window.innerHeight - vv.height > 120 : false;
        setKb(typing && shrunk);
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
  }, []);
  useLayoutEffect(() => {
    if (pendingCaret.current == null || !names.current) return;
    const pos = Math.min(pendingCaret.current, names.current.value.length);
    pendingCaret.current = null;
    names.current.focus();
    names.current.setSelectionRange(pos, pos);
    setCaret(names.current.value.slice(0, pos).split('\n').length - 1);
  });

  // ---------- state helpers ----------
  const patch = (next) => setD((cur) => ({ ...cur, ...(typeof next === 'function' ? next(cur) : next) }));
  const go = (step) => {
    setSheet(null);
    patch({ step });
  };
  function next() {
    const k = key;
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
    const list = steps(d),
      i = key === 'review' ? list.length - 1 : list.indexOf(key);
    if (i > 0) go(list[i - 1]);
  }
  const setText = (k, value) => patch((cur) => ({ text: { ...cur.text, [k]: value } }));
  const lines = (k) => (d.text[k] || '').split('\n');
  function addNames(k, list) {
    const cur = (d.text[k] || '').replace(/\s+$/, '');
    setText(k, (cur ? cur + '\n' : '') + list.join('\n') + '\n');
  }
  function replaceLine(k, i, value) {
    const l = lines(k);
    l[i] = value;
    setText(k, l.join('\n'));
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
        const { text: t, fid } = parseLine(raw);
        const list = prefer(candidates(index, t, fid), d, k, roster);
        return !(list.length === 1 && list[0].id === id);
      })
      .join('\n');
  }

  // ---------- save ----------
  async function save() {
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
      const message = await onSave(full);
      try {
        if (JSON.parse(localStorage.getItem(store))?.id === d.id) localStorage.removeItem(store);
      } catch {}
      setDone({ record: full, message });
    } catch (e) {
      setError(e.message || 'Unable to save. Try again.');
    } finally {
      setBusy(false);
    }
  }

  function finish() {
    if (done?.message) notice(done.message);
    close();
  }

  // ---------- views ----------
  const meta = [kinds[d.kind], d.alliance || (stateWide(d.kind) ? 'State-wide' : ''), d.legion && 'Legion ' + d.legion]
    .filter(Boolean)
    .join(' · ');
  const ec = entryCategories(d);
  const where = done
    ? 'Attendance saved'
    : key === 'event'
      ? 'Event details'
      : key === 'totals'
        ? 'Attendance totals'
        : key === 'review'
          ? 'Review attendance'
          : 'Player entry · ' + (ec.indexOf(key) + 1) + ' of ' + ec.length;

  let body, footer;
  if (done) [body, footer] = savedView();
  else if (key === 'event') [body, footer] = eventView();
  else if (key === 'totals') [body, footer] = totalsView();
  else if (key === 'review') [body, footer] = reviewView();
  else [body, footer] = entryView(key);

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
        <h2 className="ar-t" tabIndex={-1} ref={heading}>
          {d.baseVersion ? 'Edit attendance' : 'Record attendance'}
        </h2>
        <p className="ar-sub">Which event are you recording?</p>
        <label className="ar-field">
          <span>Event</span>
          <select
            className="ar-inp"
            value={d.kind}
            onChange={(e) => {
              const kind = e.target.value;
              change({
                kind,
                legion: legionKind(kind) ? d.legion || 1 : null,
                alliance: stateWide(kind) ? '' : d.alliance || tags[0] || '',
                mode: d.mode,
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
        <div className="ar-two">
          <label className="ar-field">
            <span>Date</span>
            <input className="ar-inp" type="date" max={day(now)} value={d.date} onChange={(e) => change({ date: e.target.value })} />
          </label>
          <label className="ar-field">
            <span>Battle time · UTC (optional)</span>
            <input className="ar-inp" type="time" value={d.time} onChange={(e) => change({ time: e.target.value })} />
          </label>
        </div>
        {!wide && (
          <div className="ar-two">
            <label className="ar-field">
              <span>Alliance</span>
              <input
                className="ar-inp"
                list="ar-tags"
                maxLength={16}
                value={d.alliance}
                onChange={(e) => change({ alliance: e.target.value.toUpperCase() })}
              />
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
        {sources.length > 0 ? (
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
        ) : (
          <p className="ar-sub ar-small">No registration roster for this event. You don’t need one to record attendance.</p>
        )}
        <details className="ar-details">
          <summary>{d.note ? 'Edit event notes' : 'Add event notes'}</summary>
          <textarea className="ar-inp ar-notes" maxLength={500} value={d.note || ''} aria-label="Event notes" onChange={(e) => patch({ note: e.target.value })} />
        </details>
        {similar.length > 0 && (
          <div className="ar-card ar-w" role="group" aria-label="Possible duplicate">
            <span className="ar-tone-w">{Icon.warn}</span>
            <span>
              <b>This event may already be recorded</b>
              <span className="ar-acts">
                {similar.map((e) => (
                  <button key={e.id} type="button" className="ar-chip ar-gold" onClick={() => openExisting(e)}>
                    Open {title(e)}
                  </button>
                ))}
                <button type="button" className="ar-chip" onClick={() => patch({ separate: similar.map((e) => e.id) })}>
                  This is a separate event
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
          next();
        }}
      >
        Continue
      </button>,
    ];
  }

  function totalsView() {
    const t = d.totals,
      cats = categories(d),
      lim = limits(d);
    const cap = (g) => (roster ? roster.count[g] : lim?.[g]);
    const row = (k, text, tone) =>
      cats.includes(k) && (
        <div className="ar-trow" key={k}>
          <label htmlFor={'ar-t-' + k} className={'ar-c-' + tone}>
            {text}
          </label>
          <span>
            <input
              id={'ar-t-' + k}
              className={'ar-num' + (d.calc[k] ? ' ar-calc' : '')}
              inputMode="numeric"
              pattern="[0-9]*"
              placeholder="—"
              aria-describedby={'ar-tc-' + k}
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
            <small id={'ar-tc-' + k}>{d.calc[k] ? 'Calculated' : ''}</small>
          </span>
        </div>
      );
    const known = (ks) => ks.filter((k) => cats.includes(k) && t[k] != null).reduce((a, k) => a + t[k], 0);
    const allKnown = (ks) => ks.filter((k) => cats.includes(k)).every((k) => t[k] != null);
    const fmt = (ks, g) => {
      const c = cap(g),
        v = known(ks),
        whole = allKnown(ks);
      const shown = whole ? String(v) : v ? v + '+' : '—';
      return c != null ? shown + ' / ' + c : shown;
    };
    const join = ['ca', 'cb', 'ce'],
      sub = ['sa', 'sn'];
    const recs = cats.map((k) => t[k]);
    const records = recs.every((v) => v != null) ? recs.reduce((a, b) => a + b, 0) : recs.some((v) => v != null) ? recs.reduce((a, b) => a + (b || 0), 0) + '+' : '—';
    const warnings = totalsWarnings(d, roster);
    const wide = stateWide(d.kind);
    return [
      <>
        <div className="ar-meta">{meta}</div>
        <h2 className="ar-t" tabIndex={-1} ref={heading}>
          Attendance totals
        </h2>
        <p className="ar-sub">How many players were in each category? Leave a total blank if you don’t know it. Enter 0 if there were none.</p>
        <div className="ar-grp">{wide ? 'Players' : 'Combatants'}</div>
        {row('ca', 'Attended', 'att')}
        {row('cb', 'Absent', 'abs')}
        {row('ce', 'Excused', 'exc')}
        <div className="ar-tsum">
          <span>Total {wide ? 'players' : 'combatants'}</span>
          <b>{fmt(join, 'join')}</b>
        </div>
        {cats.includes('sa') && (
          <>
            <div className="ar-grp">Substitutes</div>
            {row('sa', 'Attended', 'att')}
            {row('sn', 'Not called up', 'not')}
            <div className="ar-tsum">
              <span>Total substitutes</span>
              <b>{fmt(sub, 'sub')}</b>
            </div>
          </>
        )}
        {warnings.length > 0 && (
          <p className="ar-warn" role="alert">
            {warnings.join(' ')}
          </p>
        )}
        <div className="ar-big">
          {cats.includes('sa') && (
            <div>
              <span>Total participants</span>
              <b>{t.ca != null && t.sa != null ? t.ca + t.sa : '—'}</b>
            </div>
          )}
          <div>
            <span>Expected player records</span>
            <b>{records}</b>
          </div>
        </div>
      </>,
      <>
        <button type="button" className="ar-btn ar-primary" onClick={next}>
          Continue to player entry
        </button>
        <button
          type="button"
          className="ar-link ar-muted"
          onClick={() => {
            setD((cur) => {
              const list = ['event', 'totals', ...categories(cur), 'review'];
              return { ...cur, totals: { ca: null, sa: null, cb: null, sn: null, ce: null }, calc: {}, step: list[2] };
            });
          }}
        >
          I don’t know the totals
        </button>
      </>,
    ];
  }

  function entryView(k) {
    const a = analyse(d, k, index, roster),
      E = a.E,
      n = a.n;
    const l = lines(k);
    let status, tone;
    if (E == null) [status, tone] = [n ? n + ' recorded · Total unknown' : 'Total unknown', 'unk'];
    else if (n < E) [status, tone] = [E - n + ' remaining', 'rem'];
    else if (n === E) [status, tone] = ['Complete', 'ok'];
    else [status, tone] = [n - E + ' extra player' + (n - E > 1 ? 's' : ''), 'ext'];

    // Live feedback for the line being typed.
    const current = caret >= 0 ? l[caret] || '' : '',
      parsed = parseLine(current),
      typing = caret >= 0 && (parsed.text || parsed.fid);
    let feedback = (
      <span className={n ? 'ar-m' : 'ar-q'}>
        {n ? (
          <>
            {Icon.ok} {n} matched
          </>
        ) : (
          'No players yet'
        )}
      </span>
    );
    let suggestions = [];
    if (typing) {
      const list = prefer(candidates(index, parsed.text, parsed.fid), d, k, roster);
      if (list.length === 1)
        feedback = (
          <span className="ar-m">
            {Icon.ok} {list[0].name}
          </span>
        );
      else if (list.length > 1) {
        feedback = <span className="ar-q">{list.length} players named {parsed.text} · choose one</span>;
        suggestions = list.map((p) => ({ p, verb: 'Choose', id: true }));
      } else {
        const found = search(index, parsed.text || parsed.fid, 3);
        feedback = <span className="ar-q">{found.length ? 'Keep typing or choose' : 'No player found'}</span>;
        suggestions = found.map((p) => ({ p, verb: 'Use', id: sameName(index, p) }));
      }
    }
    function pickLine(i, p, fromIssue) {
      const ls = lines(k);
      ls[i] = label(index, p);
      if (fromIssue) return setText(k, ls.join('\n'));
      const atEnd = i === ls.length - 1;
      setText(k, ls.join('\n') + (atEnd ? '\n' : ''));
      pendingCaret.current = ls.slice(0, i + 1).join('\n').length + 1;
    }

    const issues = [];
    for (const e of a.unresolved) {
      if (e.i === caret && document.activeElement === names.current) continue;
      if (e.state === 'unmatched')
        issues.push(
          <div className="ar-iss" key={'u' + e.i}>
            <p>
              <b>“{e.text}”</b> · No player found
            </p>
            <div className="ar-acts">
              <button type="button" className="ar-chip ar-gold" onClick={() => setSheet({ type: 'search', q: e.text, line: e.i })}>
                Search
              </button>
              <button type="button" className="ar-chip" onClick={() => removeLine(k, e.i)}>
                Remove
              </button>
            </div>
          </div>,
        );
      else
        issues.push(
          <div className="ar-iss" key={'a' + e.i}>
            <p>
              <b>“{e.text}”</b> · {e.list.length} players have this name
            </p>
            <div className="ar-acts">
              {e.list.map((p) => (
                <button type="button" key={p.id} className="ar-chip ar-gold" onClick={() => pickLine(e.i, p, true)}>
                  {[p.allianceTag, 'ID ' + (p.fid ?? p.id)].filter(Boolean).join(' · ')}
                </button>
              ))}
            </div>
          </div>,
        );
    }
    for (const e of a.dup)
      issues.push(
        <div className="ar-iss" key={'d' + e.i}>
          <p>
            <b>{e.p.name}</b> is listed twice
          </p>
          <div className="ar-acts">
            <button type="button" className="ar-chip ar-gold" onClick={() => removeLine(k, e.i)}>
              Remove duplicate
            </button>
          </div>
        </div>,
      );
    for (const c of a.conf) {
      const p = index.byId.get(c.id);
      const there = nameOf(d, c.other).toLowerCase();
      issues.push(
        <div className="ar-iss" key={'c' + c.id}>
          <p>
            <b>{p.name}</b> is also in {there}
          </p>
          <div className="ar-acts">
            <button type="button" className="ar-chip ar-gold" onClick={() => setText(c.other, removePlayer(c.other, c.id, d.text[c.other]))}>
              Keep here
            </button>
            <button type="button" className="ar-chip" onClick={() => setText(k, removePlayer(k, c.id))}>
              Keep in {there}
            </button>
          </div>
        </div>,
      );
    }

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
            <button type="button" className="ar-chip ar-gold" onClick={() => addNames(k, remaining.map((p) => label(index, p)))}>
              Mark remaining combatants as attended ({remaining.length})
            </button>
          </div>
        );
      if ((k === 'cb' || k === 'ce') && remaining.length)
        rosterBox = (
          <div className="ar-sug">
            <p>
              Suggested from the roster · {remaining.length} registered combatant{remaining.length > 1 ? 's' : ''} not recorded as attended
            </p>
            {remaining.slice(0, 12).map((p) => (
              <div className="ar-prow" key={p.id}>
                <Avatar p={p} />
                <span className="ar-nm">{p.name}</span>
                <button type="button" className="ar-chip ar-gold" onClick={() => addNames(k, [label(index, p)])} aria-label={'Add ' + p.name}>
                  Add
                </button>
              </div>
            ))}
            {remaining.length > 1 && (
              <button type="button" className="ar-chip ar-gold ar-gap" onClick={() => addNames(k, remaining.map((p) => label(index, p)))}>
                Add all {remaining.length} as {k === 'cb' ? 'absent' : 'excused'}
              </button>
            )}
          </div>
        );
      if (k === 'sn') {
        const subs = roster.players.filter((p) => roster.roles[p.id] === 'sub' && !named.has(p.id));
        if (subs.length)
          rosterBox = (
            <div className="ar-sug">
              <p>
                Suggested from the roster · {subs.length} substitute{subs.length > 1 ? 's' : ''} not recorded as attended
              </p>
              <button type="button" className="ar-chip ar-gold" onClick={() => addNames(k, subs.map((p) => label(index, p)))}>
                Add all {subs.length} as not called up
              </button>
            </div>
          );
      }
    }

    const recent = a.ok.slice().sort((x, y) => y.i - x.i),
      shown = showAll ? recent : recent.slice(0, 4);
    const adjust = (
      <button type="button" className="ar-link ar-muted" onClick={() => setSheet({ type: 'adjust', value: E ?? '' })}>
        {E == null ? 'Set expected total' : 'Adjust expected total'}
      </button>
    );
    let foot;
    if (E == null && !n)
      foot = (
        <>
          <div className="ar-two">
            <button
              type="button"
              className="ar-btn ar-soft"
              onClick={() => {
                setD((cur) => {
                  const partial = { ...cur.partial };
                  delete partial[k];
                  const nextCur = { ...cur, totals: { ...cur.totals, [k]: 0 }, text: { ...cur.text, [k]: '' }, partial };
                  const order = categories(cur),
                    after = order.slice(order.indexOf(k) + 1).find((x) => entryCategories(nextCur).includes(x));
                  return { ...nextCur, step: after || 'review' };
                });
              }}
            >
              None
            </button>
            <button
              type="button"
              className="ar-btn ar-soft"
              onClick={() => {
                patch((cur) => ({ partial: { ...cur.partial, [k]: true } }));
                next();
              }}
            >
              I don’t know
            </button>
          </div>
          {adjust}
        </>
      );
    else if (E == null || n === E)
      foot = (
        <>
          <button type="button" className="ar-btn ar-primary" onClick={next}>
            Continue
          </button>
          {adjust}
        </>
      );
    else if (n < E)
      foot = (
        <>
          <button
            type="button"
            className="ar-btn ar-soft"
            onClick={() => {
              patch((cur) => ({ partial: { ...cur.partial, [k]: true } }));
              next();
            }}
          >
            Continue with {n} of {E}
          </button>
          {adjust}
        </>
      );
    else
      foot = (
        <>
          <button type="button" className="ar-btn ar-soft" onClick={next}>
            Continue with {n - E} extra
          </button>
          {adjust}
        </>
      );

    const updateCaret = (e) => setCaret(e.target.value.slice(0, e.target.selectionStart).split('\n').length - 1);
    return [
      <>
        <div className="ar-meta">{meta}</div>
        <h2 className="ar-t" tabIndex={-1} ref={heading}>
          {question(d, k)}
        </h2>
        <div className="ar-kbtitle" aria-hidden="true">
          {nameOf(d, k)}
        </div>
        {k === 'cb' && <p className="ar-sub ar-hint">Players who committed to the event and missed it.</p>}
        {k === 'sn' && <p className="ar-sub ar-hint">Substitutes who weren’t needed. This doesn’t affect their reliability.</p>}
        <div className="ar-count" aria-live="polite" aria-label={E != null ? `${n} of ${E} recorded, ${status}` : `${n} recorded, total unknown`}>
          <span className="ar-n">
            {n}
            {E != null && <small> / {E}</small>}
          </span>
          <span className={'ar-st ar-' + tone}>{status}</span>
        </div>
        {E != null && E > 0 && (
          <div className={'ar-bar' + (tone === 'ext' ? ' ar-ext' : '')} aria-hidden="true">
            <i style={{ width: Math.min(100, (100 * n) / E) + '%' }} />
          </div>
        )}
        <textarea
          ref={names}
          className="ar-names"
          rows={4}
          aria-label={question(d, k) + ' One name per line.'}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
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
        <div className="ar-fb">
          {feedback}
          <button type="button" className="ar-srch" onClick={() => setSheet({ type: 'search', q: '' })}>
            {Icon.search} Search players
          </button>
        </div>
        {suggestions.length > 0 && (
          <div className="ar-sugg">
            {suggestions.map(({ p, verb, id }) => (
              <button
                type="button"
                className="ar-prow"
                key={p.id}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pickLine(caret, p)}
              >
                <Avatar p={p} />
                <span className="ar-nm">
                  {p.name}
                  {id && <small>{[p.allianceTag, 'ID ' + (p.fid ?? p.id)].filter(Boolean).join(' · ')}</small>}
                </span>
                <span className="ar-tag">{verb}</span>
              </button>
            ))}
          </div>
        )}
        <div className="ar-stack">
          {recent.length > 0 && (
            <div className="ar-recent">
              <div className="ar-recent-h">
                <span>{showAll ? 'All matched players' : 'Recently matched'}</span>
                {recent.length > 4 && (
                  <button type="button" className="ar-link ar-small-link" onClick={() => setShowAll(!showAll)}>
                    {showAll ? 'Show recent' : 'Show all ' + recent.length}
                  </button>
                )}
              </div>
              {shown.map((e) => (
                <button type="button" className="ar-prow" key={e.p.id} onClick={() => setSheet({ type: 'player', id: e.p.id, note: d.notes[e.p.id] || '' })}>
                  <Avatar p={e.p} />
                  <span className="ar-nm">
                    {e.p.name}
                    {(sameName(index, e.p) || d.notes[e.p.id]) && (
                      <small>{[sameName(index, e.p) && 'ID ' + (e.p.fid ?? e.p.id), d.notes[e.p.id]].filter(Boolean).join(' · ')}</small>
                    )}
                  </span>
                  <span className="ar-okicon">{Icon.ok}</span>
                </button>
              ))}
            </div>
          )}
          {issues.length > 0 && (
            <div className="ar-issues">
              <button
                type="button"
                className="ar-iss-sum"
                onClick={() => {
                  names.current?.blur();
                  setTimeout(() => dialog.current.querySelector('.ar-iss')?.scrollIntoView({ block: 'center' }), 120);
                }}
              >
                <span>{issues.length} to resolve</span>
                <span aria-hidden="true">›</span>
              </button>
              {issues}
            </div>
          )}
          {rosterBox}
        </div>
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
        <span className="ar-tone-m">{Icon.ok}</span>
      ) : r.state === 'unk' ? (
        <span className="ar-tone-d">{Icon.unknown}</span>
      ) : (
        <span className={r.state === 'miss' ? 'ar-tone-w' : 'ar-tone-e'}>{Icon.warn}</span>
      );
    const cards = [];
    for (const r of rows) {
      const name = nameOf(d, r.k).toLowerCase();
      if (r.errors) {
        const detail = [
          r.a.unresolved.length && r.a.unresolved.length + ' unmatched or ambiguous',
          r.a.dup.length && r.a.dup.length + ' duplicate',
          r.a.conf.length && r.a.conf.length + ' in two categories',
        ]
          .filter(Boolean)
          .join(' · ');
        cards.push(
          <button type="button" key={r.k} className="ar-card ar-e" onClick={() => go(r.k)}>
            <span className="ar-tone-e">{Icon.warn}</span>
            <span>
              <b>
                {r.errors} unresolved in {name}
              </b>
              <small>{detail}</small>
            </span>
            <span className="ar-chev">›</span>
          </button>,
        );
      } else if (r.state === 'miss') {
        const m = r.a.E - r.a.n;
        cards.push(
          <button type="button" key={r.k} className="ar-card ar-w" onClick={() => go(r.k)}>
            <span className="ar-tone-w">{Icon.warn}</span>
            <span>
              <b>
                {m === 1 ? 'One player is' : m + ' players are'} missing from {name}
              </b>
              <small>
                {r.a.n} of {r.a.E} recorded{d.partial?.[r.k] ? ' · marked as incomplete' : ''}.
              </small>
            </span>
            <span className="ar-chev">›</span>
          </button>,
        );
      } else if (r.state === 'extra')
        cards.push(
          <button type="button" key={r.k} className="ar-card ar-e" onClick={() => go(r.k)}>
            <span className="ar-tone-e">{Icon.warn}</span>
            <span>
              <b>
                {r.a.n - r.a.E} more than expected in {name}
              </b>
              <small>Check the list or adjust the expected total.</small>
            </span>
            <span className="ar-chev">›</span>
          </button>,
        );
    }
    const others = [];
    for (const r of s.rows) for (const e of r.a.ok) if (d.alliance && e.p.allianceTag && e.p.allianceTag !== d.alliance && e.p.allianceTag !== 'Former') others.push(e.p);
    let primary;
    if (s.errors) {
      const first = rows.find((r) => r.errors);
      primary = (
        <>
          <button type="button" className="ar-btn ar-primary" onClick={() => go(first.k)}>
            Resolve {s.errors === 1 ? 'issue' : s.errors + ' issues'}
          </button>
          <p className="ar-sub ar-center">Resolve or remove these entries before saving.</p>
        </>
      );
    } else if (s.missing || s.extra) {
      const first = rows.find((r) => r.state === 'miss' || r.state === 'extra');
      primary = (
        <>
          <button type="button" className="ar-btn ar-primary" onClick={() => go(first.k)}>
            Resolve {s.missing === 1 && !s.extra ? 'missing player' : s.missing && !s.extra ? s.missing + ' missing players' : 'differences'}
          </button>
          <button type="button" className="ar-link ar-muted" onClick={save} disabled={busy}>
            {busy ? 'Saving…' : 'Save as incomplete record'}
          </button>
        </>
      );
    } else if (s.unknown || partialMarked)
      primary = (
        <button type="button" className="ar-btn ar-primary" onClick={save} disabled={busy}>
          {busy ? 'Saving…' : 'Save as incomplete record'}
        </button>
      );
    else
      primary = (
        <button type="button" className="ar-btn ar-primary" onClick={save} disabled={busy}>
          {busy ? 'Saving…' : 'Save attendance'}
        </button>
      );
    return [
      <>
        <h2 className="ar-t" tabIndex={-1} ref={heading}>
          Review attendance
        </h2>
        <div className="ar-meta">
          {meta} · {shortDate(d.date)}
          {d.time ? ' · ' + d.time + ' UTC' : ''}
        </div>
        <span className={'ar-hl ar-hl-' + status[0]}>{status[1]}</span>
        <table className="ar-rv">
          <thead>
            <tr>
              <th scope="col">Category</th>
              <th scope="col">Recorded</th>
              <th scope="col">Expected</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.k}>
                <td colSpan={3}>
                  <button
                    type="button"
                    onClick={() => go(entryCategories(d).includes(r.k) ? r.k : 'totals')}
                    aria-label={`${nameOf(d, r.k)}: ${r.a.n} recorded, ${r.a.E ?? 'unknown'} expected`}
                  >
                    <span>{nameOf(d, r.k)}</span>
                    <span className={r.state === 'miss' ? 'ar-tone-w' : r.state === 'err' || r.state === 'extra' ? 'ar-tone-e' : ''}>{r.a.n}</span>
                    <span className="ar-tone-d">{r.a.E ?? '—'}</span>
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
            <b className={s.missing || s.extra ? 'ar-tone-w' : ''}>{s.expected == null && !s.missing && !s.extra ? '—' : s.extra && !s.missing ? s.extra : s.missing}</b>
          </div>
        </div>
        {cards}
        {others.length > 0 && (
          <p className="ar-sub ar-small ar-gap">
            {others.length === 1 ? others[0].name + ' is' : others.length + ' players are'} currently listed under another alliance. Historical membership
            isn’t verified.
          </p>
        )}
        {(s.unknown || partialMarked) && !s.errors && (
          <p className="ar-sub ar-gap">
            This will be saved as an incomplete record. Attendance isn’t calculated from missing information, and unrecorded players aren’t marked
            absent or attended.
          </p>
        )}
      </>,
      primary,
    ];
  }

  function savedView() {
    const r = done.record,
      rate = ledgerAttendance(r);
    const count = (status, role) => r.rows.filter((x) => x.status === status && (!role || x.role === role)).length;
    const tone = rate.rate == null ? 'ar-tone-d' : rate.rate >= 90 ? 'ar-tone-m' : rate.rate >= 75 ? 'ar-tone-w' : 'ar-tone-e';
    return [
      <>
        <div className="ar-done-i">{Icon.ok}</div>
        <h2 className="ar-t" tabIndex={-1} ref={heading}>
          Attendance saved
        </h2>
        <p className="ar-sub">
          {r.method === 'full'
            ? 'Complete record for ' + meta + '.'
            : r.method === 'absent'
              ? 'Absences recorded for ' + meta + '.'
              : 'Saved as an incomplete record. Missing information isn’t filled in or estimated.'}
        </p>
        <div className="ar-stats">
          <div>
            <span>Attendance</span>
            <b className={tone}>{rate.rate != null ? rate.rate + '%' : r.method === 'absent' ? 'Absences only' : 'Not calculated'}</b>
          </div>
          <div>
            <span>Absent</span>
            <b>{count('no-show')}</b>
          </div>
          {r.method !== 'absent' && !stateWide(r.kind) && (
            <>
              <div>
                <span>Substitutes participated</span>
                <b>{count('participated')}</b>
              </div>
              <div>
                <span>Not called up</span>
                <b>{count('not-called')}</b>
              </div>
            </>
          )}
          <div>
            <span>Excused</span>
            <b>{count('excused')}</b>
          </div>
        </div>
        {!stateWide(r.kind) && r.method !== 'absent' && <p className="ar-sub ar-small">Substitutes who weren’t called up don’t affect reliability.</p>}
      </>,
      <>
        <button type="button" className="ar-btn ar-primary" onClick={finish}>
          Done
        </button>
        <div className="ar-two">
          <button
            type="button"
            className="ar-link"
            onClick={() => {
              if (done.message) notice(done.message);
              setDone(null);
              setD(blankDraft(d.state, d.alliance, '', d.kind, d.legion || 1, legionKind));
            }}
          >
            Record another
          </button>
          <button
            type="button"
            className="ar-link"
            onClick={() => {
              setDone(null);
              setD((cur) => ({ ...cur, baseVersion: r.version, audit: r.audit, step: 'review' }));
            }}
          >
            Edit attendance
          </button>
        </div>
      </>,
    ];
  }

  // ---------- sheets ----------
  function sheetView() {
    if (!sheet) return null;
    const k = key;
    if (sheet.type === 'search') {
      const mine = new Set(analyse(d, k, index, roster).ok.map((e) => e.p.id));
      const elsewhere = {};
      for (const c of categories(d)) if (c !== k) for (const e of analyse(d, c, index, roster).ok) elsewhere[e.p.id] = nameOf(d, c);
      const list = search(index, sheet.q || '');
      return (
        <Sheet label="Search players" onClose={() => setSheet(null)}>
          <input
            className="ar-inp"
            type="search"
            autoFocus
            placeholder="Name, part of a name or player ID"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            aria-label="Search players"
            value={sheet.q}
            onChange={(e) => setSheet({ ...sheet, q: e.target.value })}
          />
          <div className="ar-list">
            {list.map((p) => (
              <button
                type="button"
                className="ar-prow"
                key={p.id}
                aria-pressed={mine.has(p.id)}
                onClick={() => {
                  if (mine.has(p.id)) setText(k, removePlayer(k, p.id));
                  else if (sheet.line != null) {
                    replaceLine(k, sheet.line, label(index, p));
                    setSheet({ ...sheet, line: null });
                  } else addNames(k, [label(index, p)]);
                }}
              >
                <Avatar p={p} />
                <span className="ar-nm">
                  {p.name}
                  <small>
                    {[p.allianceTag, 'ID ' + (p.fid ?? p.id), elsewhere[p.id] && 'In ' + elsewhere[p.id].toLowerCase()].filter(Boolean).join(' · ')}
                  </small>
                </span>
                {mine.has(p.id) ? <span className="ar-okicon">{Icon.ok}</span> : <span className="ar-tag">Add</span>}
              </button>
            ))}
            {sheet.q && !list.length && <p className="ar-sub">No players match. Try a former name or player ID.</p>}
            {!sheet.q && <p className="ar-sub">Search by name, part of a name, a former name or player ID.</p>}
          </div>
        </Sheet>
      );
    }
    if (sheet.type === 'player') {
      const p = index.byId.get(sheet.id);
      if (!p) return null;
      const saveNote = () =>
        patch((cur) => {
          const notes = { ...cur.notes };
          if (sheet.note.trim()) notes[p.id] = sheet.note.trim().slice(0, 160);
          else delete notes[p.id];
          return { notes };
        });
      return (
        <Sheet
          label={p.name}
          head={<Avatar p={p} />}
          onClose={() => {
            saveNote();
            setSheet(null);
          }}
        >
          <p className="ar-sub">
            In {nameOf(d, k).toLowerCase()} · {[p.allianceTag, 'ID ' + (p.fid ?? p.id)].filter(Boolean).join(' · ')}
          </p>
          <div className="ar-field">
            <span>Move to</span>
            <div className="ar-acts">
              {categories(d)
                .filter((c) => c !== k)
                .map((c) => (
                  <button
                    type="button"
                    key={c}
                    className="ar-chip"
                    onClick={() => {
                      saveNote();
                      setD((cur) => {
                        const from = removePlayer(k, p.id, cur.text[k]);
                        const to = (cur.text[c] || '').replace(/\s+$/, '');
                        const totals = cur.totals[c] === 0 ? { ...cur.totals, [c]: null } : cur.totals;
                        return { ...cur, totals, text: { ...cur.text, [k]: from, [c]: (to ? to + '\n' : '') + label(index, p) } };
                      });
                      setSheet(null);
                    }}
                  >
                    {nameOf(d, c)}
                  </button>
                ))}
            </div>
          </div>
          <label className="ar-field">
            <span>Note (optional)</span>
            <input className="ar-inp" maxLength={160} value={sheet.note} placeholder="Late, left early…" onChange={(e) => setSheet({ ...sheet, note: e.target.value })} />
          </label>
          <button
            type="button"
            className="ar-btn ar-soft ar-danger"
            onClick={() => {
              setText(k, removePlayer(k, p.id));
              setSheet(null);
            }}
          >
            Remove from this list
          </button>
        </Sheet>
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
        <Sheet label="Expected total" onClose={apply} closeText="Done">
          <p className="ar-sub">{nameOf(d, k)}. Entered names are kept. Leave blank if you don’t know.</p>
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
        </Sheet>
      );
    }
    return null;
  }

  return createPortal(
    <dialog
      ref={dialog}
      className={'ar' + (kb ? ' ar-kb' : '')}
      aria-label="Record attendance"
      onCancel={(e) => {
        e.preventDefault();
        if (busy) return;
        if (sheet) setSheet(null);
        else close();
      }}
    >
      <div className="ar-hd">
        {key !== 'event' && !done ? (
          <button type="button" className="ar-back" onClick={back}>
            ‹ Back
          </button>
        ) : (
          <span className="ar-back" aria-hidden="true" />
        )}
        <span className="ar-where" aria-live="polite">
          {where}
        </span>
        <button type="button" className="ar-x" aria-label="Close" onClick={done ? finish : close} disabled={busy}>
          ✕
        </button>
      </div>
      <div className={'ar-bd' + (CATEGORY[key] && !done ? ' ar-entry' : '')}>
        {storageError && (
          <p className="ar-warn" role="alert">
            Draft unavailable on this device. Keep this window open.
          </p>
        )}
        {body}
        {error && (
          <p className="ar-warn" role="alert">
            {error}
          </p>
        )}
      </div>
      <div className="ar-ft">{footer}</div>
      {sheetView()}
    </dialog>,
    document.body,
  );
}

function Sheet({ label: name, head, onClose, closeText = 'Done', children }) {
  return (
    <div
      className="ar-sheet"
      role="dialog"
      aria-modal="true"
      aria-label={name}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div>
        <div className="ar-sh">
          {head}
          <b>{name}</b>
          <button type="button" className="ar-link" onClick={onClose}>
            {closeText}
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
