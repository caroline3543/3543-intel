# Foundry V4 programme — PROGRESS

Durable handoff. Resume from the last milestone marked VERIFIED. Specs: `docs/foundry-v4/{SPEC,VISUAL,VERIFY}.md`, design reference `docs/foundry-v4/preview.html`, images `docs/foundry-v4/references/`.

Branch: `claude/foundry-v4-implementation-loz8y9`. Production (3573-caroline.vercel.app) must stay unchanged. No production deploy without explicit approval.

## Decisions (stable)
- **Feature flag**: `VITE_FOUNDRY_V4=1` (build-time, set only for the V4 preview build). Flag off ⇒ the existing Foundry planner behaves exactly as before. Canyon Clash is untouched.
- **Data**: all V4 data lives under `plan.v4` of the existing per-occurrence plan slot (`workspace.foundry.eventPlans[key].v4`). It is NOT `plan.review` (that is the existing registration-review flag). Server validator (`roster-site/server/eventPlannerValidation.js`) keeps unknown fields, so V4 adds bounded validation for `plan.v4`.
- **Logic** is pure, deterministic and unit-tested in `src/services/foundryV4/*.js`; tests in `tests/foundry-v4-*.test.js` (picked up by `npm test`).
- **UI** in `roster-site/src/foundry/v4/`, wired into `FoundryTab.jsx` behind the flag: Players · Strategy · Teams · Plan · Review.
- **Preview**: new entry `roster-site/foundry-v4-preview.html` + `src/foundryV4Preview.jsx`, sandbox store (`sharedStore="sandbox"`), synthetic fixtures only, no network writes, own Vercel project with deployment protection OFF.
- **Privacy**: review data (performance, coordination, notes) is organiser-only; never in share messages (`foundryShare`) or the preview fixtures' public surface except synthetic names.

## Building reference (verified against `references/IMG_9831.png`, the Foundry Points sheet)
8 opening buildings available at 3:00 (enter ≤30s, first control ≈5:30 w/o Boiler buff): Prototype Site I/II 1200/min +6000; Repair Facility I–IV 600/min +3000; Boiler Room 240/min +1200; Central Transit Station 240/min +1200.
3 buildings at 15:00 (first control ≈16:30 with Boiler Room): Imperial Foundry 1800/min +9000; Munitions Warehouse 240/min +1200; Mercenary Camp 240/min +1200. Imperial etc. require Boiler Room.
Workshops: 24 total, two waves of 12 (15:00 and 20:00), 4800 points each (240/min for 20 min). Sheet totals: occupation 386,940 + workshops 115,200 + first-control 37,800 = 539,940.
**Discrepancy recorded**: the sheet's "Stage 2" column groups Transit Station with the 15-minute buildings, but its own notes (a i) and SPEC.md put Transit in the 3-minute opening set. Written notes + SPEC win: Transit is an opening building.
Theoretical points are not earned points; the app labels them "available", never "expected".

## M0 baseline audit — VERIFIED
- Baseline commit `878d967` (branch tip at start; 50 commits ahead of `main`, includes V3.3/V3.5 planner work and Intelligence V2). Production commit not verifiable from this session (network blocks the host); per project notes production last had `dd620d1`+. Treated as: production unchanged by this work.
- `npm ci` ok. `npm test`: **1318 pass / 0 fail** (node --test).
- Existing Foundry surface: `roster-site/src/foundry/FoundryTab.jsx` (monolith: Players / Teams / Buildings / Attendance views), `RegistrationWorkspace`, `TeamsWorkspace`, `PlannerAttendance`, `ImportPrepare`/`RosterScreenshotImport` (importer), `foundryShare.js` (share messages), `balanceEventSquads.js` (balancer; counts unknown power as 0 — V4 allocator must not).
- Services: `src/services/eventPlanner.js` (slot model, `updateEventPlanner`, 30 combatants/10 subs limits), `teamPlanning.js` (team ops, revisioned, undo, history, teamMeta colours), `eventPower.js` (shared raw power), `eventAttendance.js`, `registrationImpact.js`, `eventLifecycle.js`.
- Plan slot fields: occurrenceId, teamCount, registrations, registeredUnder, teams, assignments (player→building), teamLeaders, teamLocks, manualTeams, teamMeta, teamVacancies, teamRevision, teamHistory, powerByPlayer, review (registration review), date/time, lifecycle.
- Auth/write path: shared workspace via edge function `caroline3573-workspace`; app-level organiser authorisation; preview uses `createSandboxSaver` (no backend).
- Existing browser tests (`tests/*-browser.mjs`) need `BUILD_PROFILE_FIXTURE=1 vite build` and Playwright via `createRequire`; several older ones are stale (pre-existing, not V4 regressions).
- Migration plan: additive only. `plan.v4` absent ⇒ V4 derives defaults (recommended strategy) without writing; existing assignments (`plan.assignments`) are preserved and used as the starting point for the battle plan. No DB schema change.

