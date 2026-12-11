# V3.3 visual fidelity

Method: `fidelity/capture.mjs` loads `reference.html` (state "Teams prepared", first team expanded) and the built Teams workspace with 4 teams at 390, 430, 768 and 1280px, then compares computed styles for 9 element pairs × 14 properties (504 comparisons). Side-by-side images: `fidelity/ref-<w>.png` and `fidelity/mine-<w>.png`. The script has scratch paths baked in; adjust `origin`/`ref` to rerun.

Result: **484 of 504 match. 0 typography, colour, radius, padding or minimum-height differences.** The 20 differences are geometry only:

- 16 widths: the planner sits inside the app's own content column (about 748px at 1280px), while the reference page is 1000px wide. Column ratio is the same (1 : 1.4); it is the container that differs.
- 4 heights: team panel height follows content (real players and language lines).

Drift found and fixed during the comparison: section heading weight 600 → 700, font stack aligned to `system-ui, sans-serif`, heading line height, player row 49px → 48px, footer buttons share the row as in the reference.

Deliberate differences from the reference: real controls the reference omits (Move, Swap with, Make team leader, bulk toolbar, Balance settings, Undo), the registration-changes panel, and a sync/device status line.
