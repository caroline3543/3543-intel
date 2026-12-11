# Import persistence repair — delivery notes

## Root cause (what is confirmed, and what is not)

Confirmed from the code and from production reads (no player data printed):

* The old save applied the import locally, then **polled `retry()` for 35 s** until a predicate matched: slot power
  equal **and the player's profile "last known power" equal** **and** roles equal. If it did not match in time it
  returned `{pending:true}` and `ScreenshotReview` showed **"Check save"** with **"Keep reviewing" disabled forever**.
* The predicate is wrong by design: profile "last known" fields are overwritten by any later event, so it can
  become permanently false even though the import is committed. `retry()` also returns immediately while a sync is
  running, and each poll cloned a ~7.5 MB workspace, so 35 s could elapse with the write already committed.
* There was no operation id, no way out of the pending state, and no local-only save (not joined = error).
* Production state for Foundry · HOT · Legion 1 (workspace revision 8596): 30 join / 8 sub / 97 powers, all
  consistent with the profiles. Supabase edge logs: saves returned 200 (one took 16 s for a 7.47 MB payload); no
  quota or health issues; no Vercel runtime errors. The shared write was **committed**; the defect is client-side.

Not proven: the exact trigger on the organiser's device (draft and device state are not observable from here), the
one-entry difference between the reported 98 powers / 9 substitutes and the stored 97 / 8, and one unexplained 400
from the edge function at 00:35:27.

## What changed

* `src/services/importOperations.js`, `eventPlanner.js` — `operationId` + receipt written atomically with the
  import (`foundry.importOperations`, newest 60). Replays are no-ops; stale imports are rejected. No server change
  (validators already accept unknown `foundry` keys).
* `roster-site/src/importSave/importSaver.js` — save-state machine: ready → validating → saving-local →
  local-confirmed → synchronising → fully-saved | saved-pending | sync-failed | local-failed | uncertain | conflict.
  Every step is bounded (device 10 s, sync 25 s, UI watchdog 70 s). Single-flight per operation; Verify/Retry sync
  reconcile (read device, then shared) before any write.
* `sharedWorkspace.js` / `useSharedWorkspace.js` — `syncAndWait`, `inspect` (no clone), `flush`.
* `site.jsx` — production adapters; local-first save that works with Supabase down.
* `ImportSaveStatus.jsx`, `saveCopy.js` — required copy and actions; controls disabled only while running.
* `ImportChangeReview.jsx`, `reviewSummary.js` — exception-based review with counts computed from pending changes.
* Preview hosts get a sandboxed saver (`sandboxHost.js`) with fault injection (`__3573ImportFaults`).

## Verification

* `npm test`: 1256 pass (adds 29 importSave tests: 98 recognised / 30 combatants / 9 substitutes fixture against a
  fake shared store with fault injection; persisted data is read back from the store, not from the success message).
* `tests/3573-import-reliability-browser.mjs` (15 scenarios) and `tests/3573-import-persistence-browser.mjs`
  (9 scenarios: phone / 320 px / desktop, shared down, quota, device failure + Try again, lost answer, repeated taps,
  Canyon Clash, reload persistence). Build with `BUILD_PROFILE_FIXTURE=1 vite build` in `roster-site` first.

## Limits

* Shared-sync paths are verified against a fake store and the sandbox preview, not against live Supabase.
* No WebKit / real iOS device available in this environment; Mobile Safari was not run. Chromium mobile emulation only.
* The ~7.5 MB workspace payload is a performance risk independent of this fix.
* `RegistrationWorkspace` still uses the legacy "Check save" button (now verified without profile fields).
