# V3.2 — Editorial and copy refinement

Copy-only change. No attendance calculation, event identity, retention, alliance filtering, permission, conflict-protection or sync logic was altered. Internal state keys (`synced`, `saved-locally`, …) and database entities keep their names; only visible labels, titles, aria labels and messages changed.

Status: isolated preview only. Production is unchanged (still V3.1, `12f9180`).

## 1. Editorial audit (summary)

About 900 user-facing strings were extracted and reviewed. Main problems found:

- Three names for one thing: event cycle, event, battle; "Squad Balancer" vs teams; "Roster import" vs import players.
- Sync wording that over-claimed or used jargon ("Synced", "Sync failed", "Saved locally", "Review required").
- Repetition: alliance repeated in every card subtitle, a permanent seven-day-rule countdown in the collapsed attendance summary, a state-wide footnote, an empty-roster explainer duplicating the "Add players" action.
- Screenshot import led with technical OCR/prompt controls and used "needs review" for every uncertain match.
- Destructive dialogs ("Are you sure") that did not say what is cleared or kept.

## 2. Terminology dictionary (as implemented)

| Concept | Copy |
|---|---|
| Event cycle | Battle |
| Create event cycle | Plan next battle |
| Empty starting point / duplicate | Start fresh / Reuse a battle plan |
| Previous events | Event history; empty state "No past battles yet." |
| Draft | Planning |
| No active event | No upcoming battle |
| Squad Balancer / auto-balance | Teams / Balance teams |
| Pending attendance | Not recorded (summary: "Attendance to complete") |
| Absent | No-show |
| Roster import | Import players / Import registration list |
| Sync success / progress | Up to date / Sharing changes… |
| Sync pending / failed | Saved on this device / Not shared yet |
| Storage failure | Changes not saved |
| Conflict | Another organiser made a change |
| Plan organisers | Organisers |
| Check shared changes | Check for changes |
| Reset planner | Start over |

In-game terms (combatants, substitutes, legions, troop power, Helios) are unchanged.

## 3. Before and after (representative; includes removed copy)

| Surface | Before | After |
|---|---|---|
| Overview card subtitle | "<Alliance> only · …" | Date, or "No upcoming battle" |
| Overview CTA | Start next event cycle | Plan next battle |
| Overview link | Previous events | Event history |
| Attendance summary | Attendance pending · N days remaining on dashboard | Attendance to complete · 2 legions · 51 players |
| Header sync | Synced / Syncing / Saved locally / Review required / Sync failed | Up to date / Sharing changes… / Saved on this device / Another organiser made a change / Not shared yet (or Changes not saved) |
| Reset dialog | Generic confirmation | "Start over? This clears this planner’s players, teams, battle time and settings…" Keep planner / Start over |
| Rebalance | Generic confirm | "Rebalance teams? Team members will change. Locked and manually moved players stay assigned." Keep teams / Rebalance |
| Bulk attendance | Confirm attendance | Mark remaining combatants as attended (substitutes unchanged) |
| Screenshot import | OCR/prompt controls first | 1 Prepare list · 2 Match players · 3 Review; Copy instructions, Open ChatGPT; technical options under Advanced |
| Match status | Needs review / Matched | Check match / Player found |
| Conflict | Review required, "Your/Theirs" | Another organiser made a change; Your value / Their value; Keep mine / Keep theirs |

**Removed copy:** the "Your roster is empty / Import your in-game registration list…" block (the Add players action remains); the one-shared-battle explainer in the new-battle sheet; the state-wide footnote under Needs attention; "Every planner is ready or not started"; the permanent "N days remaining on dashboard" in the collapsed summary; the preview-length note in import; the lock emoji on past battles; long copy-behaviour notes in the reuse sheet.

## 4. Deliberate deviations and limitations

- **Conflict names.** The conflict UI is path-based and records no organiser identity, so it says "Their value", not "Sarah’s value". Naming the organiser would need a data change, which is out of scope.
- **Clearance countdown.** The collapsed attendance summary no longer shows the 168 h countdown (brief §8: no permanent seven-day explanation). Expanded rows still show "clears D Mon". This overrides the V3.1 spec on purpose.
- **"Historical".** Not used as a per-item label; the planner header says "Past battle · Read only".
- **Not covered in this pass:** `battle/BattlePlanner.jsx`, `QuickTour`, `ShareReport`, the exported share-report text, Frostdragon and Castle (state-wide, Beta), and a dedicated final-review "Review plan / Confirm plan / Ready for battle" flow, which does not exist as a distinct step in the app. Registration-change notification ("Registration changed") has only a generic notice. A "Planning note" feature and the compact "N organisers · N online" row exist only in the planner context bar.
- Battle duration assumption (1 h for Canyon and Foundry) is still unconfirmed.
- The V3.1 export text and internal DB names were intentionally left alone.

