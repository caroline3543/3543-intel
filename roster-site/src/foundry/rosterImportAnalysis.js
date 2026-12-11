// Turns a pasted player list into an import plan, in four separate steps:
//   1. parse       parseRosterPaste.js reads every line; bad lines never stop good ones.
//   2. validate    organiser edits and exclusions are applied on top of the untouched source.
//   3. deduplicate exact copies are removed; partial/complete pairs are recommended;
//                  conflicts are never merged. Similar spellings are only ever advisory.
//   4. identity    NOT done here. Matching a row to a roster player stays in the Match stage.
// The pasted text is never modified. Every decision is an overlay keyed to the source line
// and its text, so editing the list afterwards can only make a stale decision lapse, never
// apply it to the wrong row.
import {parseRosterPaste, validateEntryFields} from './parseRosterPaste.js';

const roleLabel = {combatant: 'Combatant', substitute: 'Substitute', unassigned: 'Unassigned', 'other-legion': 'Other legion', unknown: 'Registration not stated'};
const participates = row => row.registration === 'combatant' || row.registration === 'substitute';

export function describeEntry(row) {
  return {
    name: row.name || 'Name not read',
    power: row.power == null ? 'Troop power missing' : row.power.toLocaleString('en-US') + ' troop power',
    registration: roleLabel[row.registration] ?? roleLabel.unknown,
    legion: row.legion,
  };
}

const nfc = value => String(value ?? '').normalize('NFC');
const identityKey = row => row.fid ? 'fid:' + row.fid : row.name ? 'name:' + nfc(row.name) : '';
const signature = row => JSON.stringify([nfc(row.name), row.power, row.legion, row.registration, row.fid ?? '']);
const hash = value => { let h = 5381; for (const ch of String(value)) h = ((h * 33) ^ ch.codePointAt(0)) >>> 0; return h.toString(36); };
const looseKey = name => nfc(name).normalize('NFKC').toLowerCase().replace(/[\s​-‍⁠﻿]+/gu, '');
const byLine = (a, b) => a.line - b.line;
const cleanRaw = raw => String(raw ?? '').replace(/\r$/u, '');
const sameText = (a, b) => cleanRaw(a) === cleanRaw(b);

function applyRowEdit(row, edit, defaultLegion) {
  if (!edit || !sameText(edit.raw, row.raw)) return row;
  const {row: next, error} = validateEntryFields(edit.fields, defaultLegion);
  return error ? row : {...row, ...next, edited: true};
}

function joinNames(names) {
  const quoted = names.map(name => '“' + name + '”');
  return quoted.length < 3 ? quoted.join(' and ') : quoted.slice(0, -1).join(', ') + ' and ' + quoted.at(-1);
}

function merge(list) {
  const first = value => list.map(value).find(v => v != null && v !== '' && v !== 'unknown');
  const primary = list[0];
  const power = first(r => r.power) ?? null;
  const registration = first(r => r.registration) ?? 'unknown';
  const fid = first(r => r.fid) ?? null;
  const merged = {...primary, power, registration, fid, name: list.find(r => r.name)?.name ?? '', reconciledFrom: list.map(r => r.line)};
  merged.missing = [!merged.name && !merged.fid && 'name', power === null && 'power', registration === 'unknown' && 'registration'].filter(Boolean);
  return merged;
}

function bucketByLegion(list) {
  const explicit = [...new Set(list.filter(r => !r.legionAssumed).map(r => r.legion))];
  const buckets = new Map();
  for (const row of list) {
    const legion = row.legionAssumed && explicit.length === 1 ? explicit[0] : row.legion;
    if (!buckets.has(legion)) buckets.set(legion, []);
    buckets.get(legion).push(row);
  }
  return [...buckets.values()];
}

function reconcile(list, kind) {
  const sorted = [...list].sort(byLine);
  const name = sorted.find(r => r.name)?.name ?? '';
  const powers = new Set(sorted.map(r => r.power).filter(p => p !== null));
  const statuses = new Set(sorted.map(r => r.registration).filter(s => s !== 'unknown'));
  const conflicts = kind === 'legion' ? ['legion'] : [];
  if (powers.size > 1) conflicts.push('power');
  // Different statuses in different legions are the cross-legion case, not a registration clash.
  if (statuses.size > 1 && kind !== 'legion') conflicts.push('registration');
  const id = 'grp:' + hash(identityKey(sorted[0])) + ':' + sorted.map(r => r.line).join('.') + ':' + hash(sorted.map(signature).join('\n'));
  const label = name || 'This player';
  if (conflicts.length) {
    const what = conflicts.includes('legion') ? null : conflicts.map(c => c === 'power' ? 'troop power' : 'registration').join(' and ');
    return {
      id, kind: 'conflict', conflicts, rows: sorted, recommended: null, line: sorted[0].line,
      title: 'Conflicting entries',
      description: what
        ? `${label} appears ${sorted.length === 2 ? 'twice' : sorted.length + ' times'} with different ${what}.`
        : `${label} is listed as a combatant or substitute in both legions.`,
    };
  }
  const merged = merge(sorted);
  const complete = sorted.find(r => r.power === merged.power && r.registration === merged.registration && (r.fid ?? null) === (merged.fid ?? null) && nfc(r.name) === nfc(merged.name));
  const variant = complete ? 'partial' : 'complementary';
  const times = sorted.length === 2 ? 'twice' : sorted.length + ' times';
  return {
    id, kind: 'duplicate', variant, conflicts: [], rows: sorted, recommended: complete ?? merged, line: sorted[0].line,
    title: 'Possible duplicate',
    description: variant === 'partial'
      ? `${label} appears ${times}. ${sorted.length === 2 ? 'One entry is' : 'Some entries are'} incomplete.`
      : `${label} appears ${times}. Each entry has details the other is missing.`,
  };
}

