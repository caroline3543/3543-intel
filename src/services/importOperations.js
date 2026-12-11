// Idempotent import operations: the host-facing half. The operation id and receipt are applied inside
// updateEventPlanner (see applyImportOperation there) so every host gets them; this module reports what happened
// and answers "where does this import stand in this copy of the workspace?".
import {importReceipt,plannerSlot,updateEventPlanner} from './eventPlanner.js';
import {plannerSlotWithPower} from './eventPower.js';

export {importReceipt,IMPORT_RECEIPT_LIMIT} from './eventPlanner.js';

const OPERATION_ID = /^[A-Za-z0-9-]{8,64}$/;
export const validOperationId = id => typeof id === 'string' && OPERATION_ID.test(id);

export function newOperationId(random = globalThis.crypto) {
  if (random?.randomUUID) return random.randomUUID();
  const bytes = new Uint8Array(16);
  random?.getRandomValues?.(bytes);
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('') || 'op-' + Date.now().toString(36);
}

// Applies an import exactly once. Returns the (possibly unchanged) workspace and why.
//   applied    - the import and its receipt were written
//   duplicate  - this operation was already applied; nothing was changed
//   rejected   - the roster or event changed in a way that makes the import unsafe; nothing was changed
export function applyImportOperation(workspace, action, now = Date.now()) {
  const id = action?.operationId;
  if (!validOperationId(id)) return {status: 'rejected', reason: 'invalid-operation', workspace};
  if (importReceipt(workspace, id)) return {status: 'duplicate', workspace};
  const slot = plannerSlot(workspace?.foundry, action.kind, action.alliance, action.legion);
  if (action.expectedOccurrenceId && slot.occurrenceId !== action.expectedOccurrenceId) return {status: 'rejected', reason: 'event-changed', workspace};
  const next = updateEventPlanner(workspace, action, now);
  return next === workspace ? {status: 'rejected', reason: 'roster-changed', workspace} : {status: 'applied', workspace: next};
}

// Where an import stands in a given workspace copy (device copy or the shared snapshot).
//   applied - receipt present, or (for imports started before receipts existed) every submitted value is present
//   absent  - neither
// Profile "last known" fields are deliberately not consulted: later events overwrite them.
export function inspectImportOperation(workspace, action) {
  if (validOperationId(action?.operationId) && importReceipt(workspace, action.operationId)) return {state: 'applied', evidence: 'receipt'};
  const slot = plannerSlotWithPower(workspace?.foundry, action?.kind, action?.alliance, action?.legion);
  if (!action || slot.occurrenceId !== action.expectedOccurrenceId) return {state: 'absent', evidence: null};
  const powers = action.powers ?? [], roles = action.roleChanges ?? [];
  if (!powers.length && !roles.length) return {state: 'absent', evidence: null};
  const powersMatch = powers.every(row => slot.powerByPlayer?.[row.id] === row.value);
  const rolesMatch = roles.every(row => (slot.registrations?.[row.id] || '') === row.role &&
    (!row.moveFrom || !plannerSlot(workspace.foundry, action.kind, row.moveFrom.alliance, row.moveFrom.legion).registrations?.[row.id]));
  return powersMatch && rolesMatch ? {state: 'applied', evidence: 'values'} : {state: 'absent', evidence: null};
}
