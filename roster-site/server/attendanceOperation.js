import {applyAttendanceOperation} from '../../src/services/eventAttendance.js';
import {EVENT_NAMES} from '../../src/services/eventPlanner.js';

const uuid = value => typeof value === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);
export function validateAttendanceOperation(input) {
  const {kind, alliance, legion, occurrenceId, operationId, type} = input || {};
  if (!Object.hasOwn(EVENT_NAMES, kind) || typeof alliance !== 'string' || !alliance || alliance.length > 100 ||
      ![1, 2].includes(legion) || typeof occurrenceId !== 'string' || occurrenceId.length > 250 || !uuid(operationId) ||
      !['bulk', 'undo', 'individual'].includes(type)) throw Error('Invalid attendance request.');
  if (type === 'bulk' && (!Array.isArray(input.playerIds) || input.playerIds.length > 50 ||
      input.playerIds.some(id => typeof id !== 'string'))) throw Error('Invalid attendance roster.');
  if (type === 'undo' && !uuid(input.bulkId)) throw Error('Invalid attendance confirmation.');
  if (type === 'individual' && (typeof input.playerId !== 'string' || typeof input.expectedEdit !== 'string' ||
      (input.result !== undefined && !['', 'attended', 'no-show', 'excused'].includes(input.result)) ||
      (input.calledUp !== undefined && typeof input.calledUp !== 'boolean') ||
      (input.clearResult !== undefined && typeof input.clearResult !== 'boolean'))) throw Error('Invalid attendance edit.');
  return input;
}

export async function commitAttendance(input, actor, read, commit) {
  const action = validateAttendanceOperation(input);
  let snapshot = await read();
  for (let attempt = 0; attempt < 4; attempt++) {
    const {workspace, changed} = applyAttendanceOperation(snapshot.data, action, actor);
    if (workspace === snapshot.data) return {changed, revision: snapshot.revision};
    const result = await commit(snapshot.revision, workspace);
    if (!result.conflict) {
      if (!Number.isSafeInteger(result.revision) || result.revision <= snapshot.revision ||
          result.data?.foundry?.attendanceOperations?.[action.operationId]?.changed !== changed) throw Error('Attendance save could not be verified.');
      return {changed, revision: result.revision};
    }
    snapshot = result;
  }
  throw Error('Attendance changed during saving. Retry after reviewing the latest roster.');
}
