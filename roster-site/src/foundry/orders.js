import { gatheringNames, sites, phases, owner, initialRanks, omissions } from './phases.js'

// Build the public projection explicitly. Never serialise organiser settings into messages.
export function briefing(saved, teams, players, alliance, legion) {
  const p = saved.strategy || {},
    ranks = p.ranks || initialRanks
  const gathering = p.partial ? gatheringNames(p, saved, players).join(', ') || 'Select gatherers' : null
  const title = ['Foundry', alliance, 'Legion ' + legion, saved.date, saved.time && saved.time + ' UTC']
    .filter(Boolean)
    .join(' · ')
  const rows = { event: title }
  const teamName = (id) => teams.find((d) => d.id === id)?.name || omissions[id] || 'Needs review'
  for (const rank of [...new Set(Object.values(ranks))].sort((a, b) => a - b)) {
    rows['priority' + rank] =
      'Priority ' +
      rank +
      ' (equal) · ' +
      sites
        .filter((s) => ranks[s.id] === rank)
        .map((s) => s.name)
        .join(', ')
  }
  for (const team of teams) {
    const people = players.filter((x) => saved.teams[x.id] === team.id)
    const leader = people.find((x) => x.id === saved.teamLeaders?.[team.id])
    const role = saved.teamMeta?.[team.id]?.role
    rows['team' + team.id] =
      team.name +
      ' · ' +
      (leader ? 'Leader ' + leader.name : 'Leader needed') +
      ' · ' +
      people.map((x) => x.name).join(', ')
    const duties = []
    for (const t of phases) {
      const work = sites.filter((s) => owner(p, s, t) === team.id).map((s) => s.name)
      if (t === 30 && (role === 'gather' || (p.gather && owner(p, sites[0], 15) === team.id)))
        work.push(
          'Gather at Weapon Workshops' +
            (gathering && owner(p, sites[0], 15) === team.id ? ' · ' + gathering : ''),
        )
      if (role === 'loot') work.push(p.templates?.loot || 'Loot as directed')
      const line = work.join(', ') || 'Await instructions'
      if (duties.at(-1)?.line !== line) duties.push({ t, line })
    }
    rows['duties' + team.id] =
      team.name +
      '\n' +
      duties.map(({ t, line }, i) => t + '–' + (duties[i + 1]?.t || 60) + ' min · ' + line).join('\n')
  }
  if (p.gather)
    rows.handover =
      'Boiler Room at 30 min · ' +
      (gathering || teamName(owner(p, sites[0], 15))) +
      ' to gather · ' +
      teamName(owner(p, sites[0], 30))
  for (const site of sites) {
    let prev
    for (const t of phases) {
      const id = owner(p, site, t)
      if (id !== 'closed' && !teams.some((d) => d.id === id) && prev !== id)
        rows['site' + site.id + t] = site.name + ' at ' + t + ' min · ' + teamName(id)
      prev = id
    }
  }
  rows.lead = p.templates?.lead || 'Team leaders coordinate their teams.'
  return rows
}
export function message(rows, previous, audience, discord, changes) {
  const allowed = (k) =>
    audience === 'Commander' || (!/^(priority|site)/.test(k) && (k !== 'lead' || audience === 'Team leaders'))
  const out = [discord ? '**' + rows.event + '**' : rows.event]
  const same = []
  for (const key of new Set([...Object.keys(rows), ...Object.keys(previous || {})])) {
    if (key === 'event' || !allowed(key)) continue
    if (changes && previous?.[key] === rows[key]) {
      if (key.startsWith('duties')) same.push(rows[key].split('\n')[0])
      continue
    }
    const before = changes && previous?.[key]
    if (before) out.push('Previously · ' + before)
    out.push(rows[key] ? (before ? 'Now · ' : '') + rows[key] : 'No longer applies')
  }
  if (same.length) out.push('Responsibilities unchanged · ' + same.join(', '))
  return out.join(discord ? '\n\n' : '\n')
}
