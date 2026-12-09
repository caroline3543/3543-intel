# Intelligence Player Profile and Hero Gear V2.9: delivery report

Branch `claude/intelligence-v8-implementation-ctcbn6`. **Production is unchanged**: nothing from this programme has been deployed to `3573-caroline`, and no pull request was opened.

## What was built

**Intelligence profile (iteration 1).** One profile layout, used by the Players tab and by snapshot rosters: quick stats (exact Labyrinth score, state rank with scope, city power to exactly two decimals, exact value as tooltip), troop tiers, a permanently visible Hero gear row, troop power, recent intelligence, and an expandable "Data details".
- Troop cards reuse the Members `ProfileTroops` selector (`bare` mode plus an async-safe save). The whole card is the tap target; choosing a tier saves immediately, closes the selector after the save is confirmed, and there is no Save button.
- A failed save keeps the previously confirmed tier on screen and shows `"<Troop> was not saved and is still <previous>"` (`store.updateConfirmed` rolls the in-memory change back).
- Enemy edits only touch the Intelligence store (`manual.troops` + capped `troopHistory`); own-state records are never written. Compare Helios quantities read live tiers, snapshots stay immutable (tested).

**Hero gear (iterations 2 and 3).** Shared `HeroGearView` (`src/components/players/gear/`) used by Members (`SoftDarkProfile`, row directly under troop tiers) and Intelligence (workspace subview with back action, scroll and focus restoration).
- Equipment matrix: one row per hero; widget, Goggles, Boots (Lethality), Gloves, Belt (Health); artwork, enhancement, mastery, reported quality colour; hero name/troop/generation/rarity/level/stars/Arena slot; tappable slot inspector (inline, not a modal). Matrix scrolls locally; the page does not overflow.
- Chart: stacked bars (Lethality `#E5A08A`, Health `#83B8A5`), Enhancement/Mastery control without refetch, one common scale, exact values, `≥ N known` / `Unknown` for partial/missing slots, equipment levels only.
- Swap icon names the destination view; the preference is persisted (`caroline3573_gear_view`, default equipment).

**Retrieval, export, responsive (iteration 4).**
- Retrieval is manual only, one existing `player_details` request. Saved data stays visible during a refresh. Outcomes: Retrieving / Successfully updated / Cached observation returned / Unable to refresh (saved data kept) / No equipment information available. Retrieval time and observation time are shown separately; the observation time never advances without a newer source observation.
- Image export (`gearExport.js`, canvas, no new dependency): all heroes, identity, alliance/state, "Arena defence team", legend, timestamps, no navigation UI; shares a file where supported, otherwise downloads; failures are reported; artwork that cannot load falls back to initials.

## Data and API findings
- No new endpoint, table or dependency. Gear is read from the existing `player_details` response through `normalizePlayerDetails` (identity and state verified).
- Intelligence stores it additively at `players[fid].gear = {current, history≤10}` in the existing v1 schema; it merges across devices (newer `observedAt` wins, history unioned) and travels in the JSON export. No schema version bump, no migration, nothing to roll back beyond reverting the commits.
- Slot mapping (verified against code and tests, not against the live provider): equipment id `10<slot><troop><quality>NN` with slot 1 Goggles, 2 Gloves, 3 Belt, 4 Boots, or explicit slot labels. Enhancement ≥ 101 is Red with 100 subtracted (existing behaviour; the raw value is kept and shown). Mastery comes from `refine_level`/`rlv`.
- `player_details` widened to any state was approved earlier; that is a source change to the edge function and **is not deployed**.

## Verification
- `node --test tests/*.test.js tests/*.test.mjs`: 863 pass, 0 fail (new: gear model, Intelligence gear storage, export, manual tier history/rollback/isolation/Compare).
- Both builds (`npm run build`, `roster-site` build, preview build) succeed.
- Browser (`tests/3573-hero-gear-browser.mjs`, Intelligence): widths 320, 375, 390, 430, 600, 768, 834, 1024, 1194, 1440 all pass: profile, tap-to-select auto-save, reload persistence, no automatic gear request, retrieval, all five heroes visible, local matrix scroll on narrow widths, inspector not modal, swap and metric switch make no request, view persistence, failed refresh keeps data, export image contains every hero, no console errors, no page overflow.
- `tests/3573-hero-gear-members-browser.mjs` (320/428/1280): row directly under troop tiers, subview and back. Existing `3573-soft-dark-profile-browser.mjs` and `3573-intelligence-browser.mjs` (the stale V8 "Saved intel" Compare step was removed; Compare V9.1 owns it) still pass.
- Screenshots reviewed at 320, 390, 1024, 1440 (equipment, chart, export). Defects found by looking and fixed: invisible chart bars, export header collision and unused width, narrow header wrap, lazy images not rendering.

## Known limitations (not hidden)
1. **Live provider unverified.** The sandbox has no network; field mappings are verified from code, fixtures and tests only. The first real retrieval should be checked against a known player.
2. **No existing quality palette** was found in the app; the quality colours (`gearModel.js`) are mine, following the game's rarity order. Replace if there is an approved palette.
3. Reference prototype fidelity was compared by screenshot review, not pixel diff; matrix column widths are compact by design.
4. Export artwork depends on the CDN allowing cross-origin images (`raw.githubusercontent` does); otherwise initials are drawn.
5. The sidebar-collapsed variant was exercised by the existing Intelligence sweep, not by the gear sweep.
6. Lab ranks from `player_details` are intentionally not ingested.

## Rollback
Revert the V2.9 commits. No schema, data or infrastructure change exists; stored `players[fid].gear` is ignored by older builds.

## Preview and deployment
Isolated preview: project `3573-intelligence-v8-preview` (synthetic data, banner, no production data). Production deployment requires explicit approval and has not been requested.
