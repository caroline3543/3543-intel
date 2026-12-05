// Values passed here are validated, canonical field values. A missing field
// means it was not supplied by that source. An explicit null means it was cleared.
const hasField = (record, field) => Object.hasOwn(record, field);
const equal = (first, second) => JSON.stringify(first) === JSON.stringify(second);

function direction(previous, local, shared, known) {
  if (equal(local, shared)) return null;
  if (!known) return 'conflict';
  if (equal(local, previous)) return 'incoming';
  if (equal(shared, previous)) return 'outgoing';
  return 'conflict';
}

export function reviewManualSync(previous, local, shared, fields) {
  const entries = [];
  for (const [recordId, localRecord] of local) {
    const sharedRecord = shared.get(recordId);
    if (!sharedRecord) continue;
    const previousRecord = previous.get(recordId) ?? {};
    for (const field of fields) {
      if (!hasField(localRecord, field) || !hasField(sharedRecord, field)) continue;
      const baseKnown = hasField(previousRecord, field);
      const base = previousRecord[field];
      const current = localRecord[field];
      const remote = sharedRecord[field];
      const kind = direction(base, current, remote, baseKnown);
      if (kind) entries.push({recordId, field, baseKnown, base, local: current, shared: remote, kind});
    }
  }
  return structuredClone(entries);
}

export function planApprovedManualSync(approved, freshReview) {
  const fresh = new Map(freshReview.map(entry => [entryKey(entry), entry]));
  const incoming = [], outgoing = [], stale = [], deferred = [];
  const seen = new Set();

  for (const {entry, choice} of approved) {
    const key = entryKey(entry);
    if (seen.has(key)) throw Error('Duplicate approval for the same field');
    seen.add(key);
    if (choice === 'skip') {
      deferred.push(entry);
      continue;
    }
    const current = fresh.get(key);
    if (!current || !sameReview(entry, current)) {
      stale.push(entry);
      continue;
    }
    const useShared = choice === 'shared' && current.kind !== 'outgoing';
    const useLocal = choice === 'local' && current.kind !== 'incoming';
    if (!useShared && !useLocal) throw Error('Invalid approval for this change');
    const {recordId, field} = current;
    const destination = useShared ? incoming : outgoing;
    destination.push({recordId, field, expected: useShared ? current.local : current.shared,
      value: useShared ? current.shared : current.local});
  }
  return {incoming, outgoing, stale, deferred};
}

const entryKey = entry => JSON.stringify([entry.recordId, entry.field]);
const sameReview = (original, current) =>
  original.kind === current.kind && original.baseKnown === current.baseKnown &&
  equal(original.base, current.base) && equal(original.local, current.local) &&
  equal(original.shared, current.shared);
