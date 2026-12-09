# Intelligence V8 — delivery report

Branch: `claude/intelligence-v8-implementation-ctcbn6` (based on the production commit 18a180d, not `main`).
**Nothing is deployed. Production is unchanged.** No pull request has been opened.

## 1. What is implemented and how it was verified

| Area | Status | Evidence |
|---|---|---|
| Intelligence in the global nav; Alliances / Players / Snapshots / Changes tabs | Built | Browser test opens every tab at 11 widths |
| Alliance directory: multi-state, select-to-import, manual refresh, archive/restore, freshness | Built | Browser flow (add by state board and by tag, refresh), acceptance tests |
| Player directory: exact Labyrinth scores, scoped rank, filters, score range, watchlist, cards/table, CSV, details, manual troop tiers | Built | Browser run shows 10,428,476 unabbreviated; manual tests |
| Immutable snapshots, event collections, checkpoints | Built | Core and acceptance tests (hash + deep-freeze, conflict handling) |
| Independent tracking by player ID; unlocated is never deleted, transferred or zero | Built | Acceptance tests (300+ players, 4 states, overlapping snapshots) |
| Snapshot detail: Roster / Strength / Movements / History, regrouping | Built | Browser run opens each tab; unit tests for analysis |
| Compare integration ("Saved intel" mode in the existing Compare) | Built | Browser run compares a live roster with a snapshot; no second comparison engine |
| Export (CSV, versioned JSON) and import with validation | Built | Resilience tests (round trip, newer-version and malformed files rejected) |
| Isolation from own-state data | Built | Isolation tests; enemy data is never written to the shared workspace |

Test results at the last run: **806 node tests pass, 0 fail** (751 baseline + 55 new). `npm run build` passes at the repo root and in `roster-site`; the built bundles contain no secrets (pattern scan). Browser test `tests/3573-intelligence-browser.mjs` passes: full flow, reload persistence, no console errors, no horizontal overflow, nothing outside the viewport, all controls ≥44px, at 320/375/390/430/600/768/834/1024/1194/1280/1440 with the sidebar expanded and collapsed.
After the last visual fixes only 320 and 1280 were re-run; the other widths passed before those CSS changes.

## 2. Data architecture and migrations

* **No server database migration.** Enemy intelligence is local-first: one IndexedDB database `caroline3573_intelligence` (store `kv`, schema `caroline3573.intelligence`, version 1). A memory fallback is used (and flagged "volatile" in the UI) if IndexedDB is unavailable.
* Append-only observations per player (`observedAt` = provider cache time, `retrievedAt` = our fetch time); latest values derived per field; older caches never override newer ones; unknown (null) is never zero.
* Snapshots are content-hashed and deep-frozen. Names, collection membership and archive state live in separate mutable records. Checkpoints are immutable and carry their own observation copies.
* Merge-before-write: observations are unioned; same-id snapshots with different content are a conflict (local kept); mutable records are last-writer-wins by `updatedAt`; nothing is deleted.
* Future schema changes: the loader refuses data saved by a newer version rather than corrupting it.
* **Not built:** cross-device sync. No Supabase table or migration was created. Data is per browser; use the export/import file to move it.

## 3. API capability findings

Established from the server code and tests; **not verified live** (the sandbox cannot reach the provider and has no key).
* `/api/lookup` actions: `alliance(state,tag)`, `rankings(state,board,limit≤100)`, `player(fid)`, `player_details(state,fid)`.
* `rankings` board `labyrinth` returns the state-wide top 100 with an exact integer score and rank. An alliance roster carries no Labyrinth score, so players outside the state top 100 have an unknown score, never zero.
* An alliance roster is not guaranteed complete (only `complete:true` is authoritative), so absence is recorded as "not listed", never as departure.
* `player(fid)` is state-agnostic and returns the player's state and alliance (or none); used for manual "locate".
* Request budget is shared (about 300/day, 150/hour, ~50/minute across all users), so lookups are manual and capped at 25 per batch with a soft warning near 40 requests.
* **`player_details` — approved change:** you approved lifting the State 3573 restriction. It is now accepted for any state in `roster-site/api/lookup.js`, `roster-site/server/independentLookup.js` and `supabase/functions/caroline3573/index.ts`. The provider response is still verified: it must return the same player ID and the same state, otherwise the call fails. Tests were updated to match. **The Supabase edge function change is source only and is not deployed.** The Intelligence UI does not call `player_details` yet, because without live data I cannot confirm the shape of its ranks field.

## 4. Visual fidelity

Compared by eye against the supplied reference, rendered at 390 and 1280px with the same six-alliance, three-state scenario. Only Alliances and Players were compared at both widths; Snapshots was compared in the reference only. Fixed after comparison: nested card border, per-tab underline bars, "All states" chip, stale-data cue. Remaining differences: the surrounding shell is the real app's; cards carry more information (freshness, partial-data flags, top-30); controls beyond Capture/Refresh have no reference. **No pixel parity is claimed.** Snapshot detail, Strength, Movements, History and Changes were not compared against the reference.
Screenshots are in the session scratchpad, not committed.

## 5. Known limitations

* Live provider behaviour is unverified.
* No cross-device sync; browser storage can be cleared by the user or browser. Export regularly.
* Roster completeness and Labyrinth coverage depend on the provider (see §3).
* "Returned" requires an observed departure and a later observed return.
* The full browser sweep takes roughly 10 minutes.

## 6. Unresolved dependencies

* A provider key and network access to run one live smoke test (one alliance, one board, one player).
* Decision on cross-device sync (new Supabase table) — not started.
* Decision on whether to consume `player_details` ranks in the UI.
* Deploying the edge function change if the Supabase path (not the Vercel `/api/lookup` path) serves production.

## 7. Preview, deployment and rollback

* **Isolated preview:** none exists yet. I have not created or deployed one. A separate Vercel project from this branch would be the safe way; this needs your go-ahead.
* **Deployment plan (only on your explicit approval):** 1) merge the branch; 2) deploy to a preview and run the live smoke test above; 3) promote to production; 4) deploy the `caroline3573` edge function only if required.
* **Rollback:** the work is additive. Production rollback is to promote the previous production deployment (commit 18a180d). The edge function change is a one-line relaxation and can be reverted the same way. Users' Intelligence data lives in their browser, untouched by a rollback; the export file remains valid.
