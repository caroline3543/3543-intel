import {castleBoard, castleMark, castleMember, castleRecords, castleTroops, CASTLE_STATUSES} from '../../src/services/castleJoiners.js';

const id = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function validCastleOperation(input) {
  if (!input || typeof input.operation !== 'string' || !id.test(input.operation) || !(input.battle === 'initial' || (typeof input.battle === 'string' && id.test(input.battle)))) return false;
  if (input.type === 'start') return Object.keys(input).length === 3;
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

  const records = castleRecords(board);
  const previous = castleMark(records,input.player);
  if (previous?.operation === input.operation) return {board,unchanged:true};
  if ((previous?.operation ?? null) !== input.expected)
    return {board,error:'Availability changed on another device. Check the latest status and try again.'};
  const player = data.players.find(row => row.id === input.player);
  if (!castleMember(player) || !castleTroops(player).some(Boolean))
    return {board,error:'This player is no longer an eligible alliance joiner.'};
  const battle = board.battles[board.active] ?? {startedAt:at,startedBy:actor};
  return {board:{...board,battles:{...board.battles,[board.active]:{...battle,records:{
    ...records,[input.player]:{status:input.status,operation:input.operation,updatedAt:at,updatedBy:actor},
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
