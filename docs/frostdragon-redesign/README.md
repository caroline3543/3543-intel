# Frostdragon Tyrant redesign: event overview and Step 01 (Define battle strategy)

Base: production commit `a329344` (branch `claude/intelligence-v8-implementation-ctcbn6`, the commit the live `3573-caroline` deployment was built from).
Work branch: `claude/gallant-planck-gliarn`. Production has not been touched.

## What changed
| File | Change |
| --- | --- |
| `roster-site/src/frostdragon/guided/screens/Strategy.jsx` | Rewritten: planning-mode radio group, cross-shaped Dragon Crypt battlefield, synchronised "Your objectives" list, collapsed rewards/considerations, quiet Capital-leadership disclosure, Help, sticky confirmation, impact confirmation. |
| `roster-site/src/frostdragon/guided/strategyModel.js` | New, UI-free: cross layout and rewards, draft logic, `applyStrategy`, `confirmImpact`. Uses the existing plan actions (`setObjectiveActive`, `setSupport`), so saved plans and portable data are unchanged. |
| `roster-site/src/frostdragon/guided/redesign.css` | New, loaded after `guided.css`. Approved colours are `--fd-*` tokens. |
| `screens/Home.jsx`, `ui.jsx`, `GuidedApp.jsx` | Overview recomposed; shared `ProgressSegments`; the "N to fix" strip is no longer shown on Step 01. |

State model: one draft (`mode` + selected ids) feeds both the battlefield and the summary. Nothing is written to the plan until **Confirm**, and only the active strategy is written (Personal points only clears objectives and sets `support.personalPoints`; objectives mode clears it). The inactive selection stays in the draft (and in browser storage until confirmed). Removing an objective that has leaders/teams shows the existing impact preview first; work is archived and restored if the objective returns. No backend, schema or infrastructure change.

## Deliberate decisions / deviations from the reference
1. **Beta pill kept** while the build exposes fewer than five stages (production exposes two); it disappears automatically when all five are available. The reference omitted it.
2. **Unavailable stages** (3-5 in production) show the approved descriptions with a lock icon and reduced emphasis and are `aria-disabled`; the reference's placeholder glyph was not copied.
3. **Touch targets are 44 px** (segmented control, remove buttons, Help). The reference's segmented control is about 36 px.
4. **Cell content:** the reference cell shows direction, icon, name and `+20%`; the reward type (Defence, Attack, ...) is in the accessible name and the summary rows, not repeated in the cell.
5. **Capital leadership** (primary alliance, optional Tyrant candidate; existing behaviour) is retained as a collapsed row that appears only when the Capital is selected. It is not in the reference.
6. **Expanded rewards section** carries more of the existing strategic information than the reference (title appointments, occupation rules, spire details, "unverified" note) per the brief's "do not remove valuable information".
7. Font: the reference HTML falls back to Arial; the application's own font is used, so glyph widths differ slightly.
8. Semantic colours: the approved tokens are used in the new screens. The legacy catalogue colours in `plan.js` (used elsewhere) were left untouched.
9. Game mechanics and reward values (+20%, 30 min, +10%, +5,000, 30-day reign) are carried over unchanged. They remain unverified in game (third-party guide), as the original screen already stated; the reference README says the same.
10. No light mode exists for the planner (`guided.css` is dark only), so none was added.

## Verification (dev server, headless Chromium)
* Unit: `npm test` 1012/1012 (11 new in `tests/3573-frostdragon-strategy-redesign.test.js`, including all 32 objective combinations, exclusivity, restore-after-switch-off, registration preserved).
* New browser acceptance `tests/3573-frostdragon-strategy-redesign-browser.mjs`: 46/46 (empty states, all 32 combinations through the real UI with summary sync, removal from both surfaces, mode switching keeps the draft, reload persistence of draft and confirmed plan, Help/disclosure states, keyboard, 320/390/430/768/1024/1280 overflow and 44 px target gates).
* Existing suites updated for the new UI and passing: `3573-frostdragon-v27-browser.mjs` 118/118, `3573-frostdragon-v3-registration-browser.mjs` 82/82.
* Sticky action vs. the real mobile tab bar (`BottomNav` mounted in a scratch harness, not committed): at 390x844 the action bar ends at 780 px and the tab bar starts at 781 px. The offset is `--f27-nav` (64 px + safe area on phones, 0 from 768 px where the nav is a side rail).
* `tests/3573-frostdragon-visual.mjs`: the Step 01 captures were updated. Its later Rally-leaders step references `.f27-viewtabs`, which no component renders; that script was already stale there before this work and was not changed further.

## Accessibility
`aria-pressed` objective buttons with full accessible names (name, compass position, reward); a visible check mark on selected cells (not colour-only); planning mode is a `radiogroup` with arrow-key support; Help is an `aria-expanded` disclosure; rewards and Capital leadership are native `<details>`; selection changes are announced through a polite live region; the progress bar has a text alternative; visible 3 px focus ring; `prefers-reduced-motion` removes transitions. Not tested with a real screen reader or an iOS device.

## Visual fidelity
Side-by-side images (reference left, implementation right) for each reference state at 320, 390, 430, 768 and 1280 px are in this folder (`sbs-<width>-<state>.png`). The 390 px set is the acceptance comparison. My own assessment is **about 93-94/100**, i.e. slightly below the 95 target. Residual differences: font family, 44 px controls, slightly more generous vertical spacing in the summary rows, the Capital-leadership row, richer expanded content, Help icon (kept the application's `?` icon rather than the reference's `i`).

## Not done / open
* Preview: isolated Vercel project `3573-frostdragon-workflow-preview`, deployment `dpl_Bms2XQqc5rvz1RJHZ1SPPZMJDsT8` built from `3362083`, https://3573-frostdragon-workflow-preview-80lc0n3wu.vercel.app (open `/?live=1` for the empty live-style plan; default is the synthetic 56-player demo). The project has password and SSO protection off. The preview build exposes all five stages, so it shows no Beta pill and no locked rows; production exposes two. I could not load the deployed URL from my sandbox, so the screenshots above come from the same code on a local server.
* Production approval is a separate step and has not been requested.
* Real-device and screen-reader checks.
* The impact warning is exercised by the existing browser test and the unit tests; the unconfirmed-draft reset on undo/redo is implemented but only covered indirectly.
