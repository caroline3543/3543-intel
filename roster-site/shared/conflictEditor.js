import {conflictLabel} from './workspace.js';

// Names the organiser behind the shared version of a conflict, only when the shared data records it.
// A plan carries attribution.lastEditedBy; when both organisers changed the same plan, that attribution
// shows up as part of the conflict. If it is not there the caller keeps the neutral wording ("Their value").
const nameOf = value => {
  const name = typeof value === 'string' ? value : value?.name ?? value?.lastEditedBy?.name;
  return typeof name === 'string' && name.trim() ? name.trim() : null;
};
const planPath = path => path[0] === 'foundry' && path[1] === 'eventPlans' && path.length >= 3 ? path.slice(0, 3).join('/') : null;

export function sharedEditors(conflicts = []) {
  const byPlan = new Map();
  for (const conflict of conflicts) {
    const plan = planPath(conflict.path || []);
    const at = (conflict.path || []).indexOf('attribution');
    if (!plan || at < 0) continue;
    const rest = conflict.path.slice(at + 1);
    const name = rest.length === 0 ? nameOf(conflict.shared?.lastEditedBy)
      : rest[0] === 'lastEditedBy' ? nameOf(rest.length === 1 ? conflict.shared : rest[1] === 'name' ? conflict.shared : null) : null;
    if (name) byPlan.set(plan, name);
  }
  return byPlan;
}

// Name for one conflict, or null for neutral wording.
export const conflictEditorName = (conflict, editors) => editors.get(planPath(conflict.path || [])) || null;

// One name for "Keep …" when every named conflict agrees, otherwise null.
export function singleEditor(conflicts = [], editors = sharedEditors(conflicts)) {
  const names = new Set(conflicts.map(conflict => conflictEditorName(conflict, editors)));
  return names.size === 1 && !names.has(null) ? [...names][0] : null;
}

// Plain-language heading for a conflict. Event plan paths become "Canyon Clash · HOT · Legion 1 · Troop power · Ann";
// every other path keeps the existing label. UI only: workspace.js is mirrored into the Edge Function and is untouched.
const PLAN_FIELDS = {registrations:'Registration', registeredUnder:'Registration', teams:'Teams', assignments:'Buildings', teamCount:'Number of teams',
  teamNames:'Team names', teamLocks:'Locked players', manualTeams:'Manual team changes', teamLeaders:'Team leaders', powerByPlayer:'Troop power',
  review:'Players to review', date:'Battle time', time:'Battle time', attribution:'Organiser record', imports:'Imports', shareInstructions:'Sharing instructions'};
export function describeConflict(conflict, data = {}) {
  const path = conflict.path || [];
  if (!(path[0] === 'foundry' && path[1] === 'eventPlans' && path.length >= 3)) return conflictLabel(conflict, data);
  let slot = null;
  try { slot = JSON.parse(path[2]); } catch { /* keep the generic heading */ }
  const kind = {canyon:'Canyon Clash', foundry:'Foundry'}[slot?.[0]] || 'Event plan';
  const head = Array.isArray(slot) ? [kind, slot[1], 'Legion ' + slot[2]].join(' · ') : kind;
  const player = path[4] && ['powerByPlayer', 'registrations', 'teams', 'assignments'].includes(path[3])
    ? data.players?.find(item => item.id === path[4])?.username || null : null;
  return head + ' · ' + (PLAN_FIELDS[path[3]] || 'Plan') + (player ? ' · ' + player : '');
}
