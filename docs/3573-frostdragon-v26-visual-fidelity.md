# Frostdragon V2.6 visual fidelity report

Scope: Quiet Precision supplement (visual-fidelity zip) and the **revised** Strategy reference (revised zip, which supersedes the Strategy layout of the first). All captures are real Chromium renders of the preview build at 390x844, 430x932, 768x1024 and 1280x900, produced by `tests/3573-frostdragon-visual.mjs` into `docs/frostdragon-v27-screenshots/visual/` (`after-*.png`, `after-gates.json`). Reference PNGs are the supplied ones.

## What changed
- Seven-stage hierarchy: 00 Strategy, 01 Participants, 02 Leadership, 03 Teams, 04 Allocation, 05 Readiness, 06 Approval. Stage 00 is its own page (answers the earlier six-versus-seven question: seven).
- Tokens: canvas #101620, surface #19232F, gold #E8B65E, ready #81B7A3, risk #D8A0A0, info #91B5DF, text #EDF1F6, secondary #AAB8C9, divider #303B49. Title 27-30px, section 19px, body 15px. Stepper became quiet text tabs that scroll horizontally.
- Strategy page follows the revised reference: presets (editable starting points), Capital card (tinted when selected, +10% buffs, +5,000 capacity, strategic considerations), four spires with line icons, coloured +20% values, "Location not verified", per-spire target alliance from the real participating alliances, optional evidence-labelled location editor (unique directions, evidence required, nothing assumed), Capital leadership hidden unless the Capital is on, additional responsibilities, one dominant CTA with a stated reason when disabled. No strategic summary here.
- Allocation gained "Potential spire buffs" derived from the alliance of each spire primary's team, with a mismatch warning against the Strategy target and the "not guaranteed or necessarily simultaneous" caveat. Approval still owns the consolidated summary.
- Density: unallocated lists show 3 (leadership) or 12 (teams) then "Show more"; participants list pages by 30; backups collapse; identical blocking errors group into one card; teams beyond the first three start collapsed on narrow screens.
- Fixes found by rendering: page-wide horizontal overflow on mobile (absolutely positioned screen-reader text escaping the scrolling stepper), checkbox rows stacking, label specificity bugs, small disclosure target.

## Measured gates (from `after-gates.json`)
- Horizontal overflow: none at 390, 430, 768, 1280 on any of the seven stages.
- Targets below 40px: none after the last fix (one disclosure summary was 21px and was fixed).
- Contrast (computed): text on canvas 15.99, secondary on canvas 8.99, secondary on surface 7.87, gold on canvas 9.75, CTA label on gold 8.45, ready on surface 6.98, risk on surface 7.15, info on canvas 8.53. All above 4.5.
- Page height after density work (mobile): participants 51,325 to 14,276px; readiness 3,314 to 1,611px; leadership 11,752 to 9,545px; teams 58,549 to 22,252px.
- 812 unit tests and 58 browser checks pass with no console errors.

## Differences from the references that remain (reported, not hidden)
- Player rows use the shared production PlayerCard, so they are about 130-330px tall, not the 66px reference row. I did not alter the shared component. This is the largest density gap, mainly on Leadership, Teams and Participants.
- Header still carries Undo/Redo/Compact as text buttons above the tabs; the reference has a bare title row.
- Leadership is a drag-and-drop workspace with three zones per objective, richer than the reference's single primary/replacement rows. It was kept to avoid removing approved functionality.
- Line icons are inline SVG copied from the reference, not the production icon font, because the preview shell does not load that font.
- Sticky header appears mid-page in full-page screenshots; that is a capture artefact.
- Not rendered or tested: loading and sync-failure states (the preview has no network layer), safe-area insets on a real device, Safari/Firefox, a screen reader. The "locked" and "approved" states are covered by the existing 58 browser checks, not by new screenshots.
- Contrast was computed for the new token pairs only; the shared PlayerCard "Inf" label (3.97:1) is still untouched.

## Simulated design review
I did not award 95/100 scores. A numeric score would have to come from a rubric I defined and then applied to myself, which the directive forbids presenting as evidence. What the evidence supports: hierarchy and clarity of the Strategy page match the revised reference closely at 390 and 1280; mobile usability gates pass; density on Leadership, Teams and Participants is not yet at reference level (see above), so those dimensions should not be scored as passing.

