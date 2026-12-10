# Frostdragon Tyrant — UX/UI audit after Registration V3

Scope: all five stage pages at 390 and 1280 wide, local build of commit `f0265dc`. Method: an automated pass (computed contrast against the nearest opaque background, accessible names, target sizes, font sizes, heading outline, focus ring), then my own review of screenshots against the V3 references. This is a self-assessment: no real users, no real devices, no screen reader, no pixel diff, so **no score is given**.

## Measured
| Check | Result |
|---|---|
| Text contrast below 4.5:1 (3:1 large) | 0 found on all 5 stages. Does not cover gradients, opacity or disabled controls. |
| Interactive targets under 44px (checkboxes excluded) | 0 on all 5 stages |
| Controls with no accessible name | 1 (an unlabelled input on Strategy) |
| Text under 13px | Strategy 30 instances, Teams 46 (390) / 68 (1280), Readiness 8, Registration 4, Approval 0. Smallest 10.8px (Strategy buff lines) |
| Focus ring | 3px solid on keyboard focus |
| Horizontal overflow, 320 to 1440 | 0 on Registration; 0 across 32 stage/viewport gates |

## Findings, most important first
1. **Registration is the only page in the new visual language.** Strategy, Teams, Readiness and Approval share the new header but keep the old density: boxy nested cards, 11 to 13px labels, "Finished when" accordions, small gold CTAs. The product reads as two designs. *Fix: carry the flat-section, pill-control and type scale to the other four pages.*
2. **The red "N to fix" bar competes with the page.** It sits above the header on every page, repeats the page's own primary action, and is not in the references. *Fix: fold it into each page's primary action, or show it under the title.*
3. **A requirement without a route to fix it.** "Confirmed rally leaders 0/4" is red/neutral but the action ("Suggest leaders") lives in a different tab. Approval stays disabled with 12.5px grey explanation. *Fix: a "Suggest leaders" button inside the progress block and a visible list of unmet criteria next to Approve.*
4. **Progress segments carry no visible labels.** Colour alone distinguishes done/current/upcoming (accessible names exist). Matches the reference, but a first-time user cannot tell what segment 4 is. *Fix: label the current step only, or show step names on desktop.*
5. **Teams page is weak on desktop.** The unallocated column is about 320px so names truncate ("humber…"); the waitlist panel sits at the bottom of that column and is easy to miss; with no leaders yet the page is mostly empty space. *Fix: wider pool column, move the waitlist beside Unallocated, give the empty state a single clear action.*
6. **Small text.** Under 13px across Strategy, Teams and Readiness (smallest 10.8px). Not a WCAG failure but poor for phones and older eyes. *Fix: 14px floor.*
7. **Undo lives in different places.** Top bar on four stages, inside Applicants on Registration. *Fix: one location.*
8. **Applicant cards are about 780px tall at 390 wide.** Faithful to the reference, but scanning 120 candidates is slow; 30 cards per "show more". *Fix: a compact row mode with the card as the expanded state, and score-only sort for fast triage.*
9. **Minor.** One unnamed input on Strategy; Readiness summary is an H3 reading "0 blocking · 5 to review"; the Help button replaces the whole page instead of opening alongside it; filters are an inline panel not a sheet; weight inputs are raw numbers with no live total.

## Strengths (observed)
- Registration order, requirement validation, capacity feedback and the healing breakdown are clear and traceable to the data (quantity, target, attainment, shortfall).
- No overflow and no sub-44px targets at any tested width; focus ring is visible.
- Recommendation never auto-approves or auto-rejects; changes are undoable; stale recommendations are flagged.

## Not assessed
Real-device and Safari/Firefox rendering, screen-reader output, reduced-motion, colour-blind simulation, loading/error states, and any moderated user testing or persona walk-through.
