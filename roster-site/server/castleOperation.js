import {applyRallyPlan,validRallyPlan} from './castleRallyOperation.js';
import {castleBoard, castleMark, castleMember, castleRecords, castleTroops, CASTLE_STATUSES, CASTLE_VOICE, castleReadiness, validCastleWindow} from '../../src/services/castleJoiners.js';

const id = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function validChange(change) {
  return change && typeof change.player === 'string' && change.player.length > 0 && change.player.length <= 128 &&
    (change.expected === null || (typeof change.expected === 'string' && id.test(change.expected))) &&
    CASTLE_STATUSES.includes(change.status) && typeof change.fullBattle === 'boolean' && CASTLE_VOICE.includes(change.voice) &&
    (change.window === null || validCastleWindow(change.window)) &&
    (!(change.fullBattle || change.window) || change.status === 'available') && !(change.fullBattle && change.window) &&
    Object.keys(change).length === 6;
}

export function validCastleOperation(input) {
  if (!input || typeof input.operation !== 'string' || !id.test(input.operation) || !(input.battle === 'initial' || (typeof input.battle === 'string' && id.test(input.battle)))) return false;
  if (input.type === 'start') return Object.keys(input).length === 3;
  if (input.type === 'rally') return Object.keys(input).length===5 && (input.expected===null || (typeof input.expected==='string'&&id.test(input.expected))) && validRallyPlan(input.plan);
  if (input.type === 'batch') {
    return Object.keys(input).length === 4 && Array.isArray(input.changes) && input.changes.length > 0 &&
      input.changes.length <= 2000 && input.changes.every(validChange) &&
      new Set(input.changes.map(change=>change.player)).size === input.changes.length;
  }
  return input.type === 'set' && Object.keys(input).length === 6 &&
    typeof input.player === 'string' && input.player.length > 0 && input.player.length <= 128 &&
    CASTLE_STATUSES.includes(input.status) && (input.expected === null || (typeof input.expected === 'string' && id.test(input.expected)));
}

export function applyCastleOperation(data,input,actor,at) {
  const board = castleBoard(data);
  if (input.type === 'start' && board.active === input.operation) return {board, unchanged:true};
  if (board.active !== input.battle) return {board,error:'A new Castle Battle has started. Check the current list.'};
  if (input.type === 'start') return {board:{active:input.operation,battles:{
    ...board.battles,[input.operation]:{startedAt:at,startedBy:actor,records:{}},
  }}};

  if(input.type==='rally') return applyRallyPlan(board,board.battles[board.active]??{startedAt:at,startedBy:actor,records:{}},input,data.players);
  const records = castleRecords(board);
  const changes = input.type === 'batch' ? input.changes : [input];
  const roster = new Map(data.players.map(player=>[player.id,player]));
  const updates = [];
  for (const change of changes) {
    const previous = castleMark(records,change.player);
    if (previous?.operation === input.operation) continue;
    if ((previous?.operation ?? null) !== change.expected)
      return {board,error:'Availability changed on another device. Check the latest list and try again.'};
    const player = roster.get(change.player);
    if (!castleMember(player) || !castleTroops(player).some(Boolean))
      return {board,error:'A selected player is no longer an eligible alliance joiner.'};
    const readiness = input.type === 'set' ? {
      ...castleReadiness(previous), status:change.status,
      ...(change.status !== 'available' ? {fullBattle:false,window:null} : {}),
    } : castleReadiness(change);
    const fields = input.type === 'set' && previous?.voice === undefined ? {status:readiness.status} : readiness;
    updates.push([change.player,{...fields,operation:input.operation,updatedAt:at,updatedBy:actor}]);
  }
  if (!updates.length) return {board,unchanged:true};
  const battle = board.battles[board.active] ?? {startedAt:at,startedBy:actor};
  return {board:{...board,battles:{...board.battles,[board.active]:{...battle,records:{
    ...records,...Object.fromEntries(updates),
  }}}}};
}

function activeBoard(board) {
  return {active:board.active,battles:Object.hasOwn(board.battles,board.active) ? {[board.active]:board.battles[board.active]} : {}};
}

export async function commitCastleOperation(input,actor,read,commit) {
  if (!validCastleOperation(input)) return {status:400,error:'Invalid availability change.'};
  const at = new Date().toISOString();
  let snapshot = await read();
  for (let attempt=0;attempt<4;attempt++) {
    if (!Number.isSafeInteger(snapshot?.revision) || !Array.isArray(snapshot?.data?.players))
      throw Error('Shared roster unavailable.');
    const result = applyCastleOperation(snapshot.data,input,actor,at);
    if (result.error || result.unchanged) return {
      status:result.error ? 409 : 200, revision:snapshot.revision, board:activeBoard(result.board), ...(result.error ? {error:result.error} : {}),
    };
    const data = {...snapshot.data,settings:{...snapshot.data.settings,castleAvailability:result.board}};
    const saved = await commit(snapshot.revision,data);
    if (saved.conflict) {snapshot=saved.data ? saved : await read();continue;}
    if (saved.revision !== snapshot.revision+1) throw Error('Availability could not be confirmed.');
    return {status:200,revision:saved.revision,board:activeBoard(result.board)};
  }
  return {status:503,error:'Shared availability is busy. Retry the same change.'};
}
