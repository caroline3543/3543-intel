# Frostdragon Tyrant V2.7 — implementation ledger

Branch: `claude/wonderful-meitner-tlisud`, started from `work/3573-frostdragon-v23` @ f9ce34d (4 commits ahead of protected production `ebe7a41`).
Production (`3573-caroline.vercel.app`) is **not touched**: no deploy, promotion, auth, secret, database or Sheets change has been made or is planned without explicit approval.

## Reconciliation of the repository against the V2.7 handover (Milestone 0)

| Area | What already exists (V2.3 branch) | V2.7 decision |
| --- | --- | --- |
| Frostdragon UI | `roster-site/src/frostdragon/Frostdragon.jsx` — registration, drag-less allocation, coverage table, scenarios (V2.3 shape) | Keep and leave untouched. V2.7 is a new guided module in `frostdragon/guided/`; the old workspace stays reachable until the preview is approved. |
| Availability, Norah primitives | `availability.js`, `norahCoverage.js` (explicit proximity edges) + tests | Kept. V2.7 `guided/time.js` re-states the same half-hour full-slot semantics (verified against A02 14:15–15:45 → 14:30, 15:00). |
| Tier Troop Power | Foundry `FoundryTab.jsx` `tierValue`/`tierScore` (T10/T11 tables, mean of three types, `null` if any type unknown) | Reused verbatim in `guided/tiers.js`. Fixture ids such as `H8` are mapped to the app label `Helios FC8`. Fixture tier values are never treated as authoritative. |
| Members cards | `src/components/players/PlayerCard.jsx` (+ `PlayerIdentity`) | Reused in the guided UI (see UI milestone). |
| Design tokens | `roster-site/src/events/eventCommandCentre.css` (`--command-*`), `src/utils/constants.js` | Reused. No new palette, no purple (team colours blue/pink/green/yellow only). |
| Isolated preview | `roster-site/frostdragon-preview.html` + `BUILD_FROSTDRAGON_PREVIEW=1` build, separate Vercel project | Reused as the review vehicle; synthetic 56/180 fixtures are bundled (they are fictional, per handover). |

## Requirement → code → test evidence

| Req | Code | Test | Status |
| --- | --- | --- | --- |
| V27-05 scoring (weights, healing, coverage, missing data) | `guided/scoring.js` | `3573-frostdragon-v27-scoring.test.js` | Engine verified by unit tests. UI pending. |
| V27-05 shortlist (targets, locks, explanations, infeasibility) | `guided/shortlist.js` | same | Engine verified. |
| V27-10 data contract (import preview, no duplicate IDs, unknown ≠ zero) | `guided/fixture.js` | `3573-frostdragon-v27-fixture.test.js` | Verified for both fixtures. |
| V27-04 workflow (shared state, stale marking, derived completion) | `guided/plan.js`, `guided/stages.js` | `3573-frostdragon-v27-pipeline.test.js` | Engine verified. |
| V27-06 allocation (teams, joint solver, greedy baseline, carry dedicated/leave shared) | `guided/suggest.js`, `guided/alliances.js` | pipeline test | Verified; solver is a bounded local search, **not proven optimal** (status reported to the user). |
| V27-07 readiness (Norah matching, gaps, donor impact, repairs, hard vs warning) | `guided/readiness.js` | `3573-frostdragon-v27-readiness.test.js` | Verified on deterministic scenarios. |
| V27-04/08 approval, immutable snapshot, draft repair | `guided/approval.js` | readiness + pipeline tests; browser test (snapshot string identical after a draft edit) | Verified. |
| V27-03 guided UI: six stages + Registration/Battle/Intelligence, guide + reading mode, Foundry-style drag, tap and Move-to paths | `guided/GuidedApp.jsx`, `guided/screens/*`, `guided/ui.jsx`, `guided/copy.js`, `guided.css` | `tests/3573-frostdragon-v27-browser.mjs` (28 real-browser checks) | Verified in Chromium at 1280 and by emulated touch; screenshots in `docs/frostdragon-v27-screenshots/`. Not yet verified on a physical phone or in Safari/Firefox. |
| V27-10 registration actions (upsert, import, attendance, snapshots, transfers) | `guided/plan.js`, `guided/fixture.js` | `3573-frostdragon-v27-registration.test.js` (7) | Verified. |

## Honest limitations (running list)