## Milestones
| M | status | commit |
|---|---|---|
| M0 baseline audit | VERIFIED | (this commit) |
| M1 design foundation | VERIFIED | 7c719c0 |
| M2 strategy | VERIFIED | (see git log: 'Foundry V4 M2') |
| M3 allocation | VERIFIED | npm test 1366 pass/0 fail; browser suite incl. M3 (modes, no weights, preview-before-apply, equal spread). docs/foundry-v4/ALLOCATION.md. Role chips/replacement UI: logic + tests only, minimal UI (see limitations) |
| M4 battle plan | VERIFIED | npm test green; browser suite 33 PASS (collapsed messages, exact names, edit kept, private organiser notes). Stale-edit flag, split by line, copy-all excludes organiser notes. Floaters marked in Plan view; legacy per-player building editor kept below |
| M5 review | VERIFIED | npm test 1384 pass/0 fail; browser suite 40 PASS (bulk save, draft recovery, persistence, group validation, private notes). Attendance reuses existing PlannerAttendance unchanged. Limitation: filters are All/Combatants/Substitutes (no attended filter); provenance label is generic "Organiser" until real identity is threaded |
| M6 persistence | VERIFIED | npm test 1398 pass/0 fail; browser suite incl. sync-state and revision checks. Per-section revisions + conflict-aware merge in planner reducer (different sections never overwrite; same-section conflict keeps stored version and shows "Use mine / Keep theirs"); reviews unioned; bounded server validation of plan.v4; strategy reuse (no power/teams/attendance/messages/review) via Reuse-a-plan sheets; older clients omitting v4 keep stored data. Limitation: conflict banner verified at reducer level, not with two live browsers |
| M7 integrated QA + preview | pending | |

## Test evidence log
- M0: `npm test` → 1318 pass, 0 fail (before any V4 change).

- M1: `npm test` 1326 pass/0 fail (new: tests/foundry-v4-readiness.test.js, 8). Preview build `BUILD_FOUNDRY_V4_PREVIEW=1 npx vite build` (cwd roster-site) ok; Playwright overflow/target check at 390/430/768/1280: no horizontal overflow, 0 controls <44px. Screenshot at 390 inspected.
  - Changed: featureFlags.js (FOUNDRY_V4), teamPlanning.js (setTeamPalette, V4_TEAM_COLOURS), FoundryTab.jsx (flagged stage nav, readiness, action bar; legacy hex → `var(--fv4-*,legacy)`), foundry css files (same remap, legacy fallback keeps Canyon/flag-off identical), v4/v4.css, v4/V4Chrome.jsx, readiness.js, preview harness (foundry-v4-preview.html, foundryV4Preview.jsx, foundryV4Fixture.js, vite.config.js).
  - Run preview locally: `cd roster-site && BUILD_FOUNDRY_V4_PREVIEW=1 npx vite build && (cd dist && python3 -m http.server 4180)`, open /foundry-v4-preview.html?fresh=1. Screenshot helpers were ad-hoc in the scratchpad (Playwright via createRequire).
  - Strategy/Plan/Review views currently map to legacy views (strategy shows nothing yet) until M2/M4/M5.

