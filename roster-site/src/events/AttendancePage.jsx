import {AttendanceStatus} from '../HistorySync.jsx';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { kinds, stateWide, ledgerAttendance, options, validate } from './history.js';
import { sameName } from './recorder.js';
import { PlayerSearchSheet, Avatar } from './PlayerSearchSheet.jsx';
import { Icon, ConfirmDialog, shortDate, useKeyboardFit } from './AttendanceRecorder.jsx';
import './recorder.css';

const uid = () => crypto.randomUUID();
const GROUPS = [
  ['cb', 'Absent', true],
  ['ce', 'Excused', true],
  ['un', 'Unresolved', true],
  ['ca', 'Combatants attended', false],
  ['sa', 'Substitutes attended', false],
  ['sn', 'Substitutes not called up', false],
];
export function groupOf(r) {
  if (r.status === 'no-show') return 'cb';
  if (r.status === 'excused') return 'ce';
  if (r.status === 'attended') return 'ca';
  if (r.status === 'participated') return 'sa';
  if (r.status === 'not-called') return 'sn';
  return 'un';
}
const STATUS_LABEL = { attended: 'Attended', participated: 'Attended', 'no-show': 'Absent', excused: 'Excused', 'not-called': 'Not called up', unknown: 'Unknown', pending: 'To review' };
const groupStatus = { ca: ['join', 'attended'], sa: ['sub', 'participated'], cb: ['join', 'no-show'], ce: ['join', 'excused'], sn: ['sub', 'not-called'] };
const groupName = (e, k) => (k === 'ca' && stateWide(e.kind) ? 'Attended' : GROUPS.find((g) => g[0] === k)[1]);
const grouped = (e) => {
  const g = { cb: [], ce: [], un: [], ca: [], sa: [], sn: [] };
  for (const r of e.rows) g[groupOf(r)].push(r);
  return g;
};
const statusLine = (e) => {
  const un = e.rows.filter((r) => groupOf(r) === 'un').length;
  return (e.method === 'absent' ? 'Absences only' : e.method === 'full' && !un ? 'Complete record' : 'Incomplete record') + (un ? ' · ' + un + ' unresolved' : '');
};

// A complete record keeps its expected totals in step with corrections, unless the organiser edits the totals.
function finalRecord(ed) {
  const e = structuredClone(ed.cur),
    g = grouped(e);
  const counts = Object.fromEntries(['ca', 'sa', 'cb', 'ce', 'sn'].map((k) => [k, g[k].length]));
  if (ed.base.method === 'full' && !ed.totalsEdited) e.totals = e.method === 'absent' ? { cb: counts.cb, ce: counts.ce } : counts;
  if (e.method !== 'absent') {
    const t = e.totals || {},
      keys = stateWide(e.kind) ? ['ca', 'cb', 'ce'] : ['ca', 'sa', 'cb', 'ce', 'sn'];
    const matches = keys.every((k) => t[k] != null && t[k] === counts[k]);
    e.method = !g.un.length && (matches || (ed.base.method === 'full' && !e.totals)) ? 'full' : 'known';
  }
  return e;
}
function changesOf(ed) {
  const before = new Map(ed.base.rows.map((r) => [r.id, r])),
    after = new Map(ed.cur.rows.map((r) => [r.id, r])),
    out = [];
  for (const [id, r] of after) {
    const o = before.get(id);
    if (!o) out.push({ id, kind: 'add', to: r });
    else if (o.status !== r.status || o.role !== r.role) out.push({ id, kind: 'move', from: o, to: r });
    else if ((o.note || '') !== (r.note || '')) out.push({ id, kind: 'note', from: o, to: r });
  }
  for (const [id, o] of before) if (!after.has(id)) out.push({ id, kind: 'remove', from: o });
  const tb = ed.base.totals || {},
    tc = ed.cur.totals || {};
  if (ed.totalsEdited) for (const k of ['ca', 'sa', 'cb', 'ce', 'sn']) if ((tb[k] ?? null) !== (tc[k] ?? null)) out.push({ kind: 'total', k, from: tb[k] ?? null, to: tc[k] ?? null });
  return out;
}

