// Guided attendance recording: expected totals per category, typed or pasted names matched live,
// and a review that separates complete, intentionally incomplete and invalid records.
// The saved record keeps the existing past-event shape (rows with role and status), so every report,
// reliability figure and ledger row keeps working.
import { EVENT_LIMITS } from '../../../src/services/eventPlanner.js';
import { fold, fields } from '../foundry/registrationLines.js';
import { stateWide, detailsError } from './history.js';

const CATEGORY_LIST = [
  { k: 'ca', role: 'join', status: 'attended', group: 'join', tone: 'att' },
  { k: 'sa', role: 'sub', status: 'participated', group: 'sub', tone: 'att' },
  { k: 'cb', role: 'join', status: 'no-show', group: 'join', tone: 'abs' },
  { k: 'ce', role: 'join', status: 'excused', group: 'join', tone: 'exc' },
  { k: 'sn', role: 'sub', status: 'not-called', group: 'sub', tone: 'not' },
];
export const CATEGORY = Object.fromEntries(CATEGORY_LIST.map((c) => [c.k, c]));
const ORDER = CATEGORY_LIST.map((c) => c.k);

export function words(d, k) {
  const wide = stateWide(d.kind);
  return {
    ca: wide ? ['Who attended?', 'Attended'] : ['Which combatants attended?', 'Combatants attended'],
    sa: ['Which substitutes attended?', 'Substitutes attended'],
    cb: ['Who was absent?', 'Absent'],
    ce: ['Who was excused?', 'Excused'],
    sn: ['Which substitutes were not called up?', 'Substitutes not called up'],
  }[k];
}
export const question = (d, k) => words(d, k)[0];
export const nameOf = (d, k) => words(d, k)[1];

export const emptyTotals = () => ({ ca: null, sa: null, cb: null, sn: null, ce: null });
export const emptyText = () => ({ ca: '', sa: '', cb: '', sn: '', ce: '' });

export function categories(d) {
  if (d.mode === 'absent') return ['cb', 'ce'];
  return stateWide(d.kind) ? ['ca', 'cb', 'ce'] : ORDER;
}
// A category whose total is zero has nothing to enter, so its step is skipped.
export const entryCategories = (d) => categories(d).filter((k) => d.totals[k] !== 0);
export const steps = (d) => ['event', 'totals', ...entryCategories(d), 'review'];

export function limits(d) {
  if (stateWide(d.kind)) return null;
  return EVENT_LIMITS[d.kind] || null;
}