- M2: `npm test` 1346 pass/0 fail (new: foundry-v4-buildings 5, foundry-v4-strategy 15). Browser suite `node tests/foundry-v4-browser.mjs` (builds preview, serves locally, Playwright via createRequire): 22 PASS / 0 FAIL, covering move buttons, owner select, whole-row mouse drag, CDP touch (quick swipe does not grab, press-and-hold drags), persistence across reload, phases, handover transfer/abandon, ignored list.
  - Logic: `src/services/foundryV4/{buildings,strategy}.js`. Catalogue verified against the points sheet (386,940 / 37,800 / 115,200 / 539,940). UI: `v4/StrategyWorkspace.jsx`, `BattleMap.jsx`, `useRowDrag.js`. Plan data: `plan.v4.strategy` (see strategy.js header for shape).
  - Rules implemented: dense rank groups by type+points (split/rejoin; different types never merge), ignored = not ranked, one owner + optional support, main carries opening forward until customised, Boiler team → gathering team (size default 4), handover transfer/defenders/abandon/decide, proposal + approval when Boiler ignored, phase-scoped warnings with problem+action, looting modes.

## Known limitations / discrepancies
(none yet)

- M3 limitation: role recommendation and targeted-replacement ranking (`recommendRoles`, `rankReplacements`) are implemented and unit-tested; UI surfaces target/actual/spread in the preview and the two modes. Only floater marking is surfaced in the Plan view; other role chips and the replacement panel remain logic-only (known limitation).


## Preview deployment (M7)
- Project foundry-v4-preview, root roster-site, env BUILD_FOUNDRY_V4_PREVIEW=1 (builds only the preview entry; no API functions, no secrets, no Supabase access). Synthetic fixture only; sandbox store in sessionStorage.
- Production 3573-caroline untouched. No PR opened.

## Review-pass fixes (after M7)
Applied the UX/UI/copy review (see docs/foundry-v4/JOURNEYS.md). Evidence: npm test 1401 pass/0 fail; browser suite 60 PASS; journeys 31 PASS, no console errors. Shell palette change applies only in flagged builds (body.fv4-shell). Preview redeployed from the new commit. Production untouched.

## Visual fidelity pass
Compared the preview at 390/430/768/1280 against `docs/foundry-v4/VISUAL.md`, `references/IMG_0281.png`, `IMG_0283.png` and the reconstructed `preview.html` (which is itself a reconstruction, so this is a token and hierarchy comparison, not a pixel comparison; the original renders were not available).
- Measured computed styles on every tab at all four widths: background #15171B, text #E3E7EE, action #A9BED7, chip background #2D333C at 11px, body 14px, title 25px, no horizontal overflow.
- Deltas found and fixed: some legacy section headings (Players) rendered at 16px instead of 18px; the primary action button was held to 44px by the touch-target rule instead of 48px.
- Not matched by design: team cards keep the existing app card style (the reference shows flatter rows); stage tabs carry small completion shapes; harness banner and sample header take space in screenshots only.
- Empty/loading/error/saved/conflict/incomplete/ready states are captured in `docs/foundry-v4/screenshots/` (empty, sync-*, conflict, teams-preview, plan, review).
- Rerun: `npm test` 1401 pass/0 fail; browser suite 60 PASS; journeys 31 PASS, no FAIL.

