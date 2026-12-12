// Foundry programme R15: battle instructions generated from the current structured plan. Action-first, short,
// translation-friendly sentences; exact names, times and buildings; unchanged phases combined; change-only output.
// Private relationships and assessments are never inputs to this module. Copying is not delivery.
import {BUILDING, PHASES, WORKSHOPS} from './battlefield.js';
import {battleOf, resolve, byTeam, priorityRank, holders} from './strategy.js';
import {activeTeamIds, teamDefs} from '../teamPlanning.js';

export const DEFAULT_TEMPLATES = Object.freeze({
  leader: 'Team leader: coordinate your team and follow commander instructions.',
  rally: 'Rally leader: coordinate rallies.',
  garrison: 'Garrison leader: coordinate defence.',
  gathering: 'Gather at Weapon Workshops when told.',
  looting: '',
  floater: 'Floater: respond where needed and tell the commander where you are.',
  substitute: 'Substitutes: only enter when called.',
  commander: 'Commander: coordinate priorities and transitions.',
});
const listNames = names => names.length <= 1 ? names.join('') : names.slice(0, -1).join(', ') + ' and ' + names.at(-1);
const range = (a, b) => a + '–' + b + ' min';

// Team activity segments with unchanged phases merged.
function segments(battle, team, teamIds) {
  const rows = byTeam(battle, teamIds)[team];
  const out = [];
  rows.forEach((row, i) => {
    const phase = PHASES[i];
    const key = JSON.stringify([row.buildings, row.gathering || (battle.roles?.[team]==='gathering' && phase.start===30)]);
    const last = out.at(-1);
    if (last && last.key === key) last.end = phase.end;
    else out.push({key, start: phase.start, end: phase.end, buildings: row.buildings, sharedWith: row.sharedWith, gathering: row.gathering, scope: row.gatherScope});
  });
  return out;
}

export function teamInstructions(slot, team, {names = {}, markdown = false, includeRoster = true} = {}) {
  const ids = activeTeamIds(slot), battle = battleOf(slot), r = resolve(battle, ids);
  const def = teamDefs(slot).find(d => d.id === team);
  const members = Object.keys(slot.teams || {}).filter(id => slot.teams[id] === team && slot.registrations?.[id] === 'join');
  const leader = slot.teamLeaders?.[team];
  const name = id => names[id] || id;
  const b = s => markdown ? '**' + s + '**' : s;
  const lines = [b((def?.name || team).toUpperCase() + ' TEAM')];
  lines.push('Leader: ' + (leader ? name(leader) : 'not chosen'));
  if (includeRoster && members.length) lines.push('Players (' + members.length + '): ' + members.map(name).sort((x, y) => x.localeCompare(y)).join(', '));
  const role = battle.roles?.[team];
  for (const seg of segments(battle, team, ids)) {
    const span = seg.start === 30 && seg.gathering ? 'At 30 min' : range(seg.start, seg.end);
    // Approved wording (COPY.md): when a handover is left to the commander, say so without inventing a confirmation step.
    if (seg.gathering && seg.scope !== 'players') { const open = Object.values(battle.gather?.handover || {}).includes('decide'); lines.push(span + ': Move to ' + WORKSHOPS.name + ' and gather' + (open ? ', following commander handover instructions.' : '.')); continue; }
    if (seg.buildings.length) lines.push(span + ': Capture and defend ' + listNames(seg.buildings.map(x => BUILDING[x].name + (seg.sharedWith?.[x]?.length ? ' (with ' + listNames(seg.sharedWith[x].map(t => teamDefs(slot).find(d => d.id === t)?.name || t)) + ')' : ''))) + '.');
    else if (role === 'looting') lines.push(span + ': Loot as the organiser instructs.');
    else if (role === 'floater') lines.push(span + ': Respond where needed.');
    else if (role === 'gathering' && seg.start >= 30) lines.push(span + ': Gather at ' + WORKSHOPS.name + '.');
    else if (!seg.buildings.length && role !== 'gathering') lines.push(span + ': Wait for commander instructions.');
    if (seg.gathering && seg.scope === 'players') {
      const chosen = (battle.gather.players || []).filter(id => members.includes(id)).map(name);
      lines.push('At 30 min: ' + (chosen.length ? listNames(chosen) : 'Selected players') + ' move to ' + WORKSHOPS.name + ' and gather. Everyone else stays.');
    }
  }
  // Handovers this team gives or receives, worded exactly as decided.
  for (const phase of PHASES.slice(1)) for (const [bid, row] of Object.entries(r[phase.id])) {
    if (!row.handover && !(row.state === 'assigned' && holders(row).includes(team))) continue;
    const prev = r[PHASES[PHASES.indexOf(phase) - 1].id][bid];
    if (row.handover && row.from === team) {
      const choice = row.state === 'assigned' ? 'hand over to ' + (teamDefs(slot).find(d => d.id === row.team)?.name || row.team) + ' team'
        : row.state === 'undefended' ? 'leave undefended' : row.state === 'decide' ? 'decide during battle' : 'not decided yet';
      lines.push(BUILDING[bid].name + ' handover: ' + choice + '.');
    } else if (row.state === 'assigned' && holders(row).includes(team) && prev?.state === 'assigned' && !holders(prev).includes(team)) {
      lines.push('At ' + phase.start + ' min: Take over ' + BUILDING[bid].name + ' from ' + (teamDefs(slot).find(d => d.id === prev.team)?.name || prev.team) + ' team.');
    }
  }
  const t = {...DEFAULT_TEMPLATES, ...battle.templates};
  if (leader && battle.templates?.leader) lines.push(t.leader);
  if (battle.gather?.team===team && battle.templates?.gathering && role!=='gathering') lines.push(t.gathering);
  if (role && t[role]) lines.push(t[role]);
  return lines.join('\n');
}

