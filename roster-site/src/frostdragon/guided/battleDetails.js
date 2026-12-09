// Battle details: date, UTC start and end, and an optional registration deadline.
// Pure functions so the same rules apply to the editor, the saved plan and file imports.
// An end time at or before the start time means the battle runs past midnight and ends the next day.
export const DAY = 86400000
const DATE = /^\d{4}-\d{2}-\d{2}$/
const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/
const MAX_BATTLE = 24 * 3600000

const dateMs = text => {
  if (!DATE.test(text ?? '')) return NaN
  const ms = Date.parse(`${text}T00:00:00Z`)
  // Date.parse rolls 2026-02-31 into March; reject any date that does not round-trip.
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === text ? ms : NaN
}
// Accept 9:00, 09:00 and 0900 as the same time; always stored as HH:MM on a 24 hour clock.
export function normaliseClock(text) {
  const t = String(text ?? '').trim().replace(/^(\d{1,2})[.:h]?(\d{2})$/, (_, h, m) => `${h.padStart(2, '0')}:${m}`)
  return TIME.test(t) ? t : null
}
const minutes = hhmm => { const m = TIME.exec(hhmm); return Number(m[1]) * 60 + Number(m[2]) }

// input: { date, start, end, deadlineDate, deadlineTime } as typed. Returns { ok, errors{field:message}, value }.
export function validateBattleDetails(input) {
  const errors = {}
  const day = dateMs(input.date)
  if (!Number.isFinite(day)) errors.date = 'Enter a real calendar date.'
  const start = normaliseClock(input.start), end = normaliseClock(input.end)
  if (!start) errors.start = 'Enter the start as 24-hour UTC time, for example 12:00.'
  if (!end) errors.end = 'Enter the end as 24-hour UTC time, for example 18:00.'
  let battle = null, overnight = false
  if (!errors.date && start && end) {
    if (start === end) errors.end = 'The end time must differ from the start time.'
    else {
      overnight = minutes(end) < minutes(start)
      battle = { start: day + minutes(start) * 60000, end: day + minutes(end) * 60000 + (overnight ? DAY : 0) }
      if (battle.end - battle.start > MAX_BATTLE) { errors.end = 'A battle cannot be longer than 24 hours.'; battle = null }
    }
  }
  let deadline = null
  const hasDate = String(input.deadlineDate ?? '').trim() !== '', hasTime = String(input.deadlineTime ?? '').trim() !== ''
  if (hasDate || hasTime) {
    const dd = dateMs(input.deadlineDate), dt = normaliseClock(input.deadlineTime)
    if (!Number.isFinite(dd)) errors.deadlineDate = hasDate ? 'Enter a real calendar date.' : 'Add the deadline date, or clear the deadline.'
    if (!dt) errors.deadlineTime = hasTime ? 'Enter the deadline as 24-hour UTC time, for example 20:00.' : 'Add the deadline time, or clear the deadline.'
    if (Number.isFinite(dd) && dt) {
      deadline = dd + minutes(dt) * 60000
      if (battle && deadline >= battle.start) { errors.deadlineDate = 'The registration deadline must be before the battle starts.'; deadline = null }
    }
  }
  const ok = Object.keys(errors).length === 0
  return { ok, errors, value: ok ? { date: input.date, battle, overnight, registrationDeadline: deadline } : null }
}

const two = n => String(n).padStart(2, '0')
export const isoDate = ms => new Date(ms).toISOString().slice(0, 10)
export const isoClock = ms => `${two(new Date(ms).getUTCHours())}:${two(new Date(ms).getUTCMinutes())}`
// Inverse of validate: the plan's stored values as editable text.
export function toFormValues(event) {
  const d = event.registrationDeadline
  return { date: event.date, start: isoClock(event.battle.start), end: isoClock(event.battle.end),
    deadlineDate: d ? isoDate(d) : '', deadlineTime: d ? isoClock(d) : '' }
}
export const hoursText = ms => { const h = ms / 3600000; return `${Number.isInteger(h) ? h : h.toFixed(1)} h` }