## Visual fidelity correction checkpoint (awaiting visual approval)
Scope: design drift only. No new functionality; strategy, allocation, handover and performance-review behaviour unchanged.
- Header: one title row (Foundry, Beta, sync, menu). Battle time, alliance, legion and organisers now sit in one collapsed line ("Sun 13 Dec 19:00 UTC · HOT · Legion 1"). The redundant status line is gone. Preview-only controls (sync state, reset) moved into a "Preview" menu in the sample tab bar; the sample app header and banner are removed.
- Strategy: one heading ("Building priorities"), one short instruction, phase switch, then the list. Buildings are grouped under "Priority 1", "Priority 2"… and matching buildings show an "Equal priority" label (no `1=` notation). Rows show name, points per minute, team chip and reorder buttons; first-control bonus and timing moved into the row's expanded detail (all scoring data kept). Whole-row dragging kept, with a grip gutter. Empty ignored section removed (shown only when non-empty, collapsed). Several warnings collapse into "N things to check". Team settings moved below the list. Map is compact by default (markers keep exact positions and team colours); "Show labels" expands it.
- Actions follow readiness and the current workspace: Players "Continue to strategy"; Strategy "Save priorities" → "Next: after 15 minutes" → "Confirm main battle" → "Continue to teams"; Teams "Generate teams" → "Continue to battle plan"; Plan "Generate teams" (if no teams, with an empty state) → "Mark plan reviewed" → "Share battle plan"; Review "Save review". Each hint says what is left.
- Players, Teams, Plan, Review: calmer summary row, one heading plus one instruction, compact roster controls, duplicate inline generate button hidden in the empty state, duplicate attendance heading and date removed, plan shows an explanatory empty state instead of an empty assignment board.
- Copy shortened (opening-buildings note, allocation hint, plan intro, looting/handover text).
- Verified: `npm test` 1401 pass/0 fail; browser suite 61 PASS; journeys 31 PASS (journey script updated for new action labels). Screenshots at 390/430/768/1280 regenerated in `docs/foundry-v4/screenshots/` and checked by eye against the approved references (token and hierarchy comparison, not pixel-perfect; originals unavailable).
- Known remaining drift: Players roster rows still use the existing roster markup (role button wraps to two lines at 390); Teams cards keep the app's card style; only layout was audited, not a human five-second test.

## Strategy workflow correction (awaiting visual approval)
A new event no longer shows a team count, team colours, building priorities or assignments as decisions.
- Sequence enforced in Strategy: 1 Teams (choose a count, check colours, confirm) → 2 Priorities (rank buildings) → 3 Assign (give each building a team) → 4 Main battle (assign the new buildings, handover, looting, confirm) → Teams tab allocation. Later steps stay locked until the earlier ones are confirmed.
- Suggested, unsaved and confirmed are labelled differently: a chosen but unconfirmed count and the default colours read "Suggested · not confirmed" (dashed); the starting order reads "Suggested order · not saved"; buildings without a team show a neutral "Assign team"; saved and confirmed values read "Confirmed", "Saved" or "All assigned". Suggested teams are only applied by an explicit "Apply suggested teams" action and only fill buildings that have no team.
- The battle map draws team colours only for actual assignments; ranked buildings without a team are neutral dashed markers ("No team"), ignored buildings are dimmed.
- Carrying the opening forward no longer assigns the three 15-minute buildings; customising the main battle no longer counts as confirming it. Reducing the team count unassigns affected buildings instead of moving them to the first team.
- Readiness and the bottom action come from these confirmed decisions only (`strategySteps`): a team count in the plan, a default list or a suggestion never counts. Allocation needs confirmed teams; Building priority mode needs a finished strategy; the plan needs a confirmed strategy.
- Existing saved strategies are preserved: a strategy with assigned teams and no confirmation flag is treated as confirmed, and "Reuse a battle plan" still copies a saved strategy only when the organiser asks for it.
- Verified: `npm test` 1408 pass/0 fail (new strategy and readiness cases); browser suite 78 PASS; journeys 31 PASS. The row-drag hook now attaches when the list mounts on a later step.

## Logic pass
Checked strategy, readiness, allocation and battle-plan logic with edge cases (unassigned buildings, count changes, empty lists, legacy strategies). Fixed:
- A team confirmation now belongs to the count it was given for (`confirmedTeamCount`); changing the count asks for a new confirmation instead of silently keeping the old one.
- The opening list can no longer be emptied by ignoring its last building (which made the suggested order reappear as if saved).
- Generating teams now waits for a finished strategy (previously an equal-power generate was possible with steps 2-4 open, against the required sequence); the bar points at the first unfinished step.
Confirmed safe: allocation and message generation tolerate unassigned buildings; legacy strategies stay confirmed.
Known, left as designed: once the main battle is customised it no longer follows later opening-assignment changes, and its confirmation is not reset by them.
Verified: npm test 1410 pass/0 fail; browser suite 78 PASS; journeys 31 PASS.
