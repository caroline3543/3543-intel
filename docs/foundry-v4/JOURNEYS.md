# Simulated leader journeys (automation, not human research)

Script: `tests/foundry-v4-journeys.mjs` (Playwright, synthetic data, local build of the flagged preview). Every result below is from that script. **No human has used this preview, so the "next action identifiable within five seconds" requirement is NOT verified.** A moderated test with real leaders is still required.

| # | Journey | What the script does | Result |
|---|---|---|---|
| 1 | Novice, empty event | Opens an event with no players; follows the single next-action button label to the end of planning | First action is "Add players". With the sample roster, the labels advance Set building priorities > Plan main battle > Generate teams > Review battle plan, then Share. PASS |
| 2 | Expert, custom strategy | Adopts the recommended strategy, reorders Boiler Room, generates and applies teams | Custom order and teams persist, with per-section revisions. PASS |
| 3 | Mobile organiser, reuse and bulk review (430x932) | Selects all shown players, picks a category, Save & next | 30+ entries recorded in one save; no horizontal overflow. PASS |
| 4 | Co-organiser resumes | Opens saved state after a reload; sync-state screenshots incl. conflict state | Saved strategy restored. Real two-browser conflict resolution is covered only by reducer tests (`tests/foundry-v4-persistence.test.js`), not by this script |

## Friction found and what was done
- The script's first run hung on a button that did not exist (selector error in the test, not the product). Fixed the selector and added short timeouts.
- Plan stage shows the next action "Plan main battle" until the main plan is confirmed, even while the organiser is looking at the Plan tab. This follows the readiness rules (one action, earliest unfinished task). Left as is; worth observing with real users.
- Transient "Team updated / Undo" toast can cover the top of the first plan message on a 390px screen for a few seconds. Not changed.

## Design/UX/copy review pass (applied)
Fixed: battle time missing from player messages; clipped gold "Create teams" and the competing Teams action (the V4 bar now follows the current tab: Generate teams on Teams, Review/Share on Plan); toast cleared on workspace change and lifted above the bar; Review section tabs wrap; ties shown as `1=`; stage status uses ✓/◐/○ shapes, not colour alone; workspace tabs stay visible on scroll; Priority mode shows per-team targets and a unit note instead of a "power difference" warning; legacy gold buttons and orphaned Buildings/Review plan links removed from the V4 Teams screen; flagged builds give the app shell the V4 palette. Copy: "Building priorities" title, tie explanation, "players gathering", "Generate teams" everywhere, plain headings in player messages, standing instruction line and team corners restored.
Not changed: the preview-only banner and sample app header still take space at the top of the harness; real-shell header compaction needs the real app shell.

## Screenshots
`docs/foundry-v4/screenshots/` (Players, Strategy, Teams empty/preview/applied, Plan, Review at 390/430/768/1280; empty, conflict and sync states at 390). Automated checks at all four widths: no horizontal overflow, no visible control under 44px.
