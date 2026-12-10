// Shared event cycles.
//
//   event type -> event cycle -> alliance -> legion -> planner (occurrence) -> attendance records
//
// A cycle is ONE recurring battle occurrence shared by the participating alliances (for example "the
// Canyon Clash of 12 Dec 2026"). It owns no planning data. Every alliance/legion keeps its own planner
// (registrations, teams, start time, organisers, settings, messages, attendance, tasks); the planner
// only points at the cycle with plan.cycleId.
//
// Identity
//   cycle.id        stable random id, never reused, never derived from a display name
//   cycle natural key  kind + target date + ordinal. The key is what makes creation idempotent and what
//                   a database guard can enforce as unique; the ordinal supports a legitimate second
//                   occurrence of the same battle on the same day.
//   plan.cycleId    set when a planner is started inside a cycle. Planners that pre-date cycles have no
//                   cycleId and are grouped by kind + their own date, so nothing needs migrating.
//
// Stored in workspace.foundry.eventCycles, keyed by cycle id.
export const CYCLE_ORDINALS = Object.freeze([1, 2, 3]);
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const plain = value => value !== null && typeof value === 'object' && !Array.isArray(value);

export const cycleKey = (kind, date, ordinal = 1) => kind + ':' + date + ':' + ordinal;
export const validCycleDate = date => typeof date === 'string' && DATE.test(date) && new Date(date + 'T00:00:00Z').toISOString().slice(0, 10) === date;
export const newCycleId = kind => 'cycle:' + kind + ':' + globalThis.crypto.randomUUID();

export function storedCycles(storage) {
  return Object.values(storage?.eventCycles || {}).filter(cycle => plain(cycle) && typeof cycle.id === 'string' &&
    typeof cycle.kind === 'string' && validCycleDate(cycle.date));
}
export const findCycleByKey = (storage, kind, date, ordinal = 1) =>
  storedCycles(storage).filter(cycle => cycle.kind === kind && cycle.date === date && (cycle.ordinal || 1) === ordinal)
    .sort((a, b) => a.id.localeCompare(b.id))[0] || null;

// The natural key of the cycle a planner belongs to, or null for an unscheduled legacy planner.
export function planCycleKey(storage, kind, plan) {
  const stored = plan?.cycleId && storage?.eventCycles?.[plan.cycleId];
  if (stored) return cycleKey(kind, stored.date, stored.ordinal || 1);
  return validCycleDate(plan?.date) ? cycleKey(kind, plan.date, 1) : null;
}

// Create-or-open. Returns the existing cycle for the same kind/date/ordinal, so two organisers pressing
// "Start new event cycle" at the same moment end up with one cycle.
export function ensureCycle(storage, {kind, date, ordinal = 1, id}) {
  if (!validCycleDate(date) || !CYCLE_ORDINALS.includes(ordinal)) return null;
  const existing = findCycleByKey(storage, kind, date, ordinal);
  if (existing) return {cycle: existing, created: false, eventCycles: storage.eventCycles};
  const cycle = {id: typeof id === 'string' && id.startsWith('cycle:' + kind + ':') ? id : newCycleId(kind), kind, date, ordinal};
  return {cycle, created: true, eventCycles: {...storage?.eventCycles, [cycle.id]: cycle}};
}

// Concurrent creation on two devices can leave two stored cycles with one natural key after a merge.
// The lowest id wins everywhere (deterministic on every device) and planners are re-pointed.
export function dedupeEventCycles(data) {
  const cycles = data?.foundry?.eventCycles;
  if (!plain(cycles)) return {data, merged: []};
  const winners = new Map(), remap = new Map();
  for (const cycle of Object.values(cycles).filter(plain).sort((a, b) => String(a.id).localeCompare(String(b.id)))) {
    const key = cycleKey(cycle.kind, cycle.date, cycle.ordinal || 1);
    if (winners.has(key)) remap.set(cycle.id, winners.get(key)); else winners.set(key, cycle.id);
  }
  if (!remap.size) return {data, merged: []};
  const eventCycles = Object.fromEntries(Object.entries(cycles).filter(([id]) => !remap.has(id)));
  const point = plan => plan && remap.has(plan.cycleId) ? {...plan, cycleId: remap.get(plan.cycleId)} : plan;
  const eventPlans = Object.fromEntries(Object.entries(data.foundry.eventPlans || {}).map(([key, plan]) => [key, point(plan)]));
  const eventArchives = Object.fromEntries(Object.entries(data.foundry.eventArchives || {}).map(([key, entry]) => [key, entry?.plan ? {...entry, plan: point(entry.plan)} : entry]));
  return {data: {...data, foundry: {...data.foundry, eventCycles, eventPlans, eventArchives}}, merged: [...remap].map(([from, to]) => ({from, to}))};
}

// Server-side integrity rules (also mirrored by the database guard migration).
export function validateEventCycles(foundry) {
  const cycles = foundry?.eventCycles;
  if (cycles != null && !plain(cycles)) throw Error('Invalid event cycles.');
  const keys = new Set();
  for (const [id, cycle] of Object.entries(cycles || {})) {
    if (!plain(cycle) || cycle.id !== id || typeof cycle.kind !== 'string' || !id.startsWith('cycle:' + cycle.kind + ':') ||
      !validCycleDate(cycle.date) || !CYCLE_ORDINALS.includes(cycle.ordinal || 1)) throw Error('Invalid event cycle.');
    const key = cycleKey(cycle.kind, cycle.date, cycle.ordinal || 1);
    if (keys.has(key)) throw Error('Duplicate event cycle.');
    keys.add(key);
  }
  const seen = new Set();
  const check = (plan, slot, current) => {
    if (!plan || plan.cycleId == null) return;
    const cycle = cycles?.[plan.cycleId];
    if (!cycle || slot[0] !== cycle.kind) throw Error('Event plan refers to an unknown cycle.');
    const identity = plan.cycleId + '|' + slot[1] + '|' + slot[2];
    if (seen.has(identity)) throw Error('Duplicate planner in event cycle.');
    seen.add(identity);
  };
  for (const [key, plan] of Object.entries(foundry?.eventPlans || {})) check(plan, JSON.parse(key), true);
  // A discarded draft never took place, so a reset may re-open the same slot inside the same cycle.
  for (const entry of Object.values(foundry?.eventArchives || {})) if (entry && !entry.discarded) check(entry.plan, [entry.kind, entry.alliance, entry.legion], false);
}
