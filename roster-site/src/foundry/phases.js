export const phases = [0, 15, 30]
export const sites = [
  ['boiler', 'Boiler Room', 13, 11, 240],
  ['iv', 'Repair Facility IV', 87, 11, 600],
  ['merc', 'Mercenary Camp', 50, 23, 240, 15],
  ['one', 'Prototype Site I', 16, 36, 1200],
  ['i', 'Repair Facility I', 16, 63, 600],
  ['core', 'Imperial Foundry', 50, 50, 1800, 15],
  ['ii', 'Repair Facility II', 84, 36, 600],
  ['two', 'Prototype Site II', 84, 63, 1200],
  ['mun', 'Munitions Warehouse', 50, 77, 240, 15],
  ['iii', 'Repair Facility III', 13, 90, 600],
  ['transit', 'Central Transit Station', 87, 90, 240],
].map(([id, name, x, y, rate, opens = 0]) => ({ id, name, x, y, rate, opens }))
export const points = (site, minutes, first = false) =>
  site.rate * (Math.max(0, Math.min(Number(minutes) || 0, 60 - site.opens)) + (first ? 5 : 0))
export const initialRanks = Object.fromEntries(
  sites.map((s) => [s.id, s.rate >= 1200 ? 1 : s.rate === 600 ? 2 : 3]),
)
export const omissions = { open: 'Needs review', leave: 'Leave undefended', defer: 'Decide in battle' }
export function owner(plan, site, time) {
  if (time < site.opens) return 'closed'
  for (const t of [...phases].reverse()) {
    if (t > time || t < site.opens) continue
    if (t === 30 && site.id === 'boiler' && plan.gather) return plan.handover || 'open'
    const value = plan.orders?.[t + '-' + site.id]
    if (value) return value
  }
  return 'open'
}
export function strategyCopy({ orders, ranks, roles, weights, sizes, gather, handover }) {
  return structuredClone({
    version: 1,
    orders: orders || {},
    ranks: ranks || initialRanks,
    roles: roles || {},
    weights: weights || {},
    sizes: sizes || {},
    gather: !!gather,
    handover: handover || 'open',
  })
}
export function assess(plan, ids) {
  const missing = new Set(),
    spread = new Set(),
    intent = new Set()
  for (const t of phases) {
    const seen = {}
    for (const site of sites) {
      const team = owner(plan, site, t)
      if (team === 'closed') continue
      if (team === 'leave' || team === 'defer') {
        intent.add(site.name + ' · ' + team)
        continue
      }
      if (!ids.includes(team)) {
        missing.add(site.name)
        continue
      }
      const list = (seen[team] ??= [])
      if (list.some((s) => Math.hypot(site.x - s.x, site.y - s.y) > 70)) spread.add(team)
      list.push(site)
    }
  }
  return { missing: [...missing], spread: [...spread], intent: [...intent] }
}

// Only fill unresolved sites in the chosen phase. Distance is relative on the supplied map.
export function suggest(plan, time, teams) {
  const occupied = teams.map((team) => ({
    ...team,
    sites: sites.filter((s) => owner(plan, s, time) === team.id),
  }))
  const ranks = plan.ranks || initialRanks
  const pending = sites
    .filter((s) => owner(plan, s, time) === 'open')
    .sort((a, b) => ranks[a.id] - ranks[b.id] || b.rate - a.rate)
  const orders = {}
  for (const s of pending) {
    const eligible = occupied.filter(
      (t) =>
        t.role !== 'loot' &&
        !(time >= 30 && (t.role === 'gather' || (plan.gather && owner(plan, sites[0], 15) === t.id))),
    )
    if (!eligible.length) break
    const distance = (t) => Math.max(0, ...t.sites.map((x) => Math.hypot(x.x - s.x, x.y - s.y)))
    eligible.sort((a, b) => a.sites.length - b.sites.length || distance(a) - distance(b) || b.power - a.power)
    const best = eligible[0]
    best.sites.push(s)
    orders[time + '-' + s.id] = best.id
  }
  return orders
}
export function gatheringNames(plan, saved, players) {
  const team = owner(plan, sites[0], 15)
  return players
    .filter((x) => saved.teams[x.id] === team && (!plan.partial || plan.gatherers?.[x.id]))
    .map((x) => x.name)
}
export const omissionKey = (p) =>
  JSON.stringify(
    phases.map((t) =>
      sites.map((s) => owner(p, s, t)).map((v) => (['leave', 'defer'].includes(v) ? v : null)),
    ),
  )
export function outstanding(plan) {
  const p = plan.strategy
  if (!p) return []
  const players = Object.keys(plan.registrations || {}).filter((id) => plan.registrations[id] === 'join')
  const teams = [...new Set(players.map((id) => plan.teams?.[id]).filter(Boolean))]
  const { missing, intent } = assess(p, teams)
  const problems = []
  if (players.length < 30) problems.push('Review the incomplete roster')
  if (
    teams.some((id) => !players.includes(plan.teamLeaders?.[id]) || plan.teams[plan.teamLeaders[id]] !== id)
  )
    problems.push('Choose team leaders')
  if (missing.length || (intent.length && p.ack !== omissionKey(p))) problems.push('Review coverage')
  if (Object.keys(plan.teamVacancies || {}).length) problems.push('Review team changes')
  if (p.gather) {
    const team = owner(p, sites[0], 15)
    if (
      !teams.includes(team) ||
      team === p.handover ||
      (p.partial && !players.some((id) => plan.teams[id] === team && p.gatherers?.[id]))
    )
      problems.push('Review the Boiler Room handover')
  }
  return problems
}
