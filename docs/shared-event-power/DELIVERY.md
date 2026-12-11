# Shared event troop power across legions

## Architecture
- One authoritative record: `workspace.foundry.eventPower[eventKey][playerId] = {value, at}`.
- `eventKey` = `kind|alliance|identity`. Identity is the planner's cycle (or valid date); otherwise `legacy` for the original, never-restarted slot (so existing Legion 1 and 2 data meet); otherwise the planner's own occurrence id (isolated, blank).
- Players are matched by stable id only. Combatants, substitutes and unregistered players all use the same record.
- Planner patches can no longer write power; only the `powers` rows of `updateEventPlanner` do. Blank or invalid values never reach the record, so blank imports cannot erase power.
- Server validation: `roster-site/server/eventPlannerValidation.js` bounds and type-checks `eventPower`.

## Existing data
Legacy per-legion `powerByPlayer` is read only, as a fallback, never rewritten or deleted:
- Legion 1 value present, Legion 2 blank: shared. The reverse also holds.
- Both equal: shared.
- Both differ: the strictly newest value with reliable timestamps (`plannerPowerReadings`) wins; otherwise it is listed as a conflict and the organiser chooses in the Teams workspace. Nothing is guessed.
- A value in the new record always outranks legacy values.

## Isolation
Different kind, alliance, date/cycle, or a restarted/duplicated planner gives a different key, so it starts blank. When a planner is first dated, its values follow it to the dated event.

## Unchanged by power edits
Registration, roles, teams, leaders, locks, names/colours, buildings, attendance, times and organisers. Team totals and balance are recomputed from shared power; allocations are never regenerated. A change that moves team spread by 5 points or more sets `powerReview` on the affected slots; the Teams workspace shows it with "Mark as reviewed" (`review-power`, no revision bump).

## UX
No new page, confirmation or sync button. One muted line in the Teams workspace: "Troop power is shared between both legions for this event." Existing saving/sync indicators are used.

## Tests
`tests/3573-shared-event-power.test.js` (16). Full `npm test` 1295 pass, V3.3 browser suite 9/9.

## Limitations
- Old clients still writing `slot.powerByPlayer` are seen only as a fallback and lose to an existing `eventPower` entry.
- An unscheduled restarted planner is isolated per legion until it is dated.
- Two events of the same kind on the same date are one event (same rule as event cycles).
- No dedicated browser scenario for the two-legion flow yet; covered by unit tests and the unchanged V3.3 browser suite.
- Not deployed.
