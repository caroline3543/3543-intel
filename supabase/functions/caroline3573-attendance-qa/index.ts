import {createClient} from 'https://esm.sh/@supabase/supabase-js@2';

const workspaceId = '3573-qa-event-reliability';
const respond = (body: unknown, status = 200) => Response.json(body, {status, headers: {'Cache-Control': 'no-store'}});
const digestHex = async (token: string) => Array.from(
  new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))),
  byte => byte.toString(16).padStart(2, '0'),
).join('');

Deno.serve(async request => {
  if (request.method !== 'POST') return respond({error: 'Method not allowed'}, 405);
  const expected = Deno.env.get('CAROLINE3573_ATTENDANCE_QA_TOKEN_HASH');
  const token = request.headers.get('x-caroline-site-key') || '';
  if (!expected || token.length < 32 || await digestHex(token) !== expected) return respond({error: 'QA site access required'}, 401);
  try {
    const input = await request.json();
    if (input.role !== 'leader' || input.workspaceId !== '3573-leaders') return respond({error: 'Leader access required'}, 403);
    const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const rows = () => db.from('caroline_3573_attendance_qa_workspace');
    const {data: row, error} = await rows().select('data,revision,updated_at').eq('id', workspaceId).single();
    if (error || !row.data) return respond({error: 'QA workspace is unavailable'}, 503);
    const {data, revision} = row;
    if (input.action === 'read') return respond(input.since === revision
      ? {unchanged: true, revision, updatedAt: row.updated_at}
      : {data, revision, updatedAt: row.updated_at, role: 'leader'});

    if (input.action === 'commit') {
      if (input.revision !== revision) return respond({conflict: true, data, revision, updatedAt: row.updated_at}, 409);
      const next = input.data;
      const ids = new Set(data.players.map(player => player.id));
      if (!Array.isArray(next?.players) || next.players.length !== ids.size ||
          new Set(next.players.map(player => player.id)).size !== ids.size ||
          !next.players.every(player => ids.has(player.id) && /^QA /.test(player.username))) {
        return respond({error: 'Only the existing synthetic QA players can be saved'}, 400);
      }
      const updatedAt = new Date().toISOString();
      const saved = await rows().update({data: next, revision: revision + 1, updated_at: updatedAt, updated_by: input.actor})
        .eq('id', workspaceId).eq('revision', revision).select('revision').maybeSingle();
      if (saved.error) throw saved.error;
      if (!saved.data) {
        const fresh = await rows().select('data,revision,updated_at').eq('id', workspaceId).single();
        if (fresh.error) throw fresh.error;
        return respond({conflict: true, data:fresh.data.data, revision:fresh.data.revision, updatedAt:fresh.data.updated_at},409);
      }
      return respond({data: next, revision:saved.data.revision, updatedAt});
    }

    const {slot, occurrence, operation, bulk} = input;
    const plans = data.foundry?.eventPlans || {};
    const operations = data.foundry?.attendanceOperations || {};
    if (input.action === 'attendance-snapshot') {
      const players = data.players.filter(player => player.plannerAttendance?.[occurrence]).map(player => ({
        id: player.id, plannerAttendance: {[occurrence]: player.plannerAttendance[occurrence]},
      }));
      const attendanceOperations = Object.fromEntries([operation, bulk].filter(id => id && Object.hasOwn(operations, id)).map(id => [id, operations[id]]));
      return respond({revision, data: {players, foundry: {
        eventPlans: Object.hasOwn(plans, slot) ? {[slot]: plans[slot]} : {}, attendanceOperations,
      }}});
    }
    if (input.action !== 'attendance-commit') return respond({error: 'Only QA attendance edits can be saved'}, 400);
    if (input.revision !== revision) return respond({conflict: true}, 409);
    const {records, receipt} = input;
    if (!records || !receipt || Object.hasOwn(operations, operation) || receipt.occurrenceId !== occurrence ||
      receipt.actor !== input.actor || receipt.changed !== Object.keys(records).length) return respond({error: 'Invalid QA attendance patch'}, 400);

    let changed = 0;
    const players = data.players.map(player => {
      if (!Object.hasOwn(records, player.id) || !player.plannerAttendance?.[occurrence] || records[player.id].attendanceEdit !== operation) return player;
      changed++;
      return {...player, plannerAttendance: {...player.plannerAttendance, [occurrence]: records[player.id]}};
    });
    if (changed !== receipt.changed) return respond({error: 'QA attendance roster changed'}, 409);
    const next = {...data, players, foundry: {...data.foundry, attendanceOperations: {...operations, [operation]: receipt}}};
    const saved = await rows().update({data: next, revision: revision + 1, updated_at: receipt.at, updated_by: input.actor})
      .eq('id', workspaceId).eq('revision', revision).select('revision').maybeSingle();
    if (saved.error) throw saved.error;
    return saved.data ? respond({revision: saved.data.revision, receipt}) : respond({conflict: true}, 409);
  } catch {
    return respond({error: 'QA attendance storage is unavailable'}, 503);
  }
});
