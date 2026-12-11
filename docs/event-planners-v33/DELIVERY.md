# Reusable Event Planners V3.3: delivery

Package inputs: `IMPLEMENTATION.md` (engineering contract), `reference.html` (visual reference), `README.txt`.
The reference is illustrative; its data is not real.

## What changed

| Area | Change |
| --- | --- |
| Team identity | `plan.teamMeta {teamId:{name,colour}}`, mirrored into legacy `teamNames`. Team ids stay the existing slot-scoped keys, so renaming or recolouring cannot move anyone. |
| Operations | `src/services/teamPlanning.js`: identity, reset, move, bulk move, swap, swap teams, lock, leader, resize, apply-balance, review-vacancies, undo. Entry point `runTeamOp`, reachable through `updateEventPlanner(..., {teamOp})`. |
| Concurrency | Every allocation op carries `expectedRevision`. A stale one is refused with no change. Ops are idempotent by id. `teamRevision` and a bounded `teamHistory` (40) live on the slot. |
| Undo | Operation-specific. Reverts a player's keys together, only where nothing changed them since. Otherwise it says why and changes nothing. |
| Balance | Even or custom strength (weights become shares), optional size targets, only-unassigned, pre-selected leaders. Preview shows before/after, moves, unassigned, missing power, split preferred pairings, and infeasible reasons. Apply is atomic against the base revision. Even mode with no size target still uses the existing preference-aware balancer. |
| Registration changes | Withdrawal no longer erases an allocation silently. `teamVacancies` records team, leader seat and building until reviewed. Newcomers and substitutes are listed. Nothing is assigned for the organiser. |
| Readiness | Blockers (no team, deregistered but assigned, no building) are separate from optional warnings (power not recorded, no leader, no battle time, unreviewed players). |
| Announcements | Compact and detailed. Built from the current plan and custom names, editable, marked stale when the plan or identity changes, copied only on the button. |
| Sync wording | "Saving/Saved on this device" is confirmed only when the operation appears in the plan handed back by the host. "Synced" is shown only when the host reports it (`syncState`). Sandbox hosts never claim it. A dropped write shows "Save failed". |
| UI | `TeamsWorkspace.jsx` + `teamsWorkspace.css` replace the Teams view. Buildings, share messages and Canyon use the same names and colours. |
| Server validation | `teamMeta`, `teamRevision`, `teamHistory`, `teamVacancies` validated in `roster-site/server/eventPlannerValidation.js`. |
| Duplication | `teamMeta` is copied by value with the existing "team names" option. Revision, history and event power are not copied. |

## Verification (all run in this session)

- `npm test`: 1279 tests, 1279 pass (20 new, `tests/3573-v33-team-planning.test.js`).
- `node tests/3573-v33-teams-browser.mjs` after `cd roster-site && BUILD_PROFILE_FIXTURE=1 ../node_modules/.bin/vite build`: 9/9 pass.
- Importer suites re-run against this build: `3573-import-reliability` (15), `3573-import-persistence` (9), `3573-import-visual-fidelity` (6) all pass.
- Screenshots: `screenshots/` (32 images; states new, preview, prepared, edit, changes, review at 390, 430, 768, 1280, plus the walkthrough shots).

## Four leader workflows (actual outcomes, from the browser run)

| Profile | Task | Result |
| --- | --- | --- |
| A. Novice, incomplete roster (390px) | 12 combatants, 5 without power. Create 3 teams, review, open buildings | Counts read "12 combatants · 0 assigned · 12 unassigned · 5 players have no power recorded". Preview created no teams. Apply gave 3 teams totalling 12. Review shows no blockers and an optional power warning. Buildings opens. Passed. |
| B. Veteran, custom balance + undo (1280px) | 28 combatants. Custom weight Blue 2, lock, make leader, try moving the leader, rebalance, move and undo | Leader move was refused until resolved. The locked player stayed through a rebalance. Undo restored only the last move. Passed. |
| C. International mobile (430px) | Rename to a 33-character mixed-script name, pick a colour, copy a detailed message | Duplicate name refused and Apply disabled. Nobody moved. No horizontal overflow. The clipboard held the custom name. A hand edit survived and was marked stale after a move. Buildings show the name. Passed. |
| D. Replacement, withdrawals and conflict (768px) | A second organiser withdraws a player and edits locks while a preview is open | "1 registration change" with the lost space and building. Only that player left a team. The stale preview disabled Apply. A dropped save showed "Save failed", left the player in place, and a retry succeeded. Passed. |

Scores are not reported: the run is pass/fail only.

## Deviations and remaining limitations

1. **Stable ids are not newly minted.** The contract asks for stable ids with mapped references on duplication. Existing ids (`Blue`…`Teal`) are already slot-scoped and opaque to names/colours, so they were kept, and identity is copied by value. Changing to minted ids would break the deployed edge-function validator and every stored plan.
2. **Edge function not redeployed.** The `caroline3573-workspace` function has its own validator. It was not changed or redeployed (production untouched). Unknown plan keys are expected to pass, but this is unverified against the deployed function.
3. **Concurrency is tested at the operation level and in a simulated host.** The two-organiser cases use the pure operations and a sandbox host hook. They were not run against two live shared sessions.
4. **No WebKit/iOS run.** Chromium only.
5. **Light theme and dynamic text.** The app has no light theme to follow, so none was added. Sizes are in px, as in the reference. Reduced-motion is respected.
6. **Teams 3–6 plus 2.** The existing 2–6 range is kept; the contract says 3–6 "where existing rules permit".
7. **Drag and drop for teams is not offered**; Move, Swap and bulk Move are the touch-friendly path. Buildings still has drag and drop.
8. **Older browser suites** (`event-planner`, `planner-layout`, `paste-squads`, `event-lifecycle`, `attendance`, `command-centre`, `frostdragon-v3-registration`, `adaptive-layout`) fail identically on the untouched base commit `d483e95` (they target UI that no longer exists, or need a bare `playwright` import). They were compared base against branch, not fixed.
9. **Handover notes and a "recent activity" feed** from the contract are only partly covered: the history exists as `teamHistory` and drives Undo, but there is no activity list in the UI.
10. Uncertain import matches keep the existing review flow; this change did not alter it.