// "Name", "Name · 123456789", "- Name", "3. Name (123456789)"
export function parseLine(raw) {
  let text = String(raw || '')
      .replace(/^\s*(?:[-•*·]|\d{1,2}[.)])\s+/, '')
      .trim(),
    fid = null;
  const m = text.match(/\s*(?:·|#|\()\s*(\d{5,})\)?\s*$/);
  if (m) {
    fid = m[1];
    text = text.slice(0, m.index).trim();
  }
  return { text, fid };
}

const idOf = (p) => String(p.fid ?? p.id);
export function sameName(index, p) {
  return (index.byName.get(fold(p.name)) || []).length > 1;
}
export const label = (index, p) => (sameName(index, p) ? p.name + ' · ' + idOf(p) : p.name);

// Remembered corrections are keyed by the typed name and the list's role, so "Echo" can mean
// one player in combatant lists and another in substitute lists.
export const aliasKey = (text, role) => fold(text) + '|' + role;
export function candidates(index, text, fid, role) {
  const exact = text ? index.byName.get(fold(text)) || [] : [];
  if (!fid && exact.length === 1) return exact;
  const remembered = !fid && role && text ? index.byId.get(String(index.aliases?.[aliasKey(text, role)] || '')) : null;
  if (remembered) return Object.assign([remembered], { how: 'alias' });
  let list = exact;
  if (fid) {
    const byId = [...index.byId.values()].filter((p) => String(p.fid) === fid || p.id === fid);
    // An ID always wins: a renamed player is still found by their ID.
    list = list.length ? list.filter((p) => byId.includes(p)) : byId;
    if (!list.length) list = byId;
  }
  list = [...new Set(list)];
  // A name typed without its special letters ("Lady Hazmat") matches when exactly one player fits.
  if (!list.length && text) {
    const lf = looseFold(text),
      sf = spellFold(text);
    if (lf.length >= 3) {
      const found = [...index.byId.values()].filter((p) => fields(p).some((n) => looseFold(n) === lf || spellFold(n) === sf));
      if (found.length) return Object.assign(found, { how: 'loose' });
    }
  }
  return list;
}

// Several players share a name: prefer the one registered for this role, then this alliance.
export function prefer(list, d, k, roster) {
  if (list.length < 2) return list;
  if (roster) {
    const role = CATEGORY[k].group;
    const inRole = list.filter((p) => roster.roles[p.id] === role);
    if (inRole.length === 1) return inRole;
  }
  if (d.alliance) {
    const here = list.filter((p) => p.allianceTag === d.alliance);
    if (here.length === 1) return here;
  }
  return list;
}

// An event-only identity never enters the roster, aliases or player search.
export const transferLabel = p => p.name + ' · Transferred out';
export function transferredRow(name) {
  return { id: 'past:' + crypto.randomUUID(), name: name.trim(), transferredOut: true };
}
export function entries(d, k, index, roster) {
  const out = [],
    seen = new Set();
  (d.text[k] || '').split('\n').forEach((raw, i) => {
    const { text, fid } = parseLine(raw);
    if (!text && !fid) return;
    const former = d.transferred?.find(p => transferLabel(p) === raw.trim());
    const found = former ? [former] : candidates(index, text, fid, CATEGORY[k].role),
      list = prefer(found, d, k, roster);
    let state = 'matched',
      p = list[0] || null;
    if (!list.length) state = 'unmatched';
    else if (list.length > 1) {
      state = 'ambiguous';
      p = null;
    } else if (seen.has(p.id)) state = 'duplicate';
    if (state === 'matched') seen.add(p.id);
    out.push({ i, raw, text: text || fid, state, p, list, how: found.how || (fid ? 'id' : '') });
  });
  return out;
}

const matched = (d, k, index, roster) =>
  new Set(entries(d, k, index, roster).filter((e) => e.state === 'matched').map((e) => e.p.id));

export function conflicts(d, k, index, roster) {
  const mine = matched(d, k, index, roster),
    out = [];
  for (const other of categories(d))
    if (other !== k) for (const id of matched(d, other, index, roster)) if (mine.has(id)) out.push({ id, other });
  return out;
}

export function analyse(d, k, index, roster) {
  const es = entries(d, k, index, roster),
    conf = conflicts(d, k, index, roster),
    clash = new Set(conf.map((c) => c.id));
  const ok = es.filter((e) => e.state === 'matched' && !clash.has(e.p.id));
  return {
    es,
    conf,
    ok,
    n: ok.length,
    E: d.totals[k],
    unresolved: es.filter((e) => e.state === 'unmatched' || e.state === 'ambiguous'),
    dup: es.filter((e) => e.state === 'duplicate'),
  };
}

export function review(d, index, roster) {
  return categories(d).map((k) => {
    const a = analyse(d, k, index, roster);
    const errors = a.unresolved.length + a.dup.length + a.conf.length;
    const state = errors ? 'err' : a.E == null ? 'unk' : a.n === a.E ? 'ok' : a.n < a.E ? 'miss' : 'extra';
    return { k, a, errors, state };
  });
}

export function summary(d, index, roster) {
  const rows = review(d, index, roster);
  const errors = rows.reduce((s, r) => s + r.errors, 0);
  const missing = rows.reduce((s, r) => s + (r.a.E != null ? Math.max(0, r.a.E - r.a.n) : 0), 0);
  const extra = rows.reduce((s, r) => s + (r.a.E != null ? Math.max(0, r.a.n - r.a.E) : 0), 0);
  const unknown = rows.some((r) => r.state === 'unk');
  const recorded = rows.reduce((s, r) => s + r.a.n, 0);
  const expected = rows.every((r) => r.a.E != null) ? rows.reduce((s, r) => s + r.a.E, 0) : null;
  const complete = !errors && !missing && !extra && !unknown;
  return { rows, errors, missing, extra, unknown, recorded, expected, complete };
}

// Totals warnings: never block, always say why.
export function totalsWarnings(d, roster) {
  const t = d.totals,
    lim = limits(d),
    out = [];
  const known = (ks) => ks.filter((k) => categories(d).includes(k) && t[k] != null).reduce((a, k) => a + t[k], 0);
  const cap = (g) => (roster ? roster.count[g] : lim?.[g]);
  const join = cap('join'),
    sub = cap('sub');
  if (join != null && known(['ca', 'cb', 'ce']) > join)
    out.push(`Combatants exceed ${roster ? 'the registration roster of' : 'the limit of'} ${join}.`);
  if (d.mode !== 'absent' && sub != null && known(['sa', 'sn']) > sub)
    out.push(`Substitutes exceed ${roster ? 'the registration roster of' : 'the limit of'} ${sub}.`);
  return out;
}

// With a roster chosen, a single blank total in a group is the roster count minus the others.
// It is shown as calculated and stays editable.
export function recalc(d, roster) {
  const totals = { ...d.totals },
    calc = {};
  for (const k of Object.keys(d.calc || {})) totals[k] = null;
  if (roster && d.mode !== 'absent') {
    const fill = (keys, total) => {
      keys = keys.filter((k) => categories(d).includes(k));
      const blank = keys.filter((k) => totals[k] == null);
      if (blank.length !== 1) return;
      const value = total - keys.filter((k) => k !== blank[0]).reduce((a, k) => a + totals[k], 0);
      if (value >= 0) {
        totals[blank[0]] = value;
        calc[blank[0]] = true;
      }
    };
    fill(['ca', 'cb', 'ce'], roster.count.join);
    if (!stateWide(d.kind)) fill(['sa', 'sn'], roster.count.sub);
  }
  return { totals, calc };
}

export function rosterFrom(source, index) {
  if (!source) return null;
  const roles = {};
  for (const [id, role] of Object.entries(source.roles || {}))
    if ((role === 'join' || role === 'sub') && index.byId.has(String(id))) roles[String(id)] = role;
  const ids = Object.keys(roles);
  return {
    ...source,
    roles,
    players: ids.map((id) => index.byId.get(id)),
    count: { join: ids.filter((id) => roles[id] === 'join').length, sub: ids.filter((id) => roles[id] === 'sub').length },
  };
}

// Players named in any category so far.
export function classified(d, index, roster) {
  const ids = new Set();
  for (const k of categories(d)) for (const id of matched(d, k, index, roster)) ids.add(id);
  return ids;
}

export function search(index, q, limit = 40) {
  const plain = fold(q),
    loose = looseFold(q),
    spell = spellFold(q);
  if (!plain) return [];
  const close = (a, b) =>
    a.length >= 4 &&
    b.length >= 4 &&
    (a.includes(b) ||
      b.includes(a) ||
      (Math.abs(a.length - b.length) <= 1 && [...(a.length >= b.length ? a : b)].filter((c, i) => c !== (a.length >= b.length ? b : a)[i]).length <= 1));
  const scored = [];
  for (const p of index.byId.values()) {
    const names = fields(p);
    let score = 0;
    if (names.some((n) => n === plain)) score = 4;
    else if (names.some((n) => n.startsWith(plain))) score = 3;
    else if (names.some((n) => n.includes(plain))) score = 2;
    else if (
      loose &&
      names.some((n) =>
        [looseFold(n), spellFold(n)].some((v) => v.includes(loose) || close(v, loose) || (spell && (v.includes(spell) || close(v, spell)))),
      )
    )
      score = 1;
    if (score) scored.push([score, p]);
  }
  return scored
    .sort((a, b) => b[0] - a[0] || a[1].name.localeCompare(b[1].name))
    .slice(0, limit)
    .map(([, p]) => p);
}
// Names that are hard to type are found two ways: look-alike letters fold to Latin ("lady" finds ŁΔĐ¥),
// and Cyrillic or Greek letters are transliterated ("luna" finds Луна).
const LOOK = {
  ł: 'l', δ: 'a', λ: 'a', α: 'a', đ: 'd', '¥': 'y', ħ: 'h', ŧ: 't', μ: 'm', ž: 'z', ø: 'o', σ: 'o', ο: 'o', ε: 'e',
  ρ: 'p', τ: 't', υ: 'u', ν: 'v', κ: 'k', ι: 'i', η: 'n', χ: 'x', β: 'b', ß: 'ss', æ: 'ae', œ: 'oe', ɪ: 'i', ᴀ: 'a',
  ʙ: 'b', ᴄ: 'c', ᴅ: 'd', ᴇ: 'e', ғ: 'f', ɢ: 'g', ʜ: 'h', ᴊ: 'j', ᴋ: 'k', ʟ: 'l', ᴍ: 'm', ɴ: 'n', ᴏ: 'o', ᴘ: 'p',
  ʀ: 'r', ѕ: 's', ᴛ: 't', ᴜ: 'u', ᴠ: 'v', ᴡ: 'w', ʏ: 'y', ᴢ: 'z', а: 'a', е: 'e', о: 'o', р: 'p', с: 'c', х: 'x',
  у: 'y', к: 'k', м: 'm', т: 't', н: 'h', в: 'b', и: 'n', л: 'n', я: 'r',
};
const SPELL = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm',
  н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sch',
  ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya', α: 'a', β: 'b', γ: 'g', δ: 'd', ε: 'e', ζ: 'z', η: 'i', θ: 'th',
  ι: 'i', κ: 'k', λ: 'l', μ: 'm', ν: 'n', ξ: 'x', ο: 'o', π: 'p', ρ: 'r', σ: 's', ς: 's', τ: 't', υ: 'y', φ: 'f',
  χ: 'ch', ψ: 'ps', ω: 'o', ł: 'l', đ: 'd', ß: 'ss', æ: 'ae', œ: 'oe', ø: 'o',
};
const foldWith = (map) => (s) =>
  [...String(s || '').normalize('NFKC').toLowerCase()]
    .map((c) => map[c] ?? c)
    .join('')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, '');
