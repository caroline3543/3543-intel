# Reusable Event Planners V3 — visual fidelity report

Reference: `reusable-planners-v3` gallery (17 states). Implementation: `roster-site/event-planners-v3-preview.html` (synthetic data, real components).
Captured with Playwright (Chromium) at 390, 430, 768 and 1280px for all 17 states; each reference state was captured the same way and compared side by side.
Committed screenshots: `docs/event-planners-v3/fidelity/vfNN-{390,1280}.png` (430 and 768 were captured and checked, not committed).
No horizontal overflow was detected at any of the 4 widths in any of the 17 states (checked programmatically).

**Fidelity is judged by eye against a reconstructed HTML reference. It was not pixel-measured and no pixel-fidelity claim is made.**

## Corrected in this pass (visible differences found, then fixed)
| State | Difference found | Fix |
|---|---|---|
| VF-05 Calendar | Heavy date-tile cards; state-wide cards collapsed to one-word-per-line columns (layout bug) | Flat divider rows with `12 DEC · Canyon Clash · HOT / Legion 1 · 14:00 UTC ›`, month heading, state-wide section |
| VF-11 New event | Date input collapsed to a 18px box (checkbox CSS applied to every input); light-blue primary button; amber instruction card | Full-width date field, amber primary, one muted helper line |
| VF-12 Reuse planner | Menu item "Reuse previous planner" opened the sheet with "Start fresh" selected (`startWithCopy` was passed but ignored) | Sheet now opens in reuse mode when a previous planner exists |
| VF-09 Attendance not started | A planner with no start time was labelled "Historical event · Read-only" (wrong) | Historical only when a start exists; "Attendance not started" empty state |
| VF-10/15 Historical | Old events used the normal editing UI, so the reason-required correction flow was unreachable there; duplicated headings; a stray single-button view switch | Historical view now uses the correction flow (reason ≥ 8 chars, audit trail); duplicate headings removed; the view switch is hidden when there is one view |
| VF-15 Correction | Long permanent explanatory paragraph | One short line |
| VF-16 Sync states | Header indicator did nothing in the preview | Indicator opens a five-state panel with the "Saved locally does not mean shared" note |
| VF-02 Overview rows | Collapsed alliance rows used a right-pointing chevron (reference: ⌄) | Down chevron, rotates when open |
| VF-17 Reset | Long paragraph | Shorter; still names event, alliance and legion |
| Presence row | Not visible in the preview (only mounted by the live app) | Preview now shows the compact organiser row |
| Tabs | Bold tab labels vs the reference's regular weight | Weight 500 |

## Remaining deviations (for your approval)
1. **VF-13 Registration impact and VF-14 Conflict resolution are not implemented as designed.** The preview shows only the existing "Review required" sync state; there is no "supporting organiser moved a combatant to substitutes" notice and no your-change-versus-Leader-C picker. Building them needs a per-field conflict model surfaced from the sync engine, which this branch does not have.
2. **Planner back link** reads `‹ Events` (white, left) rather than the reference's amber, centred `‹ Events · {alliance}`. The live app already provides its own back button above the planner; changing it is cross-cutting.
3. **Players view**: the stats block is a card containing progress bars, power and the schedule row, and the roster carries "Edit participants / Roster import / Update troop power" buttons. The reference shows flat stats and a plain roster. These are existing functions kept per "preserve existing functionality", so the Players view is denser and more nested than the reference.
4. **Events cards**: the reference collapses Foundry and Castle Battle to bare title cards; the implementation expands every event (needed so each can be planned).
5. **Needs-attention hints** ("Set the start time · +1 more") appear under legion rows. They are task prompts rather than instructions, but they are extra permanent text relative to the reference.
6. **Calendar** drops the local-time string (kept as a tooltip) to match the reference density.
7. Modal sheets (new event, correction, reset) are dialogs rather than the inline panels in the gallery.
8. Icons and browser-native controls (date input, selects) differ from the reference, as the reference README allows.