- Solver runtime (measured, this container, Node 22, single thread): suggest teams p50/p95 = 2/7 ms (56 applicants) and 4/8 ms (180); suggest alliances p50/p95 = 1–5/1–9 ms across the four strategies. Quality versus alternatives has been compared only against the greedy first-fit baseline (reported in the UI), not against an exact optimum, so no optimality claim is made.
- Drag is pointer-based (mouse/pen). Touch uses tap-select then a destination; every row also has a Move-to select. Dragging with a finger is deliberately not supported, and has not been tested on a real device.
- Touch targets: all buttons, selects and summaries measured ≥ 44 px at 390/430/768/1280 in the preview; bare checkbox inputs are 20 px but sit inside 44 px labels.
- Persistence is browser-local (localStorage). Nothing is shared between devices, and there is no server or real roster adapter yet (milestone 2); the production Events entry still uses the old Frostdragon.
- Norah matching uses same-alliance, team-membership and availability edges only. Per-rally proximity/timing compatibility is not modelled in V2.7 plans (the V2.3 `norahCoverage.js` module has explicit edges); unknown proximity is therefore not yet flagged in V2.7.
- 60-per-alliance capacity and the Capital/Spire objective names are illustrative pending rules verification (handover 02).
- No usability result exists. The 10 s / 5 s / 3-interaction / 30 s targets are targets, not measurements.

## Round 2: leader page, touch assignment, Monte Carlo audit

Requested after design review: clearer leader assignment, spire choice with strongest to the Capital, obvious substitutes, easier phone/iPad allocation, and a Monte Carlo audit.

| Request | Change | Evidence |
| --- | --- | --- |
| Clicking a person is not intuitive; want a drop bar | Every leader card has an "Assign to a job" / "Change job" select (gold on unassigned cards) and, after a tap, a tray button opening a large job sheet | browser test, phone + iPad |
| Auto-suggest leaders | Suggestion now ranks by Tier Troop Power, gives the Capital to the strongest leader available for at least half the battle, then spires in order, then fills gaps, and says why (a "Why these leaders?" list) | `3573-frostdragon-v27-leaders.test.js` |
| Leader chooses how many spires and which | "What are you attacking?" card: Capital fixed, Spire 1-6 toggles; `setSpires` action releases leaders of removed spires | leaders test, browser test |
| Obvious who can sub in | Per objective: each uncovered stretch lists leaders confirmed for all of it with a one-tap "+ name"; otherwise the closest partial cover; with no gap, ranked backups. Unassigned cards say "Can cover Capital 16:30-18:00" | `substitutesFor` tests |
| Easier on phone and iPad | Cards are `user-select:none` touch targets; tap, then "Assign to a job…" or "Move to a team…" opens a bottom sheet (portal, 48px+ buttons, searchable, invalid destinations disabled with the reason) | browser test at 390 and 820 |
| Monte Carlo | `tests/3573-frostdragon-v27-montecarlo.mjs` (full run) and a 20-trial seeded test; results in `docs/frostdragon-v27-montecarlo.json` | below |

### Monte Carlo design
Each trial, per dataset: perturb registrations (15% of players lose their confirmed times, remaining windows are dropped or trimmed, 5% of Norah answers become unknown, 10% of leader flags removed), choose 0-4 spires, build one plan with the app's suggestions and one with a naive procedure (leaders in ID order, no replacements, round-robin teams and alliances), then play the battle day 20 times with each player absent with probability 1 - attendance% (clamped 3-50%, 15% if unknown). Smart and naive plans are compared pairwise on the same trial. 300 trials, seed 1, per dataset.

| Measure (mean) | 56: smart | 56: naive | 180: smart | 180: naive |
| --- | --- | --- | --- | --- |
| Planned: Capital uncovered share of battle | 3.8% | 38.5% | 0% | 36.2% |
| Planned: Norah seats unfilled | 36.4% | 44.6% | 4.3% | 38.9% |
| Trials over alliance capacity | 0% | 0% | 0% | 62% |
| Trials with a blocking error | 0% | 0% | 0% | 62% |
| Battle day: Capital uncovered share | 22.1% | 48.4% | 11.2% | 45.7% |
| Battle day: Capital covered and Norah seats >= 90% filled | 4.7% | 7.7% | 44.4% | 6.7% |

Findings, stated plainly:
- Structural invariants held in all 600 generated plans (no player placed twice, no team/leader inconsistency).
- On the 180 set the suggestions are clearly better than the naive procedure (battle-day success +37.7 points, standard error 1.9).
- On the 56 set the suggestions keep the Capital led far better (-26 points of uncovered time) and fill more Norah seats, but the battle-day success measure is low for both and slightly *lower* for the suggestions (-3.0 points, standard error 1.2). The 56 set has too few confirmed Norah L5 players to staff five objectives, so this is largely a supply limit, not a planner fault. I have not isolated whether choosing the strongest leader first (which ignores attendance) is the cause; that is a hypothesis only.
- Battle-day success is low everywhere because the model has no redundancy beyond scheduled replacements and dedicated replacements; it shows the value of keeping reserves, not that plans are safe.
- This is a model of the supplied synthetic data with stated random assumptions. It says nothing about real alliances.