export const looseFold = foldWith(LOOK);
export const spellFold = foldWith(SPELL);

// ---------- record conversion ----------
export function toRecord(d, index, roster) {
  const s = summary(d, index, roster);
  const rows = [];
  for (const k of categories(d)) {
    const c = CATEGORY[k];
    for (const e of analyse(d, k, index, roster).ok) {
      const role = k === 'ce' ? d.roles?.[e.p.id] || roster?.roles[e.p.id] || 'join' : c.role;
      const row = { id: e.p.id, name: e.p.name, role, status: c.status };
      if (e.p.transferredOut) row.transferredOut = true;
      if (d.notes?.[e.p.id]) row.note = d.notes[e.p.id];
      if (c.status === 'no-show') row.confirmed = true;
      rows.push(row);
    }
  }
  const complete = s.complete && !categories(d).some((k) => d.partial?.[k]);
  const totals = Object.fromEntries(categories(d).map((k) => [k, d.totals[k] ?? null]));
  return {
    state: d.state,
    id: d.id,
    kind: d.kind,
    date: d.date,
    time: d.time || '',
    alliance: stateWide(d.kind) ? '' : d.alliance,
    legion: d.legion ?? null,
    method: d.mode === 'absent' ? 'absent' : complete ? 'full' : 'known',
    rows,
    totals,
    entry: 'guided',
    ...(d.note ? { note: d.note } : {}),
    ...(d.separate?.length ? { separate: d.separate } : {}),
    ...(d.baseVersion ? { baseVersion: d.baseVersion } : {}),
    ...(d.audit ? { audit: d.audit } : {}),
  };
}