## Round 5: improvements applied after the UX review
Removed or demoted: inline "How this works" boxes (the guide lives behind Read page guide), the Compact/Guided toggle, the four always-visible allocation strategies (one summary line, change on demand), the Registration/Battle day/Intelligence tiles on Overview (now under "More tools"), and the always-open replacements and flexible-support zones (open only when they hold something, a gap exists, or a leader is selected).
Added: a new compact roster row (66px measured, built inside the guided code; the shared production PlayerCard is untouched) with details, jargon explanation and Lock one tap away; a next-fix bar on every stage; a one-tap "Place all N automatically" for grouped unplaced-team errors; a Strategy summary, Dragonite instructions and a Change history at Approval; the tab strip scrolls the current step into view; on phones the primary action sticks to the bottom with safe-area padding.
Measured mobile page heights (390px): participants 51,325 to 3,473px; leadership 11,752 to 6,337; teams 58,549 to 10,280; readiness 3,314 to 1,638.
Tests: 813 unit tests, 67 browser checks, no console errors, no horizontal overflow at 390/430/768/1280.

Not done, and why: a shareable read-only plan link and server persistence need a backend and your approval (the plan still lives only in this browser); real-device, Safari/Firefox and screen-reader testing need hardware I do not have; on desktop the Teams page is still about 21,000px because every team stays open for drag and drop; the "Why these leaders" panel is still open and tall after Suggest leaders; the header still has Undo/Redo above the tabs.

## Round 7: Overview redesign against the supplied reference (IMG_0143)

Rendered evidence: `docs/frostdragon-v27-screenshots/visual/after-{mobile,mobile430,tablet,desktop}-00-overview.png` and `…-overview-after-roster.png` (390, 430, 768, 1280). Browser checks at 320/375/390/430/768/1024/1440 confirm no horizontal overflow and no content outside the viewport.

| Reference element | Implemented | Notes |
|---|---|---|
| Compact header: back, title, "13 December · ARC & HOT", overflow menu | Yes | Back shows only when the host app supplies it (the preview has none). Demo data is marked in gold in the subtitle. |
| Three open stats, no cards (56 / 0 / 0/6) | Yes | Denominator only on Leaders, and it equals the number of objectives in the chosen strategy (the reference's "6" is a hardcoded assumption; ours follows the strategy). Selected has no denominator. |
| Transfer deadline with clock icon, gold countdown ("4 days"), UTC date | Yes | Local time is added only when the viewer's clock is not UTC, and is labelled "your time". A second quiet row gives the battle date and window. |
| "Battle plan · 1 of 5 completed" and five-segment bar | Yes | Completion is derived from validated stage state, not navigation. |
| Completed row (green ring check), current focal card, future rows (grey dot) | Yes | No status pills. One primary action. Stale stages show "Needs another look". |
| Gold full-width action with arrow | Yes | Label and heading adapt: Define strategy, Review applicants, Continue selection, Confirm rally leaders, Build teams, Place teams, Resolve issues, Review and approve, Share instructions. |
| "Planning tools" collapsed with chevron | Yes | Applicant directory, Opponent intelligence, Battle day (states when it becomes available). |

Intentional deviations
- The reference's step names ("Battle strategy", "Battle readiness") are used for rows; page titles keep the longer wording ("Define battle strategy").
- Settings, demo-data switching and reset moved into the overflow menu; reset needs a second explicit confirmation and only touches the browser's saved demo plan.
- Stage pages keep a slim five-step bar (numbers only, current step labelled on phones) because organisers move between steps while working; the overview has no step bar.
- Undo/Redo now sit with the page controls on stage pages and are absent from the overview.
- Fixed while testing: the plan was saved 400 ms after the last edit, so a reload inside that window lost the change. It is now also saved on `pagehide` and when the tab is hidden.

Review against a documented rubric (self-assessment by the implementer, not an external review)
- Restraint and hierarchy: one focal card, no pills, no per-stat cards, gold only for the current action and countdown, green only for completion. Met.
- Task clarity: the next action is named in words on the overview, and the same numbering (1–5) is used on the overview, step bar and page eyebrow. Met.
- Progressive disclosure: guide, settings, tools and details are one tap away and closed by default. Met on the overview; the Registration list and Teams page are still long.
- Accessibility: touch targets at least 44px on all four captured viewports (0 failures), dialogs close with Escape and restore focus, menu items have roles. Not tested with a screen reader or on a physical iPhone.
- Not scored numerically: a number from the same author who built it would not be independent. Remaining weaknesses are listed above and in the ledger.
