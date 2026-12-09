# Compare V9.1 — delivery report

Branch `claude/compare-v9-1-implementation-m3nar4`. **Nothing has been deployed. Production is unchanged.**

## 1. Verified baselines
- Production (Vercel project `3573-caroline`) serves deployment `dpl_HW3SuxThNEdpEgBD2gbGT8LJ2Les`, commit `58caf90` on `claude/intelligence-v8-implementation-ctcbn6`. The branch handed to this session was `main`, which has no `roster-site`, so the work branch was reset onto `58caf90`.
- Before changes: 806 node tests passed, both builds passed. After: 832 node tests pass, build passes.
- Previous production `dpl_Fib3hdvTFGK4sk7xCs64rnHajqqG` remains the rollback target.

## 2. What was built
All domain logic is pure and lives in `roster-site/src/compare/`; one engine serves every source type.

| File | Purpose |
|---|---|
| `sources.js` | Stable source ids, catalogue (own, tracked, looked-up, snapshots, checkpoints, collections, event teams), one resolver, naming/search |
| `troops.js` | Per-type Helios status (yes / no / unknown), matching by three-valued logic |
| `furnace.js` | Six display bins, individual levels retained, unknown/unsupported separate |
| `power.js` | Two-decimal display, calculations on raw values |
| `labyrinth.js` | Top-10 per roster, unavailable positions, warnings, de-duplicated combined ranking |
| `engine.js`, `report.js` | Single analysis feeding both the page and the copied report |
| `state.js` | Device-local selection, recents, one-shot requests from other workspaces |
| `ui/*` | Workspace, picker, Furnace, Helios, Power, Labyrinth, report dialog, `compare.css` |

Existing code changed: `svs/SvsComparison.jsx` (States kept; Alliances now uses the shared workspace; the old two-box Alliances mode and `IntelCompare.jsx` were removed), `intelligence/compare.js` (adapters now carry troop status and Labyrinth scope), `site.jsx` (opens Compare on request), entry points in `AllianceSetup.jsx` (Members), `AlliancesView/SnapshotsView/SnapshotDetail` (Intelligence, saved rosters) and `tal/Legions.jsx` (Events).

## 3. Helios correctness
Each troop type is yes / no / unknown. A player is **confirmed** for a rule only if the rule holds for every way their unknown types could resolve; **possible** if it holds for some. Only confirmed players are counted; possible players are shown as "could match". So a player with confirmed Infantry and Marksman and unknown Lancer counts in total Helios and inclusive Infantry + Marksman, but not exact Infantry + Marksman and not "exactly two", and is reported as incomplete. One confirmed type plus two unknown is never "exactly one". Confirmed zero and zero-with-unknowns are worded differently. Tests: `tests/3573-compare-v91.test.js`.

## 4. Data-source limitations (important)
- **Troop types exist only in our own Members records and in troop tiers typed into Intelligence.** The game-service alliance lookup returns no troop data, so looked-up and tracked alliances without manual tiers show Helios as unknown, never zero. Where a roster has none recorded, the page says so.
- **Individual Labyrinth scores** come from the published state top 100 (and own-state profile data). Alliance roster responses carry no score. Rosters with fewer than ten scores show the available scores and "Unavailable" positions; nothing is estimated. The live provider was not reachable from this environment, so live responses are unverified; the preview uses synthetic data. Warnings appear for mixed leaderboard types, differing states, and observations more than a week apart.
- Furnace labels above FC8 (FC9, FC10) are outside the six approved categories and are reported separately ("above FC8"), not folded into FC8.
- "Own battle teams" and "event registration teams" are covered by the Events legion teams plus Intelligence registration snapshots/collections. Other battle-planner structures are not wired.
- Selection and recent comparisons are stored in this browser (like other workspaces). No new infrastructure and no cross-device sync was added. Looked-up external alliances are held for the visit only and must be looked up again after reload (the page says so).
- Refresh updates tracked alliances through the existing Intelligence refresh (append-only observations) and re-looks-up external ones. Own alliances refresh from Members; saved teams never change. On failure the previous data stays, the affected alliance is named and Try again is offered.
- The app has no light theme switch today. Compare styles use CSS variables with a `data-theme="light"` variant, but it has not been exercised in a real light app.

## 5. Tests
- Node: 832 pass, 0 fail (26 new in `3573-compare-v91.test.js`: Helios partial data, all seven combinations, inclusive/exact, count modes, furnace reconciliation and unknown separation, two-decimal power with raw maths, Labyrinth gaps, overlapping rosters, same tag in different states, report accuracy, persistence failure, request hand-off).
- Browser (`tests/3573-compare-v91-browser.mjs`, run against `BUILD_COMPARE_PREVIEW=1` build): 122 checks pass, covering the flows plus widths 320, 375, 390, 430, 600, 768, 834, 1024, 1194, 1280, 1440 with sidebar expanded and collapsed: no page-level horizontal overflow, controls at least 44px, Helios controls beside results once the content area is 760px wide.
- Not covered by automation: real screen-reader testing, real touch devices, light theme, live provider data, authenticated production behaviour.

## 6. Screenshot evidence (`docs/compare-v91/`, synthetic data)
iPhone portrait 390, narrow iPad 600, iPad portrait 834, iPad landscape 1194, desktop 1440 (full page); source selection; Helios troop types inclusive and exact; Helios number of types; missing-information; report preview.

## 7. Visual fidelity assessment
My first assessment (by eye, before production) was wrong: the live page kept the legacy States header and tab bar above the new workspace and used heavier tiles, boxed chart columns and a two-column power grid. A side-by-side pass against the reference (1280 and 390) then corrected it: the legacy header and tab bar are hidden in Alliances mode; the page now has the reference's Compare title with Share report, one States/Alliances/Change/Refresh toolbar, source chips, underlined shortcut links, an open wide furnace chart with gridlines, large axis labels and a band highlight on the selected group, group chips and a compact unclassified note, slim Helios text, single-column slim power bars, and a compact Labyrinth footer. Remaining deviations: the prototype sidebar shell is not copied (the real shell is used); source dates and the Labyrinth scope note sit in collapsed details; narrow-width Labyrinth scrolls locally. The corrected build is **not deployed**; production still serves the earlier build and needs fresh approval.

## 8. Accessibility findings
Keyboard-operable dialogs (native dialog, focus return), visible focus ring, aria-pressed on all toggles, chart columns are buttons with spoken summaries, a full table alternative for the furnace chart and a data table for the Labyrinth chart, polite live regions, reduced-motion respected. Known gaps: no assistive-technology run; chart hover tooltip is pointer/focus only; contrast checked by design tokens, not measured in light theme.

## 9. Remaining items and decisions for you
1. Preview deployment was **not** made (a new Vercel project counts as new infrastructure). Build with `BUILD_COMPARE_PREVIEW=1 vite build` serves `compare-preview.html` if you want an isolated preview project like the earlier ones.
2. Production deployment: **not approved, not done.**
3. Decide whether troop tiers should be collectable for tracked opponents in Intelligence more prominently, since that is what makes opponent Helios figures non-zero.