## Round 3: accessibility audit and design critique (skills: accessibility-review, design-critique)

Method: own Playwright audit (no axe-core available), computed-style contrast over every visible text node on seven screens, keyboard run-through, 200% zoom and 320px reflow, reduced motion, plus screenshot review. Not a screen-reader test; **no VoiceOver/NVDA/TalkBack run has been done**.

Fixed:
- Two `main` landmarks (shell + app) -> one.
- No skip link on a page with 100-650 tab stops -> "Skip to the planning workspace" link.
- Job/team sheet: Tab escaped the modal, page behind was live, focus was lost on close -> focus trap, inert background, Escape, focus returns to the opener.
- Focus ring missing on some inputs and the skip link -> 3px ring on all focusable elements inside the app.
- Lock button overlapped player details -> moved into the chip row.
- Guides ate the first screen on every visit -> open on the first visit to a page, collapsed afterwards ("Read page guide" always available).
- "15 of 9" read as an error -> "15 (target 9)". "Capital" chip looked disabled -> "Capital ✓ always". Step numbers "1./2." clashed with "Step 2 of 6" -> "First / Then".

Open:
- One contrast failure, 3.97:1 (needs 4.5:1): the 12px "Inf" troop label in the shared production PlayerCard on a Helios-highlighted background. Not changed, because it is shared production UI.
- 100-650 tab stops per list screen (about five per player). The skip link and Move-to selects help, but a keyboard user still tabs far; a roving-focus list would fix it.
- Drag has no keyboard form, but every drag has an equivalent (card Enter + sheet, Move-to select), so 2.1.1 is met by alternative.
- Toasts disappear after 5-7 s; Undo remains in the header (2.2.1 not fully met for a user who needs longer).

## Round 4: V2.6 strategy reconciliation

V2.6 handover read in full and merged where it does not conflict with V2.7. All V2.6 game mechanics (spire names Life/Shield/Dragonbane/Blade, buffs, durations, beneficiaries, Tyrant credit rule) are **provisional and unverified**; the UI labels them so.

| V2.6 requirement | Code | Test |
|---|---|---|
| Capital optional; exactly four spires; any of 32 subsets, including none | `plan.js` `OBJECTIVE_CATALOG`, `setObjectiveActive`, `setCapital`, `setSpires` (1-4) | leaders.test: "all 32 objective subsets", "capital-only and four-spires-only" |
| Each objective shows buff, duration, beneficiary, purpose (provisional) | `Objectives.jsx` `Strategy` "About" details | browser: strategy checks |
| Support jobs: Dragonite, reinforcements, flexible, personal points | `plan.support`, `setSupport`, `hasScope` | "empty plan never ready; support or personal points valid" |
| Empty plan never ready; support-only needs no leaders/teams | `readiness.js` `strategy:empty` error; `stages.js` `teamsReady` | same |
| Removal shows impact, cancel changes nothing, confirm archives, re-enable restores safely | `objectiveImpact`, `plan.inactive` | "removal preview, cancel, confirm archives..." + browser (5 checks) |
| Tyrant candidate warning when not Capital primary (ackable) | `plan.tyrant`, `setTyrantCandidate`, `tyrant:<id>` exception | "Tyrant candidate ... ackable warning" |
| Potential spire buff beneficiary from the primary's team alliance, not guaranteed | `Strategy` details | manual |

Not done / open: V2.6 describes seven stages starting with Strategy; V2.7 has six and says it supersedes conflicting navigation. I kept six stages and put Strategy at the top of the Leaders page. A separate seventh stage needs a user decision. Combined buff summary stays at Approval (not built). A Dragonite message template is not built. Results: 810/810 unit tests, 57/57 browser checks, Monte Carlo 0 invariant violations.

## Round 6: Registration and combined Teams and allocation
- Participants step renamed **Registration**. Applicants are shown as Applied / Shortlisted / Reserves / Rejected (new `applied` state in `setParticipantState`). Rally leaders are chosen on the same step: a "Rally leader" menu on each shortlisted row, plus a Rally leaders view with the existing coverage, replacement and flexible-support tools.
- Teams and Allocation are one step, **Teams and allocation**: each team card has a "Fights in" alliance menu, and an Alliances view (suggest, compare, spire buffs, capacity) sits beside the Teams view.
- Five steps (0 Strategy, 1 Registration, 2 Teams, 3 Readiness, 4 Approval). The old registration data-entry tool is now "Applicant data" under More tools.
- Evidence: 776 unit tests, 82 browser checks (15 new) and the 4-viewport screenshot gates (no overflow, no small targets) pass. Not yet tested on real devices.