// Returns {forward, discarded, status, decision} for one reconciled group.
function applyDecision(group, decision) {
  const {rows, recommended} = group;
  const note = (row, reason) => ({line: row.line, raw: row.raw, name: row.name, reason});
  const action = decision?.action;
  if (group.kind === 'duplicate' && action === 'keep-recommended') {
    const kept = recommended;
    const others = rows.filter(r => r.line !== kept.line || kept.reconciledFrom);
    const reason = group.variant === 'partial'
      ? `Incomplete copy of ${kept.name || 'this player'} (line ${kept.line}). You kept the complete entry.`
      : `Combined into one entry with line ${kept.line}.`;
    return {forward: [kept], discarded: others.filter(r => r.line !== kept.line).map(r => note(r, reason)), status: 'resolved', decision: 'keep-recommended'};
  }
  if (action === 'keep-separate') return {forward: rows, discarded: [], status: 'resolved', decision: 'keep-separate'};
  if (action === 'use') {
    const chosen = rows.find(r => r.line === decision.line);
    if (chosen) return {forward: [chosen], discarded: rows.filter(r => r !== chosen).map(r => note(r, `Not used. You chose line ${chosen.line}.`)), status: 'resolved', decision: 'use'};
  }
  if (action === 'exclude') return {forward: [], discarded: rows.map(r => note(r, 'Excluded by you.')), status: 'resolved', decision: 'exclude'};
  return null;
}

