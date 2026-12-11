# Importer V3.4 — rendered fidelity evidence

Reference: `reference.html` (+ `tokens.json`, `README.md`) from the Player Importer V3.4 Visual Fidelity Package, unchanged.
Implementation: `roster-site/src/foundry/importerV34.css` (loaded last) plus small markup changes.

**Reference defect.** As shipped, `reference.html` renders a blank page body in Chromium: its script assigns to `screen.innerHTML`, but
`window.screen` is a built-in object that shadows the element id. `reference.rendering-fix.html` changes only that one line
(`document.getElementById("screen").innerHTML`) and was used for every comparison.

## Method
`capture` drove the reference and the real importer (event-preview build) at 390, 430, 768 and 1280 CSS px, took screenshots of Import, Match,
Match expanded, Review, Review expanded and Saved, and read computed styles. Left half of each image in `screenshots/` is the reference; right is the implementation.
Raw numbers: `measured-metrics.json`.

## Result
Computed font size, weight, height (±2px), colour, background and radius were compared for 11 element pairs at each width: **0 mismatches of 264**.
Horizontal position and width of title, step bar, stats and primary action matched exactly at all four widths (gutter 16px; 728px inner measure at 768+).
Player and review rows are 50.1–51.1px (contract: 48–52px); the reference's own two-line rows measure 55–56.5px, outside its README range, so the README range was used.
Last row clears the sticky footer at all four widths.

| Width | Element | Reference (size / weight / height) | Implementation |
|---|---|---|---|
| 390 | Page title | 22px / 650 / 31.9 | 22px / 650 / 31.9 |
| 390 | Step tab | 12px / 400 / 44 | 12px / 400 / 44 |
| 390 | Stat number | 28px / 600 / 40.6 | 28px / 600 / 40.6 |
| 390 | Primary button | 14px / 650 / 44 | 14px / 650 / 44 |
| 390 | Review group row | 14px / 400 / 53.6 | 14px / 400 / 52.7 |
| 430 | Page title | 22px / 650 / 31.9 | 22px / 650 / 31.9 |
| 430 | Step tab | 12px / 400 / 44 | 12px / 400 / 44 |
| 430 | Stat number | 28px / 600 / 40.6 | 28px / 600 / 40.6 |
| 430 | Primary button | 14px / 650 / 44 | 14px / 650 / 44 |
| 430 | Review group row | 14px / 400 / 53.6 | 14px / 400 / 52.7 |
| 768 | Page title | 22px / 650 / 31.9 | 22px / 650 / 31.9 |
| 768 | Step tab | 12px / 400 / 44 | 12px / 400 / 44 |
| 768 | Stat number | 28px / 600 / 40.6 | 28px / 600 / 40.6 |
| 768 | Primary button | 14px / 650 / 44 | 14px / 650 / 44 |
| 768 | Review group row | 14px / 400 / 53.6 | 14px / 400 / 52.7 |
| 1280 | Page title | 22px / 650 / 31.9 | 22px / 650 / 31.9 |
| 1280 | Step tab | 12px / 400 / 44 | 12px / 400 / 44 |
| 1280 | Stat number | 28px / 600 / 40.6 | 28px / 600 / 40.6 |
| 1280 | Primary button | 14px / 650 / 44 | 14px / 650 / 44 |
| 1280 | Review group row | 14px / 400 / 53.6 | 14px / 400 / 52.7 |

## Deliberate differences from the reference
* Copy and data are the real importer's ("Review imported players", real counts); the reference uses sample data.
* The reference's "Help" button is the importer's **Close** button; "Simulate save outcome" and "· Demo" labels are not shipped.
* Review groups show the player count as their caption; routine rows disclose before/after and **Exclude player** on demand.
* Review adds source / matched / after-saving totals as three separate numbers (README: distinguish them).
* 16px input text is kept (prevents iOS focus zoom); selected filter uses the gold primary outline instead of the old purple.
* Step 1 is labelled **Import** as in the reference (previously "Prepare").

## Not verified
No WebKit/iOS Safari and no real-device safe-area check is available in this environment; Safari text autosizing is covered by
`text-size-adjust: 100%` only. 200% zoom was emulated with a 195px-wide viewport. The four-leader scenario tests were not run with people.
