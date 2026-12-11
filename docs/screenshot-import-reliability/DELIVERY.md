# Screenshot import reliability (Foundry and Canyon Clash)

Branch `claude/screenshot-import-reliability-zhf4nb`. Not deployed. Production is untouched.

## Root cause

`Cute Nacho⇥⇥1⇥` was rejected by a validation gate in `parseRosterPaste.js` that threw for any row with no
troop power, no registration and no player ID. Two further defects turned one bad row into a failed import:

1. `RosterScreenshotImport.reviewPaste` discarded the whole list whenever the parser returned any error.
2. The parser returned zero rows for lists over 100 lines.

A third defect surfaced while testing: a tab-padded row whose only filled cell was a status word
(`⇥⇥⇥Combatant`) was read as a section heading. It was swallowed, and it set that status for every later
row that had none, so "unknown" silently became "Combatant".

## Pipeline

| Step | Module | Rule |
| --- | --- | --- |
| Parse | `parseRosterPaste.js` | Every line is read. Empty fields and trailing tabs are kept. Missing power is `null`. Missing registration is `unknown`. Each row keeps `line` and `raw`. Malformed lines return a prefilled `draft`. More than 300 rows are trimmed and reported, never rejected. |
| Validate | `validateEntryFields` | One rule set for pasted rows and for the in-place editor. |
| Deduplicate | `rosterImportAnalysis.js` | Exact copies are removed. Partial vs complete is recommended. Conflicts (power, registration, both legions) are never merged. Similar spellings are advisory only. |
| Identity | `screenshotImportPlan.js` (unchanged) | Matching a row to a roster player stays in the Match stage. |

Organiser decisions are overlays (`importState`) keyed to the source line and its text. The pasted list is
never rewritten. Editing the list can only make a stale decision lapse.

## Behaviour that matters

- Valid rows always progress. Open duplicates, conflicts and malformed lines are **held back** (listed in
  Prepare, counted in the Match banner and in the final Review). Rows with no username progress and are
  resolved in Match.
- Nothing blank is written: a missing power is never imported, an unstated registration never changes a role.
- The "Registration" safeguards in the Match stage (cross-legion moves, explicit role choice) are unchanged.
- Draft saving is local (IndexedDB) and reported as such. Sharing happens only at the final import.

## Tests

- `npm test`: 1227 pass (baseline 1160).
- New: `partialRosterParsing`, `rosterImportAnalysis`, `importIntegrity` (end-to-end data simulation against the
  real planner services), `importLayout` (safe-area, palette, touch targets).
- Browser: `tests/3573-import-reliability-browser.mjs` (15 scenarios; phone, 320px phone, desktop). Build
  with `BUILD_PROFILE_FIXTURE=1` first. See the header of that file.
- The older `*-browser.mjs` suites that mention "Roster import workspace" or "Match players" target UI that
  no longer exists in the source; they were already stale and were not changed.

## Known limits

- Similar usernames are advised, never merged. There is no "treat as the same player" action.
- The planner and importer have a single dark theme. No light theme was added.
- iOS `env(safe-area-inset-*)` is asserted in CSS but not measurable in headless Chromium.
- `navigator.clipboard.readText` on iOS Safari shows its own Paste prompt; long-press Paste is the fallback.
