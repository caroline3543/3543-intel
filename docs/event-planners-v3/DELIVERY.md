# State 3573 Caroline — Reusable Event Planners V3: delivery report

Branch: `claude/reusable-event-planners-v3-4m34wu` (built on development tip 606a47b; production baseline is 590fda3, deployment `dpl_9wLmbx1iEPn5UTSrzq4dmG5jSWtr`, untouched).
No production deployment, no PR, no new infrastructure, no migration applied to any hosted database.

## 1. Root cause of the Reset Planner defect
Dashboard summaries (attendees, no-shows, rate, 28 Nov history, outstanding tasks) were derived from the slot's *history* and from
attendance records rather than from the identity of the *current* planner, and tasks for an old event were not tied to that event's own
dated identity. A reset correctly retired the occurrence, but the dashboard kept presenting the old occurrence's attendance as if it were
the live planner's state. Fix (not a rendering hide): derived state is now computed per occurrence/cycle (`src/services/eventOverview.js`);
a reset planner shows empty counts and its old attendance appears only as a separate, dated historical task / in Previous events and
Reliability. Reproduced and pinned by `tests/3573-event-overview.test.js` (HOT Canyon Clash Legion 1: 24 attended / 6 no-shows / 80% record is kept, next planner is empty).

## 2. Architecture
event type → shared **event cycle** (`foundry.eventCycles`, id `cycle:<kind>:<uuid>`, natural key kind+date+ordinal) → alliance → legion → planner (own `occurrenceId`, `cycleId`) → per-player attendance.
- `eventCycles.js`: idempotent `ensureCycle`, `dedupeEventCycles` (concurrent creators converge on one cycle), `validateEventCycles`.
- `eventLifecycle.js`: Start new event cycle, Start fresh / Reuse previous planner (selective copy; never copies attendance, no-shows, confirmations, tasks, completion or identity; copied players are flagged `review`), Reset current draft (one planner only), Archive.
- `eventOverview.js`: real readiness (schedule, combatants, teams, review flags, cross-legion conflicts, attendance), needs-attention, historical tasks, next-event suggestion.
- `eventAttendance.js` + server: authorised corrections (`type:'correct'`: player, event, original, new value, organiser identity, time, reason ≥ 8 chars, audit trail; reliability recalculated by existing policy).
- `eventPreferences.js`: per-organiser Events preference, `plannerContext.js`: cycle options / slot resolution (never fabricates a roster).
- UI: `AllianceSelector`, `EventsOverview`, `StartCycleSheet`, `EventCommandCentre` (Events/Calendar/Reliability scoped by alliance), `PlannerContextBar` (cycle selector + "+ New event", alliance, legion, presence row, Players/Teams/Attendance, overflow menu, reset dialog naming event/alliance/legion), historical read-only planner view, correction dialog, five sync states.

## 3. Migration
`supabase/migrations/20261212000000_3573_event_cycle_integrity_guard.sql` — additive trigger that rejects only *newly introduced* duplicate cycle keys, unknown cycle references and duplicate occurrence ids. No data is changed.
- Validated on a throwaway local PostgreSQL 16: valid write passes; duplicate cycle, unknown cycle and duplicate occurrence are rejected; legacy plans without cycles pass; a pre-existing violation does not block unrelated saves.
- **Not applied** to any hosted Supabase project. Before applying: take a backup (`pg_dump -t public.caroline_workspaces`), apply in a branch/preview database first.
- Rollback: drop trigger `caroline_3573_event_cycle_guard` and the two functions (commands are in the migration header). Workspace data is unaffected.
- Existing JSON data needs no backfill: legacy plans without `cycleId` resolve to the key `kind:date:1`.

## 4. Test results (actually executed)
- `npm test`: **1107 / 1107 pass** (baseline was 1060). New files: event-cycles (11), event-overview (9), attendance-corrections (9), event-preferences (6), planner-context (5), v3-multi-leader (6); realtime-sync updated for the five-state indicator.
- Vite builds (app and V3 preview) succeed.
- **Browser suites run and failing against V3 (not yet ported):** `event-lifecycle`, `event-planner`, `command-centre`, `attendance` all time out on old-UI selectors (e.g. `article[aria-label="Foundry"]`, `Foundry registration alliance` combobox, `Events views` nav, `lifecycle-lab`). They fail before exercising behaviour, so they say nothing about V3 correctness either way; they need porting to the new Events/planner markup. (Playwright had to be symlinked into `node_modules` for the ES-module suites to load.)
- **Not run:** other existing Playwright browser suites (`tests/*-browser.mjs`), hosted Supabase suites, true multi-browser multi-principal runs. Browser suites may assert old Events text and need review.

## 5. Multi-leader simulation (in-memory shared workspace, `tests/3573-v3-multi-leader.test.js`)
Executed with four independent workspace clients against the revision-checked test server:
- A and D start the same cycle date for HOT and BAD concurrently → one shared cycle, two separate planners. PASS
- Two leaders register different players on the same planner concurrently → both kept. PASS
- B resets HOT Legion 1 → HOT Legion 2 and BAD planners untouched. PASS
- D works offline, A edits meanwhile, D recovers → both edits merged. PASS
- Per-organiser Events preferences are independent. PASS; overview scoped to the viewed alliance. PASS
Not simulated end-to-end: bulk attendance versus explicit no-show across clients (covered at reducer level in the attendance tests), portable import, corrections across clients, live presence.

## 6. Visual comparison
Screenshots in `docs/event-planners-v3/screenshots/` (390 / 430 / 768 / 1280): Events all alliances, Events HOT, planner HOT Legion 1; no horizontal overflow at any width. The reference gallery was reviewed for hierarchy and tokens; I did **not** produce a pixel-diff or capture every reference state (needs-attention, calendar, reliability, historical, correction, reset dialog, sync states, conflict resolution are implemented but not all captured).

## 7. Known limitations (honest)
- This repository snapshot has **no Month/Week/Agenda calendar, subscription or event-creation calendar**. "Calendar" is a day-grouped upcoming list scoped by the alliance selector, plus a state-wide section.
- Organiser preference is persisted per authenticated principal on this device (local storage). There is **no server-side preference store**, so it does not follow an organiser across devices.
- "Authorised" correction means an authenticated leader session; the repo has no finer role model.
- The prompt's "RKG" is the alliance now named **BAD** (renamed in config).
- The conflict-resolution UI shows the existing review notice; the richer your-change-vs-their-change diff described in the brief is not built.
- Presence is advisory and kind-level (not per alliance/legion); when unreachable the row says "Live presence unavailable".
- Isolated preview deployment: **not deployed** (no file-upload deploy path available in this session). The preview page builds with `BUILD_PLANNERS_V3_PREVIEW=1 vite build` in `roster-site` (entry `event-planners-v3-preview.html`, synthetic data only); the existing isolated project `3573-event-lifecycle-preview` can host it with the user's approval.

## 8. Rollback
Production is unchanged at 590fda3 (`dpl_9wLmbx1iEPn5UTSrzq4dmG5jSWtr`); rollback candidate `dpl_9b7bGKEuyhFC9rSobtGtuoAj7Qyg`. To abandon V3, do not merge this branch. If the migration was applied, run its rollback block.
