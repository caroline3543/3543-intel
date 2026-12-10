import {applyAttendanceOperation} from '../../src/services/eventAttendance.js';
import {EVENT_NAMES,plannerKey} from '../../src/services/eventPlanner.js';

const uuid = value => typeof value === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);
export function validateAttendanceOperation(input) {
  const {kind, alliance, legion, occurrenceId, operationId, type} = input || {};
  if (!Object.hasOwn(EVENT_NAMES, kind) || typeof alliance !== 'string' || !alliance || alliance.length > 100 ||
      ![1, 2].includes(legion) || typeof occurrenceId !== 'string' || occurrenceId.length > 250 || !uuid(operationId) ||
      !['bulk', 'undo', 'individual', 'correct'].includes(type)) throw Error('Invalid attendance request.');
  if (type === 'bulk' && (!Array.isArray(input.playerIds) || input.playerIds.length > 50 ||
      input.playerIds.some(id => typeof id !== 'string'))) throw Error('Invalid attendance roster.');
  if (type === 'undo' && !uuid(input.bulkId)) throw Error('Invalid attendance confirmation.');
  if (type === 'individual' && (typeof input.playerId !== 'string' || typeof input.expectedEdit !== 'string' ||
      (input.result !== undefined && !['', 'attended', 'no-show', 'excused'].includes(input.result)) ||
      (input.calledUp !== undefined && typeof input.calledUp !== 'boolean') ||
      (input.clearResult !== undefined && typeof input.clearResult !== 'boolean'))) throw Error('Invalid attendance edit.');
  if (type === 'correct' && (typeof input.playerId !== 'string' || typeof input.expectedEdit !== 'string' ||
      !['attended', 'no-show', 'excused', ''].includes(input.result) || typeof input.reason !== 'string' ||
      input.reason.trim().length < 8 || input.reason.length > 500)) throw Error('Invalid attendance correction.');
  return input;
}

export async function commitAttendance(input, actor, read, commit, organiserIdentity=null) {
  const action = validateAttendanceOperation(input);
  const {kind, alliance, legion, occurrenceId, operationId, bulkId} = action;
  const slot = plannerKey(kind, alliance, legion);
  if (occurrenceId !== slot && !occurrenceId.startsWith(slot + ':')) throw Error('Invalid attendance occurrence.');
  const scope = {slot, occurrence:occurrenceId, operation:operationId, bulk:bulkId};
  for (let attempt = 0; attempt < 4; attempt++) {
    const snapshot = await read(scope);
    if (!snapshot?.data || !Number.isSafeInteger(snapshot.revision)) throw Error('Open the shared workspace before recording attendance.');
    const {workspace, changed} = applyAttendanceOperation(snapshot.data, action, actor, Date.now(), organiserIdentity);
    if (workspace === snapshot.data) return {changed, revision:snapshot.revision};
    const records = Object.fromEntries(workspace.players.flatMap(player => {
      const record = player.plannerAttendance[occurrenceId];
      return record.attendanceEdit === operationId ? [[player.id, record]] : [];
    }));
    const receipt = {...workspace.foundry.attendanceOperations[operationId],...(organiserIdentity?.name?{organiser:{name:organiserIdentity.name,playerId:organiserIdentity.playerId||null}}:{})};
    const result = await commit({...scope,revision:snapshot.revision,records,receipt});
    if (result.conflict) continue;
    if (!Number.isSafeInteger(result.revision) || result.revision <= snapshot.revision ||
        result.receipt?.changed !== changed || result.receipt?.actor !== actor ||
        result.receipt?.occurrenceId !== occurrenceId) throw Error('Attendance save could not be verified.');
    return {changed, revision:result.revision, patch:{occurrenceId, operationId, records, receipt}};
  }
  throw Error('Attendance changed during saving. Retry after reviewing the latest roster.');
}
