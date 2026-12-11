// Exception-based summary of what an import will change, calculated from the pending changes themselves.
// Consequential categories come first; routine first-time records are last and stay collapsed.
import {plannerSlot} from '../../../src/services/eventPlanner.js';

export const CATEGORY_ORDER = ['conflicts', 'teams', 'registrations', 'updated', 'new', 'unresolved', 'excluded'];

// preview: {action, changes} from prepareScreenshotImport
// excluded: [{id, name}] players the organiser set aside; unresolved: number of identities still open.
export function summariseImport(preview, {storage, kind, alliance, legion, excluded = [], unresolved = 0}) {
  const target = plannerSlot(storage, kind, alliance, legion);
  const roleChanges = new Map((preview.action.roleChanges ?? []).map(change => [change.id, change]));
  const rows = {conflicts: [], teams: [], registrations: [], updated: [], new: []};

  for (const change of preview.changes) {
    if (change.after) {
      const role = roleChanges.get(change.id);
      const move = role?.moveFrom;
      const row = {id: change.id, name: change.name, before: change.before, after: change.after, destructive: Boolean(change.destructive)};
      rows.registrations.push(row);
      if (move) rows.conflicts.push({...row, from: move});
      // Anyone leaving the combatant list (or the legion) loses their team and position.
      const sourceSlot = move ? plannerSlot(storage, kind, move.alliance, move.legion) : target;
      const team = sourceSlot.teams?.[change.id];
      if (team && role?.role !== 'join') rows.teams.push({...row, team, from: move ?? null});
      else if (team && move) rows.teams.push({...row, team, from: move});
    } else if (change.previousPower != null) {
      rows.updated.push({id: change.id, name: change.name, before: change.previousPower, after: change.power});
    } else {
      rows.new.push({id: change.id, name: change.name, after: change.power});
    }
  }

  const byName = (a, b) => a.name.localeCompare(b.name);
  for (const list of Object.values(rows)) list.sort(byName);
  const categories = [
    {id: 'conflicts', label: 'Cross-legion conflicts', rows: rows.conflicts, attention: true},
    {id: 'teams', label: 'Changes affecting team allocations', rows: rows.teams, attention: true},
    {id: 'registrations', label: 'Registration changes', rows: rows.registrations, attention: rows.registrations.some(row => row.destructive)},
    {id: 'updated', label: 'Updated troop power', rows: rows.updated, attention: false},
    {id: 'new', label: 'New troop power records', rows: rows.new, attention: false},
    {id: 'unresolved', label: 'Unresolved identities', rows: [], count: unresolved, attention: true},
    {id: 'excluded', label: 'Excluded players', rows: excluded, attention: false},
  ].map(category => ({...category, count: category.count ?? category.rows.length}));
  return {categories: categories.filter(category => category.count > 0), all: categories};
}
