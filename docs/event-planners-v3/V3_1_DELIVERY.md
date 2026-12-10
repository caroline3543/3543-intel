# State 3573 Caroline — Reusable Event Planners V3.1 (delivery)

Status: **isolated preview only. Not deployed to production.** Production is still on the V3 build.

## 1. Root cause
Old BAD Canyon attendance tasks (28–29 Nov) stayed on the Events dashboard because `src/services/eventOverview.js`
(`fromSlots` / `fromHistory`) treated a finished event as an open follow-up whenever `pending > 0` and attendance had opened
(start + 1 h). There was **no upper age bound**, so a task never left. A finished cycle with pending attendance was also treated
as "live", so it kept being the *current* event even when nothing was running.

## 2. Implementation
- `src/services/eventVisibility.js` is the **single** visibility policy. Overview, Needs attention, alliance-filtered views,
  state summaries, task counts and readiness all read it (a test fails if a second 168 h definition appears).
- `eventOverview.js`: expired slots become empty (`not-started`, `historical`) for the dashboard; finished cycles are not "live";
  finished events remain as direct-access stubs.
- UI: collapsed "Attendance outstanding" summary per event type, single "No active event", blue "Start next event cycle",
  icon → title → subtitle card order, Previous events via `isPreviousEvent` (expired events stay reachable).
- Re-evaluation on open, refresh, resume (`visibilitychange`, `focus`, `online`, `pageshow`), a 30 s tick and a timer at the next deadline.
  `roster-site/src/serverClock.js` derives a clock offset from the `Date` header of `/api/workspace` responses (clamped, not persisted).
  No cleanup service, no schema change, no new infrastructure.

## 3. Visibility policy
Per planner (alliance + legion), independently:

| Moment | Follow-up task shown |
|---|---|
| before battle end | no (planner/preparation tasks only) |
| battle end ≤ now < end + 168 h and pending > 0 | yes |
| all required attendance resolved | no, immediately |
| now ≥ end + 168 h (exactly 168 h included) | no, regardless of unresolved attendance |

Clearance is 168 h of elapsed milliseconds, so it is DST- and time-zone-safe. It never uses registration, cycle creation,
last-modified, attendance-completion or viewer-open time, nor another planner's battle.

## 4. Legacy timestamps
Battle end, in order: (1) recorded `plan.battleEndedAt` / `battleEnd`; (2) verified start + `DEFAULT_DURATION_MS`
(Canyon 1 h, Foundry 1 h); (3) none → never shown as a follow-up, nothing is invented.
**Assumption to confirm:** the repository holds no battle duration or recorded end. The 1 h default mirrors the existing
"attendance opens at start + 1 h" rule. If the true duration differs, change `DEFAULT_DURATION_MS`; deadlines move by the difference.

## 5. Data integrity
Visibility is derived from data plus the clock and never written. Tests assert the JSON snapshot is identical before/after expiry,
pending stays pending, no-shows stay 0, reliability metrics are identical, and a stale snapshot cannot resurrect a task.
Reliability policy and denominator are unchanged. Corrections after clearance still work (attribution, timestamp, reason, audit)
and do not resurface the event.

## 6. Tests
- `npm test`: 1125/1125 passing (includes `tests/3573-v31-four-leaders.test.js` 5/5).
- `tests/3573-event-visibility.test.js` (13): 168 h boundaries (before end, after end, 6 d 23 h 59 m, exactly 168 h, > 7 d),
  completed-before-deadline, pending-after-deadline, mixed alliance/legion times, missing legacy timestamps, UTC/DST, the original
  28/29 Nov BAD records clearing on their own deadlines, expiry mutating nothing, correction after clearance, new event with
  unresolved history, stale snapshot, Previous events reachability.
- Not automated here: browser-level background-resume/offline timers (verified by code path and the time-travel preview only).

## 7. Four-leader acceptance (A coordinator, B HOT primary, C HOT supporting, D BAD organiser)
All in `tests/3573-v31-four-leaders.test.js` using the in-memory shared-workspace server: independent preferences; identical
dashboards from identical data; D's attendance update removes BAD1's task for A/B/C after sync while BAD2 stays independent;
expired tasks do not return after offline → reconnect or via a stale snapshot; a correction by B after clearance is attributed and
does not resurface; new events ignore unresolved history; concurrent registrations still both survive.

## 8. Screenshots and visual comparison
`docs/event-planners-v3/v31/vf31-01…10-{390,430,768,1280}.png` (VF-31-01 to 10, four widths, no horizontal overflow).
**The V3.1 visual reference package and the supplied screenshot were not attached to this session**, so this is built from the
written brief and compared against it, not against reference pixels. No pixel-fidelity claim is made.
Tundra Arms League has no card in the preview, so its trophy icon is not shown.

## 9. Limitations
- Realtime (Brief 2) is unfinished and production Supabase is untouched; sync still falls back to polling.
- V3 VF-13 (registration impact) and VF-14 (conflict picker) are not built.
- Server-time offset needs the `Date` header; without it the device clock is used.

## 10. Rollback
Nothing changes in production. If this is later promoted and must be reverted, redeploy `dpl_3q3Es7zdqQaUZuJi3G5pLV24Sxg8`
(V3), or `dpl_9wLmbx1iEPn5UTSrzq4dmG5jSWtr` (reusable planners). No data migration is involved, so rollback needs no data repair.