export function AttendancePage({ record, index, actor, onSave, close, initialToast = '' }) {
  const [mode, setMode] = useState('view');
  const [ed, setEd] = useState(null);
  const [open, setOpen] = useState({});
  const [sheet, setSheet] = useState(null);
  const [menu, setMenu] = useState(null);
  const [dialog, setDialog] = useState(null);
  const [toast, setToast] = useState(initialToast);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const page = useRef(),
    body = useRef();
  useKeyboardFit(page);
  useEffect(() => {
    page.current.showModal();
  }, []);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 3200);
    return () => clearTimeout(t);
  }, [toast]);
  useEffect(() => {
    if (body.current) body.current.scrollTop = 0;
    setError('');
  }, [mode]);
  const person = (r) => index.byId.get(String(r.id)) || { id: r.id, name: r.name, username: r.name };
  const meta = [stateWide(record.kind) ? 'State-wide' : record.alliance, record.legion && 'Legion ' + record.legion, shortDate(record.date), record.time && record.time + ' UTC']
    .filter(Boolean)
    .join(' · ');

  function startEdit() {
    setEd({ base: structuredClone(record), cur: structuredClone(record), undo: [], select: null, totalsEdited: false });
    setOpen({});
    setToast('');
    setMode('edit');
  }
  function mutate(fn, message, extra = {}) {
    setEd((cur) => {
      const next = structuredClone(cur.cur);
      fn(next);
      return { ...cur, ...extra, cur: next, undo: [...cur.undo, cur.cur] };
    });
    setMenu(null);
    setSheet(null);
    setToast(message);
  }
  function undo() {
    setEd((cur) => (cur.undo.length ? { ...cur, cur: cur.undo[cur.undo.length - 1], undo: cur.undo.slice(0, -1) } : cur));
    setToast('Change undone');
  }
  function leaveEdit() {
    const n = changesOf(ed).length;
    if (!n) return setMode('view');
    setDialog({
      title: `Discard ${n} change${n > 1 ? 's' : ''}?`,
      body: 'The saved attendance stays as it was.',
      buttons: [{ label: 'Discard changes', danger: true, run: () => setMode('view') }, { label: 'Keep editing' }],
    });
  }
  async function saveEdit() {
    if(busy)return;
    setError('');
    const final = finalRecord(ed),
      ch = changesOf(ed);
    const out = {
      ...final,
      rows: final.rows.map((r) => ({ ...r, confirmed: r.status === 'no-show' })),
      version: uid(),
      baseVersion: ed.base.version,
      deleted: false,
      audit: [
        ...(ed.base.audit || []),
        {
          date: final.date,
          at: new Date().toISOString(),
          by: actor,
          changes: ch.filter((c) => c.id).map((c) => ({ name: person(c.to || c.from).name, status: c.kind === 'remove' ? 'removed' : c.to.status })),
        },
      ],
    };
    try {
      validate(out);
    } catch (e) {
      return setError(e.message);
    }
    setBusy(true);
    try {
      await onSave(out);
      setMode('view');
      setEd(null);
      setToast('');
    } catch (e) {
      setError(e.message || 'Unable to save. Try again.');
    } finally {
      setBusy(false);
    }
  }
  function removeEvent() {
    setDialog({
      title: 'Delete this event?',
      body: 'Its attendance is removed from reliability history for every player.',
      buttons: [
        {
          label: 'Delete event',
          danger: true,
          run: async () => {
            setBusy(true);
            try {
              await onSave({ ...record, version: uid(), baseVersion: record.version, deleted: true });
              close('Event deleted');
            } catch (e) {
              setError(e.message || 'Unable to delete. Try again.');
            } finally {
              setBusy(false);
            }
          },
        },
        { label: 'Cancel' },
      ],
    });
  }

  // ---------- read-only page ----------
  function viewPage() {
    const g = grouped(record),
      rate = ledgerAttendance(record),
      wide = stateWide(record.kind);
    const tone = rate.rate == null ? 'ar-c-q' : rate.rate >= 90 ? 'ar-c-m' : rate.rate >= 75 ? 'ar-c-g' : 'ar-c-e';
    return [
      <>
        <h1 className="ar-t1" tabIndex={-1}>
          {kinds[record.kind]}
        </h1>
        <p className="ar-meta">{meta}</p>
        <p className="ar-status">{statusLine(record)}</p>
        <AttendanceStatus id={record.id}/>
        <div className="ar-stats">
          <div className="ar-wide">
            <span>Attendance</span>
            <b className={tone}>{rate.rate != null ? rate.rate + '%' : record.method === 'absent' ? 'Absences only' : 'Not calculated'}</b>
          </div>
          <div>
            <span>Absent</span>
            <b>{g.cb.length}</b>
          </div>
          <div>
            <span>Excused</span>
            <b>{g.ce.length}</b>
          </div>
          {record.method !== 'absent' && !wide && (
            <>
              <div>
                <span>Substitutes participated</span>
                <b>{g.sa.length}</b>
              </div>
              <div>
                <span>Not called up</span>
                <b>{g.sn.length}</b>
              </div>
            </>
          )}
        </div>
        {record.method !== 'absent' && !wide && <p className="ar-sub">Substitutes who weren’t called up don’t affect reliability.</p>}
        {record.note && <p className="ar-note">{record.note}</p>}
        <div className="ar-gap" />
        {GROUPS.map(([k, , defOpen]) => {
          const rows = g[k];
          if (!rows.length) return null;
          const ex = open[k] ?? defOpen;
          return (
            <div className="ar-grp" key={k}>
              <button type="button" className="ar-ghead" aria-expanded={ex} onClick={() => setOpen({ ...open, [k]: !ex })}>
                <span className="ar-chevron">{Icon.chev}</span>
                <span className="ar-gt">{groupName(record, k)}</span>
                <span className="ar-gc">{rows.length}</span>
              </button>
              {ex &&
                rows.map((r) => {
                  const p = person(r);
                  return (
                    <div className="ar-row" key={r.id}>
                      <Avatar p={p} size={30} />
                      <span className="ar-nm">
                        {p.name}
                        {r.transferredOut && <small>Transferred out</small>}
                          {(r.note || sameName(index, p) || k === 'un') && (
                          <small>{[k === 'un' && STATUS_LABEL[r.status], !r.transferredOut && sameName(index, p) && 'ID ' + (p.fid ?? p.id), r.note].filter(Boolean).join(' · ')}</small>
                        )}
                      </span>
                    </div>
                  );
                })}
            </div>
          );
        })}
        {record.audit?.length > 0 && (
          <details className="ar-details">
            <summary>Change history</summary>
            {record.audit
              .slice()
              .reverse()
              .map((a) => (
                <p className="ar-sub" key={a.at}>
                  {a.by} · {new Date(a.at).toLocaleString('en-NZ', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}
                  {a.changes?.length ? ' · ' + a.changes.map((c) => c.name + ' (' + (STATUS_LABEL[c.status] || c.status) + ')').join(', ') : ''}
                </p>
              ))}
          </details>
        )}
        <button type="button" className="ar-link ar-red" onClick={removeEvent} disabled={busy}>
          Delete event
        </button>
      </>,
      null,
    ];
  }

  // ---------- editing workspace ----------
  function editPage() {
    const e = ed.cur,
      final = finalRecord(ed),
      g = grouped(e),
      rate = ledgerAttendance(final),
      ch = changesOf(ed),
      changed = new Set(ch.map((c) => c.id));
    const exp = ed.base.method === 'full' && !ed.totalsEdited ? {} : e.totals || {};
    const hidden = (k) => (e.method === 'absent' && ['ca', 'sa', 'sn'].includes(k)) || (stateWide(e.kind) && ['sa', 'sn'].includes(k));
    const n = ch.length;
    const sel = ed.select;
    return [
      <>
        <p className="ar-meta">
          {kinds[e.kind]} · {meta}
        </p>
        <div className="ar-mstrip" aria-live="polite">
          <span>
            Attendance <b>{rate.rate != null ? rate.rate + '%' : '—'}</b>
          </span>
          <span>
            Absent <b>{g.cb.length}</b>
          </span>
          <span>{statusLine(final)}</span>
        </div>
        <div className="ar-tbar">
          <button type="button" onClick={() => setSheet({ type: 'totals' })}>
            Expected totals
          </button>
          <button type="button" onClick={() => setEd({ ...ed, select: sel ? null : new Set() })}>
            {sel ? 'Done' : 'Select'}
          </button>
        </div>
        {GROUPS.map(([k, , defOpen]) => {
          const rows = g[k];
          if ((k === 'un' && !rows.length) || hidden(k)) return null;
          const ex = open[k] ?? defOpen,
            E = exp[k];
          return (
            <div className="ar-grp" key={k}>
              <button type="button" className="ar-ghead" aria-expanded={ex} onClick={() => setOpen({ ...open, [k]: !ex })}>
                <span className="ar-chevron">{Icon.chev}</span>
                <span className="ar-gt">{groupName(e, k)}</span>
                <span className={'ar-gc' + (E != null && E !== rows.length ? (rows.length < E ? ' ar-c-g' : ' ar-c-e') : '')}>
                  {E != null && E !== rows.length ? rows.length + ' of ' + E : rows.length}
                </span>
              </button>
              {ex && (
                <>
                  {rows.map((r) => {
                    const p = person(r),
                      on = sel?.has(r.id);
                    return (
                      <div className={'ar-row' + (changed.has(r.id) ? ' ar-changed' : '')} key={r.id}>
                        {sel && (
                          <button
                            type="button"
                            className={'ar-chk' + (on ? ' on' : '')}
                            aria-pressed={on}
                            aria-label={'Select ' + p.name}
                            onClick={() => {
                              const s = new Set(sel);
                              on ? s.delete(r.id) : s.add(r.id);
                              setEd({ ...ed, select: s });
                            }}
                          >
                            {on && '✓'}
                          </button>
                        )}
                        <Avatar p={p} size={30} />
                        <span className="ar-nm">
                          {p.name}
                          {r.transferredOut && <small>Transferred out</small>}
                          {(r.note || sameName(index, p) || k === 'un') && (
                            <small>{[k === 'un' && STATUS_LABEL[r.status], !r.transferredOut && sameName(index, p) && 'ID ' + (p.fid ?? p.id), r.note].filter(Boolean).join(' · ')}</small>
                          )}
                        </span>
                        {!sel && (
                          <button
                            type="button"
                            className="ar-more"
                            aria-label={'Change ' + p.name}
                            aria-haspopup="menu"
                            onClick={(ev) => {
                              const host = page.current.getBoundingClientRect(),
                                b = ev.currentTarget.getBoundingClientRect();
                              let top = b.bottom - host.top + 4;
                              if (top + 300 > host.height - 16) top = Math.max(60, b.top - host.top - 300);
                              setMenu({ id: r.id, top });
                            }}
                          >
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                              <circle cx="5" cy="12" r="1.9" />
                              <circle cx="12" cy="12" r="1.9" />
                              <circle cx="19" cy="12" r="1.9" />
                            </svg>
                          </button>
                        )}
                      </div>
                    );
                  })}
                  {k !== 'un' && !sel && (
                    <button type="button" className="ar-addrow" onClick={() => setSheet({ type: 'add', k })}>
                      + Add player
                    </button>
                  )}
                </>
              )}
            </div>
          );
        })}
      </>,
      sel ? (
        <div className="ar-bulk">
          <span>{sel.size} selected</span>
          {[
            ['attended', 'Attended'],
            ['no-show', 'Absent'],
            ['excused', 'Excused'],
            ...(e.method === 'absent' || stateWide(e.kind) ? [] : [['not-called', 'Not called up']]),
          ]
            .filter(([s]) => e.method !== 'absent' || ['no-show', 'excused'].includes(s))
            .map(([s, l]) => (
              <button
                type="button"
                key={s}
                disabled={!sel.size}
                onClick={() =>
                  mutate(
                    (x) => {
                      for (const r of x.rows)
                        if (sel.has(r.id)) {
                          if (s === 'not-called') [r.role, r.status] = ['sub', 'not-called'];
                          else if (s === 'attended') r.status = r.role === 'sub' ? 'participated' : 'attended';
                          else r.status = s;
                        }
                    },
                    `${sel.size} player${sel.size > 1 ? 's' : ''} updated`,
                    { select: new Set() },
                  )
                }
              >
                {l}
              </button>
            ))}
          <button
            type="button"
            className="ar-red"
            disabled={!sel.size}
            onClick={() => mutate((x) => (x.rows = x.rows.filter((r) => !sel.has(r.id))), `${sel.size} player${sel.size > 1 ? 's' : ''} removed`, { select: new Set() })}
          >
            Remove
          </button>
        </div>
      ) : (
        <button type="button" className="ar-btn ar-primary" disabled={!n} onClick={() => setMode('changes')}>
          {n ? 'Review ' + n + ' change' + (n > 1 ? 's' : '') : 'No changes yet'}
        </button>
      ),
    ];
  }

  function changesPage() {
    const ch = changesOf(ed),
      final = finalRecord(ed),
      before = ledgerAttendance(ed.base),
      after = ledgerAttendance(final),
      gb = grouped(ed.base),
      ga = grouped(final);
    const where = (r) => groupName(final, groupOf(r)).toLowerCase();
    const totalName = { ca: 'combatants attended', sa: 'substitutes attended', cb: 'absent', ce: 'excused', sn: 'not called up' };
    const cmp = (l, a, b) => (
      <div className="ar-cmp">
        <span>{l}</span>
        <span>
          {a === b ? (
            b
          ) : (
            <>
              <span className="ar-c-q">{a}</span> → {b}
            </>
          )}
        </span>
      </div>
    );
    return [
      <>
        <h1 className="ar-t1" tabIndex={-1}>
          Review changes
        </h1>
        <p className="ar-meta">
          {kinds[final.kind]} · {meta}
        </p>
        <div className="ar-gap" />
        {ch.map((c) =>
          c.kind === 'total' ? (
            <div className="ar-chg" key={'t' + c.k}>
              <span className="ar-nm">
                Expected {totalName[c.k]}
                <small>
                  {c.from ?? 'Unknown'} → {c.to ?? 'Unknown'}
                </small>
              </span>
            </div>
          ) : (
            <div className="ar-chg" key={c.id}>
              <Avatar p={person(c.to || c.from)} size={30} />
              <span className="ar-nm">
                {person(c.to || c.from).name}
                <small>
                  {c.kind === 'add'
                    ? 'Added to ' + where(c.to)
                    : c.kind === 'remove'
                      ? 'Removed (was ' + where(c.from) + ')'
                      : c.kind === 'note'
                        ? 'Note: ' + (c.to.note || 'removed')
                        : groupName(final, groupOf(c.from)) + ' → ' + groupName(final, groupOf(c.to)) + (c.from.role !== c.to.role ? ' · now a ' + (c.to.role === 'sub' ? 'substitute' : 'combatant') : '')}
                </small>
              </span>
            </div>
          ),
        )}
        <div className="ar-gap" />
        <p className="ar-cap">After saving</p>
        {cmp('Attendance', before.rate != null ? before.rate + '%' : '—', after.rate != null ? after.rate + '%' : '—')}
        {cmp('Absent', gb.cb.length, ga.cb.length)}
        {cmp('Record', statusLine(ed.base), statusLine(final))}
        <p className="ar-sub ar-gap">Reliability history updates for the players above. Everyone else is unchanged.</p>
      </>,
      <button type="button" className="ar-btn ar-primary" onClick={saveEdit} disabled={busy}>
        {busy ? 'Saving attendance…' : error.startsWith('Couldn’t save attendance') ? 'Try again' : 'Save changes'}
      </button>,
    ];
  }

  // ---------- menus and sheets ----------
  function menuView() {
    if (!menu || !ed) return null;
    const r = ed.cur.rows.find((x) => x.id === menu.id);
    if (!r) return null;
    const p = person(r);
    const choices = options(ed.cur.method, r.role).filter((s) => !['pending', 'unknown'].includes(s) || s === r.status);
    const canSwitch = ed.cur.method !== 'absent' && !stateWide(ed.cur.kind);
    return (
      <>
        <div className="ar-scrim ar-light" onClick={() => setMenu(null)} />
        <div className="ar-menu" role="menu" aria-label={p.name} style={{ top: menu.top }}>
          <p className="ar-menu-l">{r.role === 'sub' ? 'Substitute' : 'Combatant'}</p>
          {choices.map((s) => (
            <button
              type="button"
              role="menuitemradio"
              aria-checked={r.status === s}
              key={s}
              onClick={() =>
                r.status === s
                  ? setMenu(null)
                  : mutate((x) => (x.rows.find((y) => y.id === r.id).status = s), `${p.name} marked ${(STATUS_LABEL[s] || s).toLowerCase()}`)
              }
            >
              {STATUS_LABEL[s] || s}
              {r.status === s && <span className="ar-c-g">✓</span>}
            </button>
          ))}
          {canSwitch && (
            <button
              type="button"
              role="menuitem"
              onClick={() =>
                mutate(
                  (x) => {
                    const y = x.rows.find((z) => z.id === r.id);
                    y.role = y.role === 'sub' ? 'join' : 'sub';
                    y.status = y.role === 'sub' ? 'participated' : 'attended';
                  },
                  `${p.name} moved to ${r.role === 'sub' ? 'combatants' : 'substitutes'}`,
                )
              }
            >
              {r.role === 'sub' ? 'Change to combatant' : 'Change to substitute'}
            </button>
          )}
          <div className="ar-menu-sep" />
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setMenu(null);
              setSheet({ type: 'note', id: r.id, value: r.note || '' });
            }}
          >
            {r.note ? 'Edit note' : 'Add note'}
          </button>
          <button type="button" role="menuitem" className="ar-red" onClick={() => mutate((x) => (x.rows = x.rows.filter((y) => y.id !== r.id)), `${p.name} removed`)}>
            Remove from event
          </button>
        </div>
      </>
    );
  }
  function sheetView() {
    if (!sheet || !ed) return null;
    if (sheet.type === 'add') {
      const recorded = new Set(ed.cur.rows.map((r) => r.id));
      const [defRole, status] = groupStatus[sheet.k];
      const suggestions = [...index.byId.values()]
        .filter((p) => !recorded.has(p.id) && (!ed.cur.alliance || p.allianceTag === ed.cur.alliance))
        .sort((x, y) => x.name.localeCompare(y.name));
      return (
        <PlayerSearchSheet allowTransfer
          index={index}
          alliance={ed.cur.alliance}
          suggestions={suggestions}
          recorded={recorded}
          title={'Add to ' + groupName(ed.cur, sheet.k).toLowerCase()}
          onClose={() => setSheet(null)}
          onPick={(p) => {
            if (p.transferredOut && ed.cur.rows.some(r=>r.transferredOut && r.name.normalize().toLowerCase()===p.name.normalize().toLowerCase())) {
              setSheet(null); setError('This name is already in the record.'); return;
            }
            const role = defRole;
            mutate((x) => x.rows.push({ id: p.id, name: p.name, role, status, ...(p.transferredOut ? {transferredOut:true} : {}) }), `${p.name} added to ${groupName(ed.cur, sheet.k).toLowerCase()}`);
          }}
        />
      );
    }
    if (sheet.type === 'note') {
      const p = person(ed.cur.rows.find((r) => r.id === sheet.id));
      const apply = () => {
        const v = sheet.value.trim().slice(0, 160);
        mutate((x) => {
          const r = x.rows.find((y) => y.id === sheet.id);
          if (v) r.note = v;
          else delete r.note;
        }, v ? 'Note saved' : 'Note removed');
      };
      return (
        <div className="ar-scrim" onClick={(ev) => ev.target === ev.currentTarget && setSheet(null)}>
          <div className="ar-sheet" role="dialog" aria-modal="true" aria-label={'Note for ' + p.name}>
            <div className="ar-sh">
              <b>Note for {p.name}</b>
              <button type="button" className="ar-txt" onClick={apply}>
                Done
              </button>
            </div>
            <input
              className="ar-inp"
              autoFocus
              maxLength={160}
              placeholder="Late, left early, work trip…"
              value={sheet.value}
              onChange={(e) => setSheet({ ...sheet, value: e.target.value })}
              onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), apply())}
            />
          </div>
        </div>
      );
    }
    if (sheet.type === 'totals') {
      const keys = ed.cur.method === 'absent' ? ['cb', 'ce'] : stateWide(ed.cur.kind) ? ['ca', 'cb', 'ce'] : ['ca', 'sa', 'cb', 'ce', 'sn'];
      const shown = sheet.values || Object.fromEntries(keys.map((k) => [k, (ed.base.method === 'full' && !ed.totalsEdited ? finalRecord(ed).totals : ed.cur.totals || {})?.[k] ?? '']));
      const apply = () => {
        const t = Object.fromEntries(keys.map((k) => [k, String(shown[k]).trim() === '' ? null : Number(shown[k])]));
        mutate((x) => (x.totals = t), 'Expected totals updated', { totalsEdited: true });
      };
      return (
        <div className="ar-scrim" onClick={(ev) => ev.target === ev.currentTarget && setSheet(null)}>
          <div className="ar-sheet" role="dialog" aria-modal="true" aria-label="Expected totals">
            <div className="ar-sh">
              <b>Expected totals</b>
              <button type="button" className="ar-txt" onClick={apply}>
                Done
              </button>
            </div>
            <p className="ar-sub">Leave blank if you don’t know.</p>
            {keys.map((k) => (
              <div className="ar-crow" key={k}>
                <label htmlFor={'ar-et-' + k}>{groupName(ed.cur, k)}</label>
                <input
                  id={'ar-et-' + k}
                  className="ar-pill"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  placeholder="—"
                  value={shown[k]}
                  onChange={(e) => setSheet({ ...sheet, values: { ...shown, [k]: e.target.value.replace(/\D/g, '').slice(0, 3) } })}
                />
              </div>
            ))}
          </div>
        </div>
      );
    }
    return null;
  }

  let content, footer, header;
  if (mode === 'view') {
    [content, footer] = viewPage();
    header = (
      <>
        <button type="button" className="ar-icon" aria-label="Back to events" onClick={() => close()}>
          {Icon.back}
        </button>
        <span className="ar-hd-r">
          <button type="button" className="ar-txt" onClick={startEdit}>
            Edit
          </button>
        </span>
      </>
    );
  } else if (mode === 'edit') {
    [content, footer] = editPage();
    header = (
      <>
        <button type="button" className="ar-txt" onClick={leaveEdit}>
          Cancel
        </button>
        <span className="ar-hd-c">Edit attendance</span>
        <span className="ar-hd-r">
          <button type="button" className="ar-icon ar-end" aria-label="Undo" disabled={!ed.undo.length} onClick={undo}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M9 14 4 9l5-5" />
              <path d="M4 9h10a6 6 0 0 1 0 12h-3" />
            </svg>
          </button>
        </span>
      </>
    );
  } else {
    [content, footer] = changesPage();
    header = (
      <button type="button" className="ar-icon" aria-label="Back to editing" onClick={() => setMode('edit')}>
        {Icon.back}
      </button>
    );
  }

  return createPortal(
    <dialog
      ref={page}
      className="ar"
      aria-label={mode === 'view' ? kinds[record.kind] + ' attendance' : 'Edit attendance'}
      onCancel={(e) => {
        e.preventDefault();
        if (busy) return;
        if (dialog) setDialog(null);
        else if (menu) setMenu(null);
        else if (sheet) setSheet(null);
        else if (mode === 'edit') leaveEdit();
        else if (mode === 'changes') setMode('edit');
        else close();
      }}
    >
      <div className="ar-hd" inert={busy?'':undefined}>{header}</div>
      <div className="ar-bd" ref={body} inert={busy?'':undefined}>
        {content}
        {error && !(mode==='changes') && (
          <p className="ar-warn" role="alert" style={{whiteSpace:'pre-line'}}>
            {error}
          </p>
        )}
      </div>
      {footer && <div className="ar-ft">{mode==='changes' && error && <p role="alert" className="sf-error" style={{whiteSpace:'pre-line'}}>{error}</p>}{mode==='changes'&&<div data-save-slot=""/>}{footer}</div>}
      {toast && (
        <div className="ar-toast" role="status">
          <span>{toast}</span>
          {mode === 'edit' && ed?.undo.length > 0 && toast !== 'Change undone' && (
            <button type="button" onClick={undo}>
              Undo
            </button>
          )}
        </div>
      )}
      {menuView()}
      {sheetView()}
      <ConfirmDialog dialog={dialog} onClose={() => setDialog(null)} />
    </dialog>,
    document.body,
  );
}
