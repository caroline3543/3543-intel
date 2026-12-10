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
