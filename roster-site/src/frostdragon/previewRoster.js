const TAGS = new Set(['ARC', 'HOT', 'RKG', 'WAR', 'LUN'])
const safeInteger = value => Number.isSafeInteger(value) && value >= 0 ? value : undefined

// Only allow fields used by the event's public-game-stat cards. Imports stay
// in browser memory and are never sent to a deployment or an upstream API.
export function readPreviewRoster(input) {
  if (input?.state !== 3573 || !Array.isArray(input.players) || input.players.length > 1000) {
    throw new Error('Choose a State 3573 roster snapshot with at most 1,000 players.')
  }
  if (typeof input.source !== 'string' || !input.source.trim() || input.source.length > 100 ||
      typeof input.retrievedAt !== 'string' || !Number.isFinite(Date.parse(input.retrievedAt)) ||
      Date.parse(input.retrievedAt) > Date.now()) {
    throw new Error('The roster snapshot needs a source and a valid retrieval timestamp.')
  }
  const ids = new Set()
  const players = input.players.map(row => {
    const fid = String(row?.fid ?? '')
    if (!/^[1-9][0-9]{3,14}$/.test(fid) || ids.has(fid) || typeof row.username !== 'string' ||
        !row.username.trim() || row.username.length > 64 || !TAGS.has(row.allianceTag)) {
      throw new Error('Each snapshot player needs a unique game ID, name and supported alliance.')
    }
    ids.add(fid)
    const troops = Object.fromEntries(['infantry', 'lancer', 'marksman'].flatMap(type => {
      const tier = row.troops?.[type]
      return typeof tier === 'string' && /^(Helios )?(FC[0-9]{1,2}|T[0-9]{1,2})$/.test(tier) ? [[type, tier]] : []
    }))
    return { fid, id: fid, username: row.username.trim(), allianceTag: row.allianceTag,
      furnaceLevel: typeof row.furnaceLevel === 'string' && /^FC[0-9]{1,2}$/.test(row.furnaceLevel) ? row.furnaceLevel : undefined,
      power: safeInteger(row.power), troops,
      providerRankings: { labyrinth: { rank: safeInteger(row.providerRankings?.labyrinth?.rank),
        score: safeInteger(row.providerRankings?.labyrinth?.score) } },
    }
  })
  return { source: input.source.trim(), retrievedAt: new Date(input.retrievedAt).toISOString(), players }
}
