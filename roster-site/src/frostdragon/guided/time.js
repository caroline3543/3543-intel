// All times are UTC epoch milliseconds. Intervals are start-inclusive, end-exclusive.
export const SLOT = 30 * 60 * 1000

export function utcMs(date, hhmm) {
  const value = Date.parse(`${date}T${hhmm}:00Z`)
  if (!Number.isFinite(value)) throw new RangeError(`Invalid UTC time ${date} ${hhmm}`)
  return value
}

export function clock(ms) {
  const d = new Date(ms)
  return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`
}

export function clockRange(window) { return `${clock(window.start)}–${clock(window.end)}` }

export function battleSlots(battle) {
  const slots = []
  for (let start = battle.start; start < battle.end; start += SLOT) slots.push({ start, end: Math.min(start + SLOT, battle.end) })
  return slots
}

// Union of windows clipped to the battle. null (unknown) stays null; [] is confirmed absence.
export function mergeWindows(windows, battle) {
  if (windows == null) return null
  const sorted = windows
    .map(w => ({ start: Math.max(w.start, battle.start), end: Math.min(w.end, battle.end) }))
    .filter(w => w.start < w.end)
    .sort((a, b) => a.start - b.start)
  const merged = []
  for (const w of sorted) {
    const last = merged.at(-1)
    if (last && w.start <= last.end) last.end = Math.max(last.end, w.end)
    else merged.push({ ...w })
  }
  return merged
}

// 'full' covers the whole interval; 'partial' only part of it; 'none' confirmed absent; 'unknown' no evidence.
export function availabilityAt(windows, interval) {
  if (windows == null) return 'unknown'
  if (windows.some(w => w.start <= interval.start && w.end >= interval.end)) return 'full'
  if (windows.some(w => w.start < interval.end && w.end > interval.start)) return 'partial'
  return 'none'
}

export function coveredMs(windows) {
  return windows ? windows.reduce((sum, w) => sum + (w.end - w.start), 0) : 0
}