// A saved record reopened in the guided flow. Rows the guided categories can't hold
// (pending, unknown, or a substitute marked absent) keep the record in the original editor.
export function fromRecord(e, index) {
  const text = emptyText(),
    notes = {},
    roles = {};
  for (const r of e.rows || []) {
    const k =
      r.status === 'attended' && r.role === 'join'
        ? 'ca'
        : r.status === 'participated' && r.role === 'sub'
          ? 'sa'
          : r.status === 'no-show' && r.role === 'join'
            ? 'cb'
            : r.status === 'not-called' && r.role === 'sub'
              ? 'sn'
              : r.status === 'excused'
                ? 'ce'
                : null;
    if (!k) return null;
    const p = index.byId.get(String(r.id)) || { id: String(r.id), name: r.name };
    text[k] += (text[k] ? '\n' : '') + (r.transferredOut ? transferLabel(r) : index.byId.has(String(r.id)) ? label(index, p) : r.name);
    if (r.note) notes[r.id] = r.note;
    if (k === 'ce') roles[r.id] = r.role;
  }
  const mode = e.method === 'absent' ? 'absent' : 'full';
  const counted = emptyTotals();
  for (const k of Object.keys(counted)) counted[k] = text[k] ? text[k].split('\n').length : 0;
  // Earlier full records were complete rosters; anything else keeps unknown totals unknown.
  const totals = e.totals ? { ...emptyTotals(), ...e.totals } : e.method === 'full' ? counted : emptyTotals();
  return {
    v2: true,
    state: e.state,
    transferred: e.rows.filter(r => r.transferredOut).map(({id,name}) => ({ id,name,transferredOut:true })),
    id: e.id,
    kind: e.kind,
    date: e.date,
    time: e.time || '',
    alliance: e.alliance || '',
    legion: e.legion ?? null,
    note: e.note || '',
    separate: e.separate || [],
    audit: e.audit || [],
    baseVersion: e.version,
    mode,
    step: 'review',
    totals,
    calc: {},
    text,
    partial: {},
    notes,
    roles,
    rosterKey: '',
  };
}

export function blankDraft(state, alliance, date, kind, legion, legionKindFn) {
  return {
    v2: true,
    state,
    id: crypto.randomUUID(),
    kind,
    date,
    time: '',
    alliance: stateWide(kind) ? '' : alliance,
    legion: legionKindFn(kind) ? legion : null,
    note: '',
    separate: [],
    mode: 'full',
    step: 'event',
    totals: emptyTotals(),
    calc: {},
    text: emptyText(),
    partial: {},
    notes: {},
    roles: {},
    rosterKey: '',
  };
}

export const eventError = (d, now) => detailsError({ ...d, method: d.mode === 'absent' ? 'absent' : 'full' }, now);