export function fullPlan(slot, {names = {}, markdown = false, title = 'Foundry', alliance = '', legion = ''} = {}) {
  const ids = activeTeamIds(slot), battle = battleOf(slot);
  const b = s => markdown ? '**' + s + '**' : s;
  const head = [b([alliance, title, legion && 'Legion ' + legion].filter(Boolean).join(' · ')), ''];
  if (battle.templates?.commander) head.push(battle.templates.commander,'');
  const groups = battle.priorities?.length ? battle.priorities : [];
  if (groups.length > 1) {
    head.push(b('Building priorities'));
    groups.forEach((g, i) => head.push((i + 1) + '. ' + g.map(id => BUILDING[id].name).join(', ') + (g.length > 1 ? ' (equal priority)' : '')));
    head.push('');
  }
  const teams = ids.filter(t => Object.values(slot.teams || {}).includes(t)).map(t => teamInstructions(slot, t, {names, markdown}));
  const subs = Object.keys(slot.registrations || {}).filter(id => slot.registrations[id] === 'sub').map(id => names[id] || id);
  const tail = subs.length ? ['', b('SUBSTITUTES') + '\n' + subs.join(', ') + '\n' + ({...DEFAULT_TEMPLATES, ...battle.templates}).substitute] : [];
  return [...head, teams.join('\n\n'), ...tail].join('\n').trim();
}

// Structured snapshot recorded when instructions are copied (the last recorded shared plan).
export function planSnapshot(slot) {
  const ids = activeTeamIds(slot), battle = battleOf(slot), r = resolve(battle, ids);
  return {teams: Object.fromEntries(Object.entries(slot.teams || {}).filter(([id]) => slot.registrations?.[id] === 'join')),
    leaders: {...slot.teamLeaders}, responsibilities: Object.fromEntries(PHASES.map(p => [p.id, Object.fromEntries(Object.entries(r[p.id]).map(([k, v]) => [k, v.state === 'assigned' ? 'team:' + v.team : v.state]))])),
    gather: battle.gather ? {team: battle.gather.team, scope: battle.gather.scope, players:battle.gather.players||[]} : null,
    priorities:battle.priorities, templates:battle.templates, roles:battle.roles, defs:teamDefs(slot),
    subs:Object.keys(slot.registrations||{}).filter(id=>slot.registrations[id]==='sub').sort()};
}

