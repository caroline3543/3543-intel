// Verified Tier Troop Power. These tables and the averaging rule are copied from the
// existing Foundry/TAL substitute scoring (roster-site/src/foundry/FoundryTab.jsx
// tierValue/tierScore) so Frostdragon and Foundry always agree. Do not edit one
// without the other. A player with any unknown troop tier has NO score (null);
// unknown is never treated as zero.
const T10 = [66, 71, 76, 83, 88, 94, 99, 104, 110, 115, 121]
const T11 = [80, 86, 92, 100, 106, 114, 120, 126, 135, 141, 148]

export function tierValue(raw) {
  const x = String(raw || '').trim().toUpperCase()
  if (!x) return null
  const fc = Number(x.match(/FC\s*(\d+)/)?.[1] || 0)
  if (/T12|EXALTED/.test(x)) return 96
  if (/HELIOS|T11/.test(x)) return T11[Math.min(fc, 10)] ?? null
  if (/FC\s*\d+|T10/.test(x)) return T10[Math.min(fc, 10)] ?? null
  return ({ 7: 28, 8: 38, 9: 50 })[Number(x.match(/T\s*(\d+)/)?.[1] || 0)] ?? null
}

export function tierScore(troops) {
  const scores = ['infantry', 'lancer', 'marksman'].map(type => tierValue(troops?.[type]))
  return scores.every(score => score !== null)
    ? Math.round(scores.reduce((a, b) => a + b, 0) / 3 * 10) / 10
    : null
}

// Handover fixtures label Helios stages as "H8"; the app's own label is "Helios FC8".
export function normaliseTierId(id) {
  const x = String(id ?? '').trim()
  const helios = x.match(/^H(?:ELIOS)?\s*(?:FC)?\s*(\d{1,2})$/i)
  return helios ? `Helios FC${Number(helios[1])}` : x
}

export function isHelios(tier) { return /helios/i.test(String(tier || '')) }

// Team Tier Troop Power sums verified individual scores (leader included).
// Members with no verified score are counted separately, never as zero.
export function sumTierPower(players) {
  let total = 0
  let known = 0
  for (const player of players) {
    if (player.tierScore == null) continue
    total += player.tierScore
    known += 1
  }
  return { total: Math.round(total * 10) / 10, known, unknown: players.length - known }
}
