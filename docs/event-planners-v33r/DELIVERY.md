# Reusable Event Planners V3.3 — Corrective Refinement

Branch `claude/event-planners-v3-3-refinement-86dwza`. Nothing is deployed to production. No database migration.

## 1. Why power showed "0.04M"
`TeamsWorkspace.jsx` formatted every power with a Canyon-Clash-style helper (`value/1e6` → "M"). Foundry values are stored **in thousands already** (Blue = 35,421), so 35,421 became "0.04M". Stored values were always correct and are never multiplied or converted.
Fix: `src/services/troopPower.js` `formatTroopPower(value, kind)` — Foundry = exact comma-separated integer (en-NZ), Canyon Clash = unchanged M/B formatting. Missing power renders "Not recorded" and is excluded from totals (never zero).

| | Before | After |
|---|---|---|
| Blue | 0.04M | 35,421 |
| Yellow | 0.04M | 35,306 |
| Difference | not shown | 115 · 0.3% of strongest ((strongest − weakest) ÷ strongest) |
| Kaiba | 13.47K | 13,467 |

Pipeline audit (manual entry, TSV, screenshot import, shared record, aggregation, balancing, move/swap): covered by `tests/3573-v33r-troop-power-and-planning.test.js` (18 tests). Players are de-duplicated by id when totalling, so nobody is counted twice, within or across legions.

## 2. Shared power between Legion 1 and 2
Power is read from the per-event shared record (`foundry.eventPower`, keyed by event + player id) with legacy per-legion values as fallback. Edits in either legion update the shared record; blank imports never erase it; registration, teams, names/colours, leaders, locks, buildings, times stay per-legion; new/duplicated events start blank. Verified by unit tests with power recorded on Legion 1 only and teams on Legion 2. Existing records are untouched.

## 3. UX audit findings → refinements
Findings: permanent "Sharing changes…" banner that never cleared; "Ready" contradicting "Assign buildings"; three competing primary actions; oversized header and controls; repeated explanations; permanent success banners; ambiguous sync vocabulary.
Changes: compact header (22px title, Beta, battle date/time, prep status, one sync chip, "Event options" menu, one control row); one adaptive primary action (Create teams → Apply teams → Review changes → Assign buildings → Review plan → Share plan); horizontal comparison bars on a common scale with exact values and disclosure of unrecorded players; collapsible team cards (colour dot, chevron, whole-header tap target, pencil "Edit team", language chips); 48px player rows with exact tabular power, lock icon and overflow menu; move/swap/bulk with exact projected impact and leader decisions; non-destructive rebalance preview with stale detection; contextual Undo toast; team customisation (palette, picker, HEX, duplicate-name and contrast checks, reset; stable team ids); announcements include the battle time and current names.

## 4. Copy
Teams applied→Teams updated; Undo teams applied→Undo; Sharing changes…→Syncing…; Up to date→Synced; Not shared yet→Saved on this device; No organiser assigned→No organiser; Regenerate→Update message; Copy team message→Copy announcement; shared-power explanation moved into contextual help. One save vocabulary: Saving… / Saved on this device / Syncing… / Synced / Sync failed / Couldn't save. "Synced" only after shared-storage confirmation; Retry on failure; local edits survive a failed sync.

## 5. Four-leader walkthroughs — AUTOMATED ONLY
`tests/3573-v33r-teams-browser.mjs` scripts Playwright runs as four profiles (A first-time, B experienced, C international mobile, D replacement). **These are not tests with real people**; no human usability results exist. Results: 7/7 pass (first run found stale selectors and a duplicate Apply button — fixed; light-theme page background was unreadable — fixed).

## 6. Test results
`npm test`: 1313 pass, 0 fail. Browser suite above: 7/7. Responsive/theme screenshots (390/430/768/1280, dark+light) in `screenshots/`, asserting no horizontal overflow and ≥44px targets.

## 7. Limitations
- Light theme is opt-in (`data-planner-theme=light`) and covers the planner; the app shell, Players and Buildings tabs remain dark-only.
- Custom balance targets and expansion state are stored per device, not shared.
- The "plan reviewed" stage is local to the device.
- Legion power only shares when both legions have dated slots for the same event key.
- Compact import sources such as "13.47K" can only be expanded to 13,470; the true exact value is unrecoverable.
- Hosted Supabase suites and the older `event-planner`, `planner-layout`, `event-lifecycle` browser suites were not run (they predate V3 and look for controls absent at the branch baseline).
- The previous `tests/3573-v33-teams-browser.mjs` was replaced by the new suite.