## 5. Simulated first-time organiser journeys

These are desk walkthroughs by the author against the preview build. They are **not** user testing.

1. **Create a Foundry battle.** Events → card shows "No upcoming battle" → "Plan next battle" opens "Plan next Foundry" with alliance, date, legions, Start fresh / Reuse a battle plan → "Create planners". Clear. Gap: the date field is UTC and says so only in its label.
2. **Import registration screenshots.** Players → Import registration list → steps line, Copy instructions, Open ChatGPT, paste, Match players → Review with Check match / Player found. Clear that extraction happens outside the app. Gap: OCR-era labels remain in the totals panel.
3. **Continue another leader’s work during a connection failure.** Header shows "Saved on this device" / "Not shared yet" with "Your changes are saved on this device."; "Changes not saved" only when device storage fails. Gap: no per-change detail view beyond the title.
4. **Update registrations after teams exist.** Registration changes prompt "Registration changed"; Teams offers Rebalance with a clear consequence. Gap: no specific "One combatant withdrew from Blue team" message; not implemented.

## 6. Verification

- `npm test`: 1125/1125 pass after updating the sync-label assertions in `tests/3573-realtime-sync.test.js`.
- `BUILD_PLANNERS_V3_PREVIEW=1 vite build`: succeeds.
- Browser suites (`tests/*-browser.mjs`) were **not** run and several assert old strings (Previous events, Squad Balancer, Needs review, Check shared changes, No show, Confirm attendance). They need updating before they can be trusted again.
- Screenshots: `docs/event-planners-v3/v32/` at 390, 430, 768 and 1280 px, 40 images (10 dashboard states × 4 widths) from the V3.1 state script against the preview build, all re-captured for V3.2. They cover the Events dashboard states only; planner, import, conflict and failure states were not captured.
- Visual fidelity: no CSS tokens changed except new import-screen rules (`.screenshot-steps`, `.screenshot-external`, `.screenshot-link`) using existing navy tokens and 44 px targets. Not compared pixel by pixel with V3.1.

## 7. Reference package comparison (second pass)

The supplied V3.2 editorial fidelity package (22 reference states) was inspected in full: README, design contract, `index.html` gallery source, 31 screenshots, `verification.txt` and the prior V3 and V3.1 packages. Its own notes say the gallery is a reconstructed reference, not a working planner, and that no visual comparison with production had been made.

**Aligned in this pass (real app, not placeholder behaviour):**

| Reference | Now in the app |
|---|---|
| "+ Plan battle" on planner cards | "Plan battle" (sheet title stays "Plan next Foundry") |
| "EVENT PLANNERS" list heading | "Event planners" (the Needs attention view keeps its own title) |
| Alliance hint "Choose your alliance to see its battles and tasks." | Same text; link now reads "View all alliances" |
| "Create HOT planners" | "Create {alliance} planners" |
| "Troop power" instead of ambiguous "Power" | Planner summary cell relabelled from "Combatant power" |
| "5 combatant places available. You can prepare teams now." | Shown under the registration summary when the roster is incomplete |
| "3 combatants still need attendance recorded." | Replaces "N combatants remaining" |
| Import totals without OCR jargon | "In list / Read / Player found" |

**Already matched before this pass:** Viewing events for, Event history, Attendance to complete, Start fresh / Reuse a battle plan, Previous battle plans and attendance are kept, 2 organisers · N online / Manage, Balance teams, Balancing preferences, No combatants yet, Not recorded, No-show, Past battle, Correct attendance, Mark remaining combatants as attended, Copy instructions, Open ChatGPT, Match players, Resume import.

**Reference states the app cannot show yet (not built, not faked):**

- **Review plan, Confirm plan, Ready for battle, Copy battle instructions.** No such step exists. A confirmation needs new persisted state and merge rules, which this editorial pass must not change.
- **"Next step" guidance card with progress segments.** Not present in the planner.
- **Registration changed / "One combatant withdrew from Blue team" / "Other teams and building assignments are kept."** The impact-review feature (V3 VF-13) was never built, so the app cannot honestly promise what is kept.
- **Named conflict values ("Sarah’s value", "Keep Sarah’s").** The conflict data is path-based and records no organiser name. The app says "Their value" / "Keep theirs".
- **Planning note** field and the Sarah-style activity line in the organiser manager. Activity history exists; a dedicated planning note does not.
- **"Check player matches" summary (Found / Check match / Not found).** The review screen uses per-player badges with the same labels, not a counts summary.
- **Dashboard "Event history / View" row** shows a count and chevron instead of a View button, to keep the existing component.

