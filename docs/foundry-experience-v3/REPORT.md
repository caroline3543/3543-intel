# Foundry Experience V3 — implementation report

- **Branch:** `foundry/experience-v3`, built on `foundry/experience-v1` (`9c2c04d`)
- **Production:** unchanged. `3573-caroline` still serves `d8c6543`.
- **Preview:** isolated Vercel project `caroline-3573-foundry-programme-preview`, no password. Sample data only; nothing syncs to the live workspace.

## Verified changes

### M1 — Global interface and Strategy
- Each workspace has one gold primary action in a footer (sticky on phones). Blocking attention shows as one line with a link. Advisory items never appear in the footer.
- Strategy has three essential decisions:
  - Battle strategy (Balanced is recommended)
  - Building teams stepper
  - Boiler gathers after 30 min
- A summary line restates the choices. "Customise strategy" holds:
  - dedicated gathering/looting teams
  - strength target
  - exact player counts
  - priorities
  - points calculator
- Planning-mode and guidance selectors were removed. Guidance moved to the ••• menu as a per-device setting.
- "Edit players" is no longer a second gold primary.

### M2 — Teams and map
- The battlefield map opens by default:
  - collapsible on phones, with the choice remembered
  - always open at 768px and wider
- A "Map layers" select replaces the segmented mode control. "Expand" opens a full-screen map.
- Teams shows a "Building coverage" map inside the balance panel.
- The Teams primary action is "Continue to battle plan".
- Power caveat: "Recorded power excludes N players. Totals and targets are provisional."

### M3 — Timeline, editing and Review
- Explicit handover connectors on the giving block: → Team, ? Decide, − Undefended, ! Handover.
- Teams without building duties show "No building responsibilities" instead of an empty lane.
- The 30-minute choice for buildings the gathering team leaves is a single state. The timeline, the map and the instructions read the same value.
- Review opens with readiness (Needs attention / Roster incomplete / Ready). Everything else is collapsed:
  - "Worth reviewing" for non-blocking items
  - intentional decisions
  - battle timeline
  - team communication and backup leaders
  - replacement
  - handover notes
- "Record as shared" says it is your confirmation only.

### M4 — Copy, accessibility and regressions
- **Replacement:**
  - It now clears the departing player's vacancy, so no separate decision is left behind.
  - The toast confirms only after the change appears in the plan ("Ivo replaces Lumen on Pink. Other teams are unchanged."). Otherwise it says nothing was changed.
- **Gathering instruction:** when the handover is left to the commander, it now reads "…and gather, following commander handover instructions." (approved COPY.md wording).
- **Tablet timeline:**
  - Horizontal scroll restored at 768/1024; the page no longer scrolls sideways.
  - Fixed the sticky axis covering the Blue lane.

## Test evidence
- **`npm test`:** 1325 pass, 7 fail.
  - The same 7 fail on untouched `9c2c04d`. Packages such as `xlsx` are missing because the npm registry is blocked in this workspace.
  - New `tests/foundry-experience-v3.test.js` covers:
    - replacement resolves its vacancy and leaves other teams unchanged
    - handover drives resolve, timeline and instructions together
    - Foundry 13,467 integer power with Canyon kept separate
- **Browser checks:** `browser-checks.json` and `screenshots/`.
  - 34 headless-Chrome screenshots: all five workspaces at 390, 430, 768, 1024, 1280 and 1440, plus conflict-Teams and incomplete-Review at 390 and 1280.
  - Result: no horizontal page overflow, no controls under 36px, no JS errors. The only console error is a missing favicon in the static harness.
- **Simulated workflows:** `workflows.json` and `screenshots/workflow-*.jpg`, produced by `scripts/foundry-preview/v3-workflows.py`.

| Workflow | Width | Automation time | Outcome |
|---|---|---|---|
| First-time standard plan | 1024 | 1.9 s | Ready, 33-line instructions copied |
| First-time on phone | 390 | 2.0 s | Ready, instructions copied |
| Gathering team on phone | 390 | 5.5 s | "5 teams · 4 building · 1 gathering…", gather lines correct |
| Relationship conflict | 1440 | 0.7 s | Teams alert names the pair; Review shows Needs attention |
| Edit, undo, keyboard | 768 | 0.8 s | Connectors update, Undo restores, Enter opens editor |
| Replacement | 430 | 0.8 s | Truthful toast, other teams unchanged |

These are **scripted simulations, not human usability results.** Automation time shows the path is short and complete (no dead ends, one primary per step). It does not measure the 5-minute, 90-second, 30-second or 15-second human targets.

## Limitations
- No human usability testing has been run. The four beginner-organiser sessions in USABILITY_TESTS.md still need real participants.
- The minimum team count stays at 2 (the package suggests 3). Changing it would affect saved plans.
- The Players list is largely unchanged from V1.
- Screen-reader checks were structural (labels, roles, keyboard paths), not done with VoiceOver or TalkBack.
- The manual battlefield deployment sandbox was not implemented, as instructed.
