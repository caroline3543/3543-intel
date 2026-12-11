// Foundry V4 battle plan: pure generation of per-audience instructions from plan data. It never invents duties:
// every line comes from stored assignments, strategy, handover choices or roles. Unknown decisions are listed for the
// organiser instead of being filled in.
import {resolveStrategy, ownership} from './strategy.js';
import {BUILDING_BY_ID, PHASES} from './buildings.js';
import {teamDefs} from '../teamPlanning.js';
import {FOUNDRY_DEFAULT_INSTRUCTIONS, FOUNDRY_POSITIONS} from '../../../roster-site/src/foundry/foundryShare.js';

export const AUDIENCES = Object.freeze({all:'All players', team:'Team', leader:'Leaders', floater:'Floaters', organiser:'Organiser only'});
export const MESSAGE_SOFT_LIMIT = 400;   // characters per chat message we aim for; longer messages are split by section

const hash = text => { let h = 2166136261; for (const ch of String(text)) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619) >>> 0; } return h.toString(36); };
const nameOfBuilding = id => BUILDING_BY_ID[id]?.name || id;
const list = items => items.join(', ');

const isRegistered = (plan, id) => !plan.registrations || plan.registrations[id] === 'join';
function context(plan) {
  const v4 = plan.v4 || {}, count = plan.teamCount || 4;
  const resolved = resolveStrategy(v4.strategy, count);
  const defs = teamDefs(plan).filter(def => resolved.teams.includes(def.id));
  const members = Object.fromEntries(resolved.teams.map(team => [team, Object.keys(plan.teams || {}).filter(id => plan.teams[id] === team && isRegistered(plan, id)).sort()]));
  return {v4, resolved, defs, members};
}

// A fingerprint of everything the generated text depends on (ids and decisions, not display names).
export function basisOf(plan = {}) {
  const {v4, resolved, defs, members} = context(plan);
  return hash(JSON.stringify({s:v4.strategy || null, d:defs.map(d => [d.id, d.name]), m:members, a:plan.assignments || {}, l:plan.teamLeaders || {}, r:v4.roles || {}, t:[plan.date || '', plan.time || ''], i:plan.shareInstructions || '', c:resolved.teams}));
}