export function analyseRosterImport(text, defaultLegion, state = {}, options = {}) {
  const {decisions = {}, edits = {}, excluded = {}, acknowledged = {}} = state ?? {};
  const parsed = parseRosterPaste(text, defaultLegion);
  const discarded = [], exceptions = [], held = [];

  // 2. Validate: apply organiser edits and exclusions over the untouched source.
  const rows = [];
  for (const source of parsed.rows) {
    if (sameText(excluded[source.rowId], source.raw)) { discarded.push({line: source.line, raw: source.raw, name: source.name, reason: 'Excluded by you.'}); continue; }
    rows.push(applyRowEdit(source, edits[source.rowId], defaultLegion));
  }
  for (const error of parsed.errors) {
    const rowId = 'paste:' + error.line;
    if (sameText(excluded[rowId], error.raw)) { discarded.push({line: error.line, raw: error.raw, name: error.draft?.name ?? '', reason: 'Excluded by you.'}); continue; }
    const edit = edits[rowId];
    if (edit && sameText(edit.raw, error.raw)) {
      const {row} = validateEntryFields(edit.fields, defaultLegion);
      if (row) { rows.push({rowId, line: error.line, raw: error.raw, ...row, source: 'paste', evidence: [], edited: true}); continue; }
    }
    exceptions.push({
      id: 'bad:' + error.line, kind: 'malformed', status: 'open', held: true, rowId, line: error.line, raw: error.raw,
      title: 'Entry can’t be read', description: error.message, code: error.code, field: error.field,
      draft: edit && sameText(edit.raw, error.raw) ? edit.fields : error.draft,
    });
    held.push({line: error.line, raw: error.raw, reason: 'malformed', exceptionId: 'bad:' + error.line});
  }
  rows.sort(byLine);

  // 3a. Exact duplicates: same identity and identical fields. Removed automatically.
  const seen = new Map(), unique = [], exactDuplicates = [];
  for (const row of rows) {
    const key = identityKey(row);
    if (!key) { unique.push(row); continue; }
    const sig = key + '\n' + signature(row);
    const kept = seen.get(sig);
    if (!kept) { seen.set(sig, row); unique.push(row); continue; }
    let entry = exactDuplicates.find(item => item.keptLine === kept.line);
    if (!entry) { entry = {name: kept.name, keptLine: kept.line, removedLines: []}; exactDuplicates.push(entry); }
    entry.removedLines.push(row.line);
  }

  // 3b. Reconcile entries for the same player.
  const groups = new Map();
  for (const row of unique) {
    const key = identityKey(row);
    if (!key) continue;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  const forward = [];
  const heldRows = new Set();
  const settle = group => {
    const result = applyDecision(group, decisions[group.id]);
    if (!result) {
      group.status = 'open'; group.held = true;
      group.rows.forEach(r => { heldRows.add(r.line); held.push({line: r.line, raw: r.raw, reason: group.kind, exceptionId: group.id}); });
    } else {
      group.status = 'resolved'; group.held = false; group.decision = result.decision;
      forward.push(...result.forward);
      discarded.push(...result.discarded);
    }
    exceptions.push(group);
  };
  for (const list of groups.values()) {
    if (list.length === 1) continue;
    const buckets = bucketByLegion(list);
    if (buckets.filter(b => b.some(participates)).length > 1) { settle(reconcile(list, 'legion')); continue; }
    for (const bucket of buckets) if (bucket.length > 1) settle(reconcile(bucket, 'bucket'));
  }
  const grouped = new Set(exceptions.filter(e => e.rows).flatMap(e => e.rows.map(r => r.line)));
  for (const row of unique) if (!grouped.has(row.line)) forward.push(row);
  forward.sort(byLine);

  // Rows with no readable username are forwarded (the Match stage resolves them) but listed.
  for (const row of forward) {
    if (!row.missing?.includes('name')) continue;
    const power = row.power === null ? '' : ` (${row.power.toLocaleString('en-US')} troop power)`;
    exceptions.push({
      id: 'unnamed:' + row.rowId, kind: 'unnamed', rowId: row.rowId, line: row.line, raw: row.raw, rows: [row], held: false,
      status: sameText(acknowledged[row.rowId], row.raw) ? 'resolved' : 'open', decision: sameText(acknowledged[row.rowId], row.raw) ? 'continue' : undefined,
      title: 'Name not read',
      description: `${roleLabel[row.registration] === roleLabel.unknown ? 'An' : 'A ' + roleLabel[row.registration].toLowerCase()} entry has no username${power}. Match it to a player or leave it out.`.replace('A other legion', 'An other legion'),
    });
  }
  exceptions.sort((a, b) => (a.line ?? a.rows?.[0]?.line ?? 0) - (b.line ?? b.rows?.[0]?.line ?? 0));

  // Advisory only: similar spellings are evidence for a person to weigh, never proof of identity.
  const similar = new Map();
  for (const row of unique) {
    if (!row.name) continue;
    const key = looseKey(row.name);
    if (!similar.has(key)) similar.set(key, new Map());
    similar.get(key).set(nfc(row.name), row);
  }
  const advisories = [...similar.entries()].filter(([, names]) => names.size > 1).map(([key, names]) => {
    const list = [...names.values()].sort(byLine);
    return {
      id: 'sim:' + hash(key), kind: 'similar-name', rows: list, title: 'Similar usernames',
      description: `${joinNames(list.map(r => r.name))} look alike. They’re treated as different players.`,
    };
  });

  // Summary counts only what will be forwarded to matching.
  const count = role => forward.filter(r => r.registration === role).length;
  const legions = {};
  for (const legion of [1, 2]) {
    const here = forward.filter(r => r.legion === legion);
    legions[legion] = {combatants: here.filter(r => r.registration === 'combatant').length, substitutes: here.filter(r => r.registration === 'substitute').length, total: here.length};
  }
  const warnings = [];
  const limits = options.limits;
  if (limits) for (const legion of [1, 2]) {
    if (legions[legion].combatants > limits.join) warnings.push({legion, role: 'combatant', count: legions[legion].combatants, limit: limits.join, message: `Legion ${legion} lists ${legions[legion].combatants} combatants. A legion holds ${limits.join}.`});
    if (legions[legion].substitutes > limits.sub) warnings.push({legion, role: 'substitute', count: legions[legion].substitutes, limit: limits.sub, message: `Legion ${legion} lists ${legions[legion].substitutes} substitutes. A legion holds ${limits.sub}.`});
  }
  const summary = {
    recognised: forward.length, combatants: count('combatant'), substitutes: count('substitute'), unassigned: count('unassigned'),
    otherLegion: count('other-legion'), unknownRegistration: count('unknown'), missingPower: forward.filter(r => r.power === null).length,
    exactDuplicatesRemoved: exactDuplicates.reduce((total, item) => total + item.removedLines.length, 0),
    needsReview: exceptions.filter(e => e.status === 'open').length, held: exceptions.filter(e => e.status === 'open' && e.held).length, legions,
  };
  return {forward, held, exceptions, advisories, exactDuplicates, discarded: discarded.sort(byLine), warnings, summary, overflow: parsed.overflow ?? 0};
}

export const exceptionById = (analysis, id) => analysis.exceptions.find(item => item.id === id);
