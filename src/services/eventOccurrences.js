// Event-instance identity for shared-workspace merges.
//
// The generic three-way merge combines two copies field by field. That is wrong for a planner slot whose
// CURRENT event instance was replaced (reset, archived, new event) on one side: a stale device's edits to
// the old instance would be grafted into the new, clean one, and an older copy restored from a device
// backup, portable import or recovery would silently resurrect the old instance. This resolves every slot
// by instance identity (occurrenceId) first, and treats an instance that the other copy has archived or
// moved on from as superseded: its planning edits are not carried into the newer instance.
import {planCycleKey} from './eventCycles.js';
const plain = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const same = (left, right) => JSON.stringify(left) === JSON.stringify(right);

export function reconcileEventOccurrences(base, mine, shared, merged) {
  const plans = data => data?.foundry?.eventPlans || {};
  const archives = data => data?.foundry?.eventArchives || {};
  const conflicts = [], superseded = [], resolved = new Set();
  const data = merged;
  const keys = new Set([...Object.keys(plans(mine)), ...Object.keys(plans(shared))]);
  for (const key of keys) {
    const local = plans(mine)[key], remote = plans(shared)[key], origin = plans(base)[key];
    if (!plain(local) || !plain(remote) || local.occurrenceId === remote.occurrenceId) continue;
    const mineOld = Boolean(archives(shared)[local.occurrenceId]) || (origin !== undefined && local.occurrenceId === origin.occurrenceId);
    const sharedOld = Boolean(archives(mine)[remote.occurrenceId]) || (origin !== undefined && remote.occurrenceId === origin.occurrenceId);
    // Two organisers started the same cycle for this alliance and legion at the same moment: both new
    // instances are untouched drafts of one cycle, so there is nothing to conflict. Every device keeps the
    // lowest occurrence id, which leaves exactly one planner.
    const clean = plan => !plan.date && !plan.time && !Object.keys(plan.registrations || {}).length && !Object.keys(plan.teams || {}).length;
    const kind = JSON.parse(key)[0];
    const sameCycle = local.cycleId && remote.cycleId && planCycleKey(data.foundry, kind, local) === planCycleKey(data.foundry, kind, remote);
    if (mineOld === sharedOld && sameCycle && clean(local) && clean(remote)) {
      resolved.add(key);
      data.foundry = {...data.foundry, eventPlans:{...data.foundry.eventPlans, [key]:structuredClone(local.occurrenceId < remote.occurrenceId ? local : remote)}};
      continue;
    }
    if (mineOld === sharedOld) {
      // Two different new instances for one slot: a real conflict. Keep this device's copy until it is resolved.
      resolved.add(key);
      conflicts.push({path:['foundry', 'eventPlans', key], base:origin, mine:local, shared:remote});
      data.foundry.eventPlans[key] = structuredClone(local);
      continue;
    }
    const winner = mineOld ? remote : local, loser = mineOld ? local : remote;
    resolved.add(key);
    data.foundry = {...data.foundry, eventPlans:{...data.foundry.eventPlans, [key]:structuredClone(winner)}};
    if (mineOld) superseded.push({key, occurrenceId:loser.occurrenceId, edited:!same(loser, origin)});
  }
  // An instance that was discarded before it started has no attendance to preserve: never let a stale
  // copy re-introduce its unresolved placeholders.
  const discarded = Object.entries(archives(data)).filter(([, entry]) => entry?.discarded).map(([id]) => id);
  if (discarded.length && Array.isArray(data.players)) {
    data.players = data.players.map(player => {
      const stale = discarded.filter(id => player.plannerAttendance?.[id] && !player.plannerAttendance[id].result);
      if (!stale.length) return player;
      const next = {...player.plannerAttendance};
      for (const id of stale) delete next[id];
      return {...player, plannerAttendance:next};
    });
  }
  return {data, conflicts, superseded, resolved};
}

// An archived instance is history. It can never be the current plan of its slot again.
export function archivedOccurrenceIds(data) {
  return new Set(Object.keys(data?.foundry?.eventArchives || {}));
}
