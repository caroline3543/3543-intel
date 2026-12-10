# Event lifecycle repair: reusable Foundry and Canyon Clash planners

State 3573 · base: production commit `23ce26e` · scope: Foundry and Canyon Clash planners, the Events dashboard, shared-workspace merge, server save validation.

## Why Reset planner left old attendance on the dashboard

The planners were already instance based (every event has an `occurrenceId`, and Reset swaps the slot for a fresh one and archives the old plan). Four separate defects sat around that, and each one is reproducible with the real service code (`updateEventPlanner`, `indexLeadershipEvents`, `mergeEventWorkspace`):

1. **The dashboard showed history as if it were the current event.** Each Events card listed "recent" results (percentage, no-shows) for the newest finished event per legion, and that list included archived instances. After a reset the previous event was correctly archived but was still the headline of the card. Archiving is meant to preserve history; the dashboard never separated history from the current cycle.
2. **A blank slot counted as a live event.** After a reset the empty replacement plan was indexed as a current event, so its "Add start time" and "Add participants" tasks were reported as outstanding for an event nobody had started.
3. **Reset left unresolved attendance placeholders behind.** Resetting an event that had not started cleared the plan but kept each player's `plannerAttendance[oldOccurrence]` record (for example 4 pending combatants). That ghost event survives, and once its start time passes it appears in Reliability and reports as pending. Only a played event should keep attendance.
4. **The dashboard read `sync.base`, the last server-confirmed copy, not the state the reset just changed.** While a save was waiting, offline or in conflict the dashboard kept showing the pre-reset data. (Attendance results are written server-first and only enter local state once confirmed, so reading local state cannot show unconfirmed attendance.)

Underneath the display problems there was a fifth, silent defect in **synchronisation**:

5. **The three-way merge ignored event identity.** `mergeWorkspace` merges field by field. If device A reset or archived an event and a stale device B (offline, or a cached snapshot) had edited the old event, B's changes were grafted into A's brand-new event with zero conflicts (reproduced: a stale registration appeared inside the new occurrence). Restoring an older device copy, a portable import or a recovery resolved in favour of the old instance. This is how "stale data reappears after reload or sync".

## What changed

### Lifecycle (`src/services/eventLifecycle.js`)

Stages are derived from the event instance itself, so they cannot drift: `none` (no active event) → `draft` → `planning` → `ready` → `completed` → `archived`.

| Action | Behaviour |
| --- | --- |
| Reset current planner | Clears the current instance. If it had not started it is **discarded** (its unresolved attendance placeholders are voided and it never appears as history). If it had started it is **archived** with all attendance. |
| Archive completed event | Needs a started event with attendance open (one hour after the start). Moves it to history; the slot has no active event. |
| Start new event | Fresh unique instance with no registrations, teams, schedule, power, attribution or attendance. Opening a slot that already has a clean draft just opens it (no duplicate instance). It refuses to replace a planned event that has not started (reset or play it first). |
| Duplicate previous event | Start new event that selectively copies roster, combatant/substitute selections, team assignments, team names and colours, legion time (as a hint; the date is never copied) and planner settings. Attendance, tasks, availability confirmations, power readings, attribution and completion status are never read from the source. Players who left the state or are assigned to another legion are skipped and counted. |

Alliances, legions and event types are independent slots; actions only touch their own slot.

### Dashboard (`roster-site/src/events/`)

- The Events tab leads with active and upcoming events (stage chip, start time, outstanding tasks). With none it shows **No active event / Ready for your next battle.**, a prominent **Start new event** and a secondary **Previous events**.
- Results moved to **Previous events** (archived instances), event details and **Reliability**. Archived and empty slots never produce outstanding tasks.
- The dashboard now renders local state and shows "Saved on this device · waiting to sync" while a save is pending.
- Planner menu: Reset current planner, Archive completed event, Start new event, Duplicate previous event.
- Calendar is unchanged and still derives from current instances, so an existing calendar event opens its own planner and cannot create a second instance.

### Synchronisation (`src/services/eventOccurrences.js`, `roster-site/src/sharedWorkspace.js`, `roster-site/server/eventPlannerValidation.js`)

- Every planner slot is resolved by instance identity before the field-wise merge is trusted. An instance that the other copy has archived (or moved on from, relative to the common base) is superseded and its planning edits are not carried into the newer one. Two devices that each started a different new event for one slot raise a genuine conflict. Superseded edits produce a status note instead of silent loss.
- This also covers a missing base: restoring an older device copy, portable import and recovery cannot reopen an archived instance.
- Unresolved attendance of a discarded instance is purged on merge, so a stale copy cannot bring the placeholders back.
- Server guard: a save is rejected if an archived instance is the current plan of its slot.

## Other planners

- **Tundra Arms League** keeps a single in-place plan (`talPlan`) with no per-event instances, no archive and no attendance or Reliability coupling, and it is not an Events-dashboard attendance card ("Coming soon"). It does not show the stale-results symptom. Its registration reset is already gated on a fully synced workspace plus a typed confirmation. Moving TAL onto event instances is a product decision rather than a bug fix, so it was left unchanged.
- **Castle Battle** already has its own "Start new battle keeps previous records" flow in a separate store.

## Verification

- `npm test`: 1033 of 1033 pass. `tests/3573-event-lifecycle.test.js` adds 21 service and merge tests covering every acceptance criterion in the brief (reset, historical attendance, archived tasks, independent new events, no inherited attendance, independent alliances and legions, selective duplication, stale merge, restore with no base, conflicting new events, reliability unchanged, server validation).
- `tests/3573-event-lifecycle-browser.mjs`: 8 browser checks at phone width on the isolated preview, including a reload, a duplicate and the stale-device sync lab.
- Existing browser suites updated for the intentional behaviour change and passing: `3573-command-centre-browser` (four widths; its stale Frostdragon card assertion was also repaired), `3573-attendance-browser` (six widths, two-device attendance), `3573-planner-layout-browser` (six widths), `3573-event-planner-browser`.
- `3573-command-centre-hosted.mjs` and the other `*-hosted.mjs` suites need the hosted Supabase environment and were not run.
- Isolated preview (synthetic data, no login, separate from production): `BUILD_EVENT_LIFECYCLE_PREVIEW=1 vite build` in `roster-site`, page `event-lifecycle-preview.html`. Add `?fresh=1` to reseed.

## Screenshots (phone width)

`events-with-active-and-empty.png`, `no-active-event.png`, `previous-events.png`, `start-sheet.png`, `duplicate-sheet.png`.

## Known limits

- Reset on an unplayed event is final for that plan (it is kept in `eventArchives` flagged `discarded`, but there is no restore UI).
- Duplicating a roster without role selections starts everyone as a combatant up to the limit; players over the limit are skipped and the sheet reports the count.
- A slot whose only content is the legacy top-level `foundry.registrations` (pre-instance data with no saved plan) must be reset once before a new event can be started there.
