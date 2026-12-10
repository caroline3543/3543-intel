# Frostdragon Tyrant V2.3 implementation ledger

## Phase 0 evidence

- The final handover archive passed ZIP integrity checks and contains 40 files, including 26 screenshot states. The final refinements, Members reference and existing app design system govern conflicts with the reconstructed prototype.
- Vercel production alias 3573-caroline.vercel.app resolved to READY deployment dpl_9vyhRpWVuP61ejyqrruMdR6Cq8Bp from work/3573-backend-phase-3 at ebe7a412ae9d3308e32e5c4a4668643418f98550. The remote branch matched. Default main and staging-3573 point to different revisions. The dedicated feature branch starts at the production revision.
- The deployed project uses roster-site. Existing entry points include api/session.js, api/workspace.js, api/lookup.js, api/tal-sheet.js and api/player-spreadsheet.js. The roster-site Vercel configuration schedules player spreadsheet refresh at 03:34 UTC. Existing workspace code and schema are starting points for Frostdragon, with live compatibility still to verify.
- The publisher documents up to 60 eligible combatants per qualified alliance and a nominal Sunday capital battle from 12:00 to 18:00. State 3573's current match, eligible alliances, exact deadlines and opponent field coverage still require verification. Source: https://centurygames.helpshift.com/hc/en/64-whiteout-survival/section/1536-frostdragon-tyrant/
- The roster-site build passed with a chunk-size warning. The local reference smoke test could not launch because the installed Chromium wrapper points to a missing binary. The Playwright browser CDN download was blocked. No new screenshots or design score are recorded.

## Requirement status

| Requirement | Iteration | Acceptance | Status and evidence |
| --- | --- | --- | --- |
| P01 Event setup | 1 | A01 | Pending |
| P02 Public registration | 1 | A01 A02 A11 | Partial. Exact window normalization tested in 911f0c4. Registration and privacy gates pending. |
| P08 Sheets and local persistence | 2 | A10 A11 | Pending |
| P03 Manual allocation | 3 | A02 A03 A04 A12 | Partial. Confirmed and partial slot calculations tested in 911f0c4. Roster UI and validation pending. |
| P09 Solver and scenarios | 4 | A05 A06 A07 | Partial. Concurrent joiner matching tested in 911f0c4. Joint solver and scenarios pending. |
| P04 Transfers | 5 | A08 | Pending |
| P05 Intelligence | 6 | A09 | Pending |
| P06 Battle plan | 7 | A06 | Partial. Unique matching, compatibility uncertainty and cross-alliance exclusion tested in 911f0c4. Battle workflow pending. |
| P07 Attendance and release | 8 | A12 A13 A14 | Pending |
| R01 Event home | 1 | A15 | Pending |
| R02 Five workspaces | 1 | A15 | Pending |
| R03 Adaptive cards and coverage | 3 | A15 | Partial. Coverage primitive in 911f0c4. Charts and cards pending. |
| R04 Battle handovers | 3 | A15 | Partial. Exact handover calculation tested in 911f0c4. Drilldown and role impacts pending. |
| R05 Strategy presets | 4 | A15 | Pending |
| R06 Returning profiles | 1 | A15 | Pending |
| R07 Contextual candidates | 4 | A15 | Pending |
| R08 Change impact | 4 | A15 | Pending |

No iteration has passed its gate. There is no preview or release candidate.

## Local workflow evidence