// Change-only instructions against the last recorded shared plan: replacements, leadership, responsibilities,
// and which teams are unchanged.
export function changeOnly(slot, previous, {names = {}, markdown = false, outdated = false} = {}) {
  if (!previous) return null;
  const now = planSnapshot(slot), ids = activeTeamIds(slot), defs = teamDefs(slot);
  const label = t => (defs.find(d => d.id === t)?.name || t) + ' team', name = id => names[id] || id;
  const b = s => markdown ? '**' + s + '**' : s;
  const lines = [b('PLAN CHANGES')], changed = new Set();
  for (const team of ids) {
    const before = Object.keys(previous.teams || {}).filter(id => previous.teams[id] === team);
    const after = Object.keys(now.teams).filter(id => now.teams[id] === team);
    const out = before.filter(id => !after.includes(id)), inn = after.filter(id => !before.includes(id));
    if (out.length || inn.length) { changed.add(team); lines.push(label(team) + ': ' + [inn.length && listNames(inn.map(name)) + ' joins', out.length && listNames(out.map(name)) + ' leaves'].filter(Boolean).join('; ') + '.'); }
    if ((previous.leaders || {})[team] !== now.leaders[team]) { changed.add(team); lines.push(label(team) + ': new leader ' + (now.leaders[team] ? name(now.leaders[team]) : 'not chosen') + '.'); }
  }
  for (const phase of PHASES) for (const [bid, v] of Object.entries(now.responsibilities[phase.id])) {
    const was = previous.responsibilities?.[phase.id]?.[bid];
    if (was === v || v === 'closed') continue;
    const words = s => s?.startsWith('team:') ? label(s.slice(5)) : s === 'undefended' ? 'leave undefended' : s === 'decide' ? 'decide during battle' : 'needs review';
    lines.push(range(phase.start, phase.end) + ' · ' + BUILDING[bid].name + ': ' + words(v) + ' (was ' + words(was) + ').');
    for (const s of [v, was]) if (s?.startsWith('team:')) changed.add(s.slice(5));
  }
  if (JSON.stringify(previous.gather)!==JSON.stringify(now.gather)) {
    if(previous.gather) {changed.add(previous.gather.team); lines.push(label(previous.gather.team)+': Previous gathering instructions cancelled.');}
    if(now.gather) {
      changed.add(now.gather.team);
      const who=now.gather.scope==='players'?listNames(now.gather.players.map(name)):label(now.gather.team);
      lines.push('At 30 min: '+(who||'Players to be confirmed')+' gather at '+WORKSHOPS.name+'.');
    }
  }
  if (JSON.stringify(previous.subs)!==JSON.stringify(now.subs)) lines.push('Substitutes: '+(now.subs.map(name).join(', ')||'none')+'.');
  if (['templates','roles','defs','priorities'].some(key=>JSON.stringify(previous[key])!==JSON.stringify(now[key])) || lines.length===1 && outdated)
    return lines.join('\n')+'\nUse these updated instructions:\n'+fullPlan(slot,{names,markdown});
  const unchanged = ids.filter(t => !changed.has(t) && Object.values(now.teams).includes(t));
  if (lines.length === 1) lines.push('No changes since instructions were last copied.');
  if (unchanged.length) lines.push('Unchanged: ' + listNames(unchanged.map(label)) + '.');
  return lines.join('\n');
}

// Deterministic structured contradictions and suspected free-text contradictions in custom templates.
export function contradictions(slot, {names = {}} = {}) {
  const ids = activeTeamIds(slot), battle = battleOf(slot), r = resolve(battle, ids), out = [];
  for (const phase of PHASES) for (const [bid, row] of Object.entries(r[phase.id]))
    if (row.state === 'assigned' && battle.gather?.team === row.team && phase.id === 'final' && battle.gather.scope !== 'players')
      out.push({type: 'structured', text: BUILDING[bid].name + ' is assigned to a team that gathers after 30 minutes.'});
  for (const [role, text] of Object.entries(battle.templates || {})) {
    if (!text) continue;
    for (const b of Object.values(BUILDING)) if (b.name && text.includes(b.name)) {
      const held = new Set(PHASES.flatMap(p => holders(r[p.id][b.id])));
      if (!held.size) out.push({type: 'suspected', role, text: 'Custom ' + role + ' text mentions ' + b.name + ', which no team is assigned to.'});
    }
    for (const id of Object.keys(names)) if (names[id] && names[id].length > 2 && text.includes(names[id]) && !slot.registrations?.[id])
      out.push({type: 'stale', role, text: 'Custom ' + role + ' text mentions ' + names[id] + ', who is not registered for this battle.'});
  }
  return out;
}

export const messageStats = text => ({characters: [...text].length, lines: text.split('\n').length});