/** Messages in the order players need them: everyone, each team, leaders, floaters, after 15 minutes, organiser. */
export function generateMessages(plan = {}, {names = {}, startLabel = ''} = {}) {
  const {v4, resolved, defs, members} = context(plan);
  const nm = id => names[id] || id;
  const teamName = team => defs.find(d => d.id === team)?.name || team;
  const open = ownership(resolved, 'opening'), main = ownership(resolved, 'main');
  const assignments = plan.assignments || {};
  const out = [];
  const push = (key, audience, title, lines, extra = {}) => out.push({key, audience, title, text:lines.filter(Boolean).join('\n'), ...extra});

  // 1 everyone: when and who holds what
  push('all-opening', 'all', 'Everyone · opening', [
    'Foundry' + (startLabel ? ' · ' + startLabel : ''),
    'Opening buildings (open 3 minutes in)',
    ...resolved.teams.filter(t => open[t].length).map(t => teamName(t) + ': ' + list(open[t].map(nameOfBuilding))),
  ]);

  // 2 each team: its buildings and the players on them
  for (const team of resolved.teams) {
    const buildings = open[team];
    const people = members[team];
    if (!people.length && !buildings.length) continue;
    const lines = [teamName(team) + (FOUNDRY_POSITIONS[team] ? ' · ' + FOUNDRY_POSITIONS[team] : '') + ' · opening'];
    for (const b of buildings) {
      const who = people.filter(id => assignments[id] === nameOfBuilding(b));
      lines.push(nameOfBuilding(b) + ': ' + (who.length ? list(who.map(nm)) : 'no one assigned'));
    }
    const loose = people.filter(id => !buildings.some(b => assignments[id] === nameOfBuilding(b)));
    if (loose.length) lines.push((buildings.length ? 'Not on a building: ' : 'Players: ') + list(loose.map(nm)));
    push('team-' + team, 'team', teamName(team), lines, {team});
  }

  // 3 leaders
  const leaderLines = resolved.teams.filter(t => (plan.teamLeaders || {})[t]).map(t => teamName(t) + ': ' + nm(plan.teamLeaders[t]) + (open[t].length ? ' · ' + list(open[t].map(nameOfBuilding)) : ''));
  if (leaderLines.length) push('leaders', 'leader', 'Leaders', ['Leaders', ...leaderLines]);

  // 4 floaters: only players the organiser marked as floaters
  const roles = v4.roles || {};
  const floaters = Object.keys(roles).filter(id => (roles[id] || []).includes('floater')).sort();
  if (floaters.length) push('floaters', 'floater', 'Floaters', ['Floaters', list(floaters.map(nm))]);

  // 5 after 15 minutes: only what the strategy states
  const changed = resolved.teams.filter(t => main[t].join() !== open[t].join());
  const mainLines = ['After 15 minutes (new buildings open at 15:00)', ...resolved.teams.filter(t => main[t].length).map(t => teamName(t) + ': ' + list(main[t].map(nameOfBuilding)))];
  const h = resolved.handover;
  if (h?.mode === 'transfer' && h.to) mainLines.push('Boiler Room goes to ' + teamName(h.to) + '.');
  if (h?.mode === 'defenders') mainLines.push(teamName(resolved.gathering.team || '') + ' leaves ' + (resolved.handoverNotes.defenders || 1) + ' defender' + ((resolved.handoverNotes.defenders || 1) === 1 ? '' : 's') + ' at Boiler Room.');
  if (h?.mode === 'abandon') mainLines.push('Boiler Room is not part of the main battle plan.');
  if (changed.length || mainLines.length > 2) push('all-main', 'all', 'Everyone · after 15 min', mainLines);

  // 6 the alliance's standing instruction line (existing approved default, editable per event)
  push('instructions', 'all', 'Everyone · instructions', ['Instructions', plan.shareInstructions || FOUNDRY_DEFAULT_INSTRUCTIONS]);

  // 7 organiser only: decisions still open. Never copied with "copy all".
  const unassigned = Object.keys(plan.teams || {}).filter(id => plan.teams[id] && isRegistered(plan, id) && open[plan.teams[id]]?.length && !open[plan.teams[id]].some(b => assignments[id] === nameOfBuilding(b))).sort();
  const todo = [];
  if (h?.mode === 'decide' && resolved.gathering.team) todo.push('Boiler Room handover is not decided.');
  if (unassigned.length) todo.push('No building yet: ' + list(unassigned.map(nm)));
  for (const w of resolved.warnings.filter(w => w.level !== 'info')) todo.push(w.problem);
  push('organiser', 'organiser', 'Organiser notes', todo.length ? ['Not for players', ...todo] : ['Not for players', 'Nothing open.'], {private:true});
  return out;
}

/** Applies stored edits. An edit is stale when the plan it was written against has since changed. */
export function mergeMessages(plan, generated) {
  const stored = plan.v4?.battle?.messages || {}, basis = basisOf(plan);
  return generated.map(message => {
    const edit = stored[message.key];
    if (!edit?.edited) return {...message, edited:false, stale:false, generated:message.text};
    return {...message, generated:message.text, text:edit.text, edited:true, stale:edit.basedOn !== basis};
  });
}

export const staleCount = plan => Object.values(plan.v4?.battle?.messages || {}).filter(m => m.edited && m.basedOn !== basisOf(plan)).length;

/** Split one message at line breaks so each part stays under the limit. Never cuts a line in half. */
export function splitMessage(text, limit = MESSAGE_SOFT_LIMIT) {
  const parts = []; let current = '';
  for (const line of String(text).split('\n')) {
    const next = current ? current + '\n' + line : line;
    if ([...next].length > limit && current) { parts.push(current); current = line; } else current = next;
  }
  if (current) parts.push(current);
  return parts;
}

/** What "copy all" sends: everything players should see, never the organiser notes. */
export const copyAllText = messages => messages.filter(m => !m.private).map(m => m.text).join('\n\n');
export const stats = text => ({characters:[...String(text)].length, lines:String(text).split('\n').length});