**Reference inconsistencies not copied:** the gallery header says "Saved locally" and "Not saved" while its own cards say "Saved on this device" and "Changes not saved". The app uses the card wording.

**Visual comparison:** dashboard states (10 × 4 widths) and planner states (Players, Teams, Attendance, Past battle, New battle sheet, Players on BAD; 6 × 4 widths, files prefixed `planner-`) were captured from the preview build and viewed against the reference at 390 px. Palette, card hierarchy and spacing match; the app is denser than the reference because it carries real data and controls. Not compared pixel by pixel.

## 8. Regression results (second pass)

- `npm test`: 1125/1125 pass. This includes the V3.1 four-leader concurrency test, which exercises independent organisers editing in parallel.
- Browser suites (10 that assert renamed strings): all failed here. One of them (`3573-command-centre-browser.mjs`) was re-run against V3.1 (`12f9180`) in a separate worktree and failed identically waiting for "Main navigation", so those failures predate V3.2 and are not evidence about it. The rest were not re-run on V3.1. I did not treat any browser suite as a pass. I updated three old strings in three suites (Event history, Check for changes, Plan battle) without being able to run them.
- Four-leader simulation: the node test above covers concurrency. The usability walkthroughs in section 5 are desk simulations, not user testing.

## 9. Third pass: functional pieces added on request

Built after approval to add the reference states that did not exist. All are derived from existing data; **no new saved state, no sync, merge, attendance, retention or permission logic and no server file was changed.**

| Reference state | What was built | Verified by |
|---|---|---|
| Review plan / Ready for battle / Copy battle instructions | `src/services/planReview.js` (pure) and `foundry/PlanReview.jsx`. A checklist of battle time, players, teams and (Foundry) buildings, plus open players to review and cross-legion duplicates. Headline is "Ready for battle" only when every item is met; roster capacity is not a criterion. Shown on the Buildings view (Foundry) or Teams view (Canyon). Copy battle instructions copies recorded data only. | `tests/3573-plan-review.test.js` (7); preview with fixture data: Canyon HOT Legion 1 reads Ready for battle, Legion 2 and Foundry list exactly what is open |
| Registration changed / "One combatant withdrew from Blue team." / Review Blue team | `src/services/registrationImpact.js` compares the plan before and after a role change. "Other teams and building assignments are kept." is shown **only** when the data shows every other combatant's team, building, lock and manual placement is identical. Covers quick role changes and the registration workspace save. | `tests/3573-registration-impact.test.js` (7), including a run through the real `prepareEventRoles`; preview: withdrawing a combatant shows the notice |
| Sarah's value / Keep Sarah's | `roster-site/shared/conflictEditor.js`. The name comes from the shared plan's recorded `attribution.lastEditedBy` when it appears in the conflict; otherwise the wording stays "Their value / Keep theirs". Conflict headings now read "Canyon Clash · HOT · Legion 1 · Troop power · Ann" instead of a storage path. | `tests/3573-conflict-editor.test.js` (7) and a server render of the real component with synthetic conflicts |

**Still not built, and why:**
- **Confirm plan as a saved step.** "Ready for battle" is a live reading of the plan, not a confirmation anyone made. A persisted confirmation needs a new plan field and merge rules, which would touch sync behaviour. It was not requested as part of this pass.
- **"Next step" guidance card with progress segments.** Not requested.
- **Planning note field** in the organiser manager. Not requested.
- **Named conflicts are best effort.** The name is the shared plan's last recorded editor, used only when attribution appears among the conflicts. The preview harness does not mount the real conflict resolver, so this was verified by rendering the component, not by a live two-organiser session.
- **Registration impact for moves between legions** is not summarised for the source legion.
- **Wording of the label "Their value"** remains the fallback.

**Regression:** `npm test` 1146/1146. Browser suites are still not runnable here (they failed identically on V3.1). One earlier edit to `roster-site/shared/workspace.js` was reverted after a test showed that file is mirrored into the Edge Function; the new helper lives in a separate UI-only file.

**Screenshots added:** `review-*` (Review plan panels, 3 states × 4 widths) and `impact-card-390.png`.