- Browser restored using the Chromium 131 binary from the npm `@sparticuz/chromium` package in scratch. The stock system path was an empty target and the Playwright CDN denied the download. The Vite server and Chromium had to run in the same shell execution context for loopback access.
- Local Chromium fixture checks passed at 390, 430, 768 and 1280 CSS pixels. Tested Events entry, event settings, manual registration with a roster identity match, an exact availability window, allocation, handover, locking, reload and page overflow. Captured allocation screenshots at all four widths in scratch. Fixtures exercise real components with synthetic data. Hosted, full-app chrome, accessibility and visual rubric gates remain open.
- Roster-site build passed with the existing bundle warning. Full suite: 750 passed, one skipped, zero failed.
- P01/R01/R02 partial. The Events entry opens the settings and home workflow with configurable UTC dates, local deadline display and a live countdown. Transfers and Intelligence remain unavailable. Settings are local to the browser.
- P02/R06 partial. Existing app player data can match a manual registration by explicit game ID. Unknown availability and exact multiple windows are distinct. Duplicate IDs are rejected. Public submission, verified returning identity, localization and the full required form are pending.
- P03/R03/R04/R07 partial. Reused Members cards, local drafts, search, selection, lock, atomic swap/undo, headcount curve, interval table, exact handovers and headcount move/swap options. The full metrics, filter, responsive roster and allocation contracts remain pending.
- P09 partial. Named local scenarios can be saved and loaded and list per-alliance coverage minima. Joint optimisation, full comparisons and approval remain pending.
- P06 partial. Battle readiness accepts time-bounded rally groups, leaders and explicit joiner compatibility and shows concurrent unique matching. Objective assignments, group roles, templates and operational checks remain pending.
- P08/P04/P05/P07/R05/R08 remain open. No approved roster or production writes were made.

## Preview and integration boundaries

- The publisher describes zone-ranked alliance enlistment and distinguishes it from individual combatant dispatch. State-specific deadlines and qualification evidence are still needed.
- Whiteout Stats documents state-and-tag alliance rosters and player lookups. The existing app stores Labyrinth rank and score in provider rankings, including missing values. Live completeness and snapshot timing for the actual opponents are unverified.
- The existing lookup route requires app authentication. The independent upstream route uses a server-side key and shared quotas. The existing authorised workspace and spreadsheet endpoints do not establish a public roster feed. A no-login preview needs a verified public-field source or a separately scoped, cached, rate-limited projection, with no production credentials in browser code and no dependency on production writes.
- Public registration requires a separate event-scoped submission store and receipt-based correction flow. Existing private workspace and spreadsheet paths cannot serve anonymous requests. A dedicated event workbook, isolated credentials, protected computed fields and revision-based merge are outstanding. No qualifying Vercel preview was shared.

## Isolated hosted workflow preview

- Baseline 3cbc558. Added a standalone static Vite entry using the existing Frostdragon workspace and Members cards. The separately created Vercel project has no connection to the production project, API routes, secrets, Google Sheets or shared storage.
- Deployment dpl_4WNsXsCnqEmwZREDd6F6ja3LMovr serves https://3573-frostdragon-workflow-preview-rhtdwiozx.vercel.app/. The Vercel API classified it as the isolated project's production deployment. The State 3573 Caroline production project was not promoted or changed. A cloud Chrome session opened the deployment directly and showed the workflow without authentication.
- Preview input accepts a local State 3573 JSON snapshot with provenance and retrieval timestamp. Validation rejects wrong state, duplicate IDs and invalid timestamps. It rebuilds the exposed game-stat fields from an allowlist, dropping private extra fields. The selected file is processed in browser memory. No fixture or real player dataset is bundled.
- Whiteout Stats documents a server-side API key, cached responses up to one hour old and limits shared across all keys on one Discord account. The existing authenticated lookup and its server-side quota guard are unsuitable as an anonymous passthrough. Public redistribution terms and a separate preview credential or approved export remain unverified. Real-data acceptance remains open.
- Initial visual review: reused the Members card typography, avatar rendering, troop chips and Helios treatment; preview title scale adjusted to restore hierarchy. The source banner adds vertical height, especially on mobile, and can be collapsed. The desktop allocation still needs side-by-side team panes, multi-metric coverage and a richer player timeline. Real avatar and troop-tier comparisons remain unverified without a permitted dataset. No 95/100 score claimed.
- Regression suite: 752 passed, one skipped, zero failed. Two feature-specific snapshot validation tests were added.

No iteration gate is closed by this preview. All remaining requirements and production approval gates continue to apply.

## Registration correction and scenario application

- P02 partial: organiser can edit the existing response by immutable game ID. Corrections to name, Norah L5 confirmation and exact windows preserve assignment and lock. Duplicate registrations and invalid windows are rejected.
- P09/R08 partial: applying a saved alternative uses current event settings and registration evidence, retains new candidates and rejects changes to locked assignments, removed alliances and exceeded capacities. Historical coverage minima are labelled as save-time figures. Approved roster revision workflow remains pending.
- Added three focused tests for correction integrity, scenario application against newer registration evidence and incompatible scenario rejection.
