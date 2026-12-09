# Bulk troop poll workspace: implementation report

Status: implemented and tested on branch `claude/state-3573-player-retrieval-vttfw1`. **Not deployed to production.**

## What was built
* **Members entry point**: a permanently visible secondary button, *Update troop tiers* (clipboard-edit icon), in the Members toolbar directly above the directory. It does not live in Options. It is hidden in the temporary read-only roster views, which cannot save.
* **Workspace** (`src/components/players/TroopPollWorkspace.jsx`): record, review, saved. It replaces the Members list while open, so filters, sort and scroll on Members are untouched when you return.
* **Logic** (`src/services/troopPoll.js`, `troopPollDraft.js`): pure, unit-tested helpers for the draft, directory search, review and the commit.
* **Wiring** (`roster-site/src/site.jsx`): `applyTroopPoll` and `verifyTroopPoll` use the existing shared-workspace updater and `retry()`.
* Reused: player ids, `TIER_OPTIONS` (the existing tier definitions), `playerNameFields`/`pastPlayerNames` (username, nickname, previous names), `PlayerAvatar`, `PRIORITY_ALLIANCES`, the `troops` / `troopTiersChangedAt` / `tiersUpdatedAt` / `profileLastUpdated` fields written by the profile troop editor, and the shared-workspace persistence and sync.
* Not changed: Members cards, global navigation, sorting controls, event workflows.

## Safety model
| Concern | Behaviour |
|---|---|
| Identity | Stable player ids everywhere. Usernames are only used for searching. Duplicate usernames show alliance and in-game ID and are never auto-selected. |
| Duplicates | Selecting a recorded player toggles them off, so an answer can never hold a player twice. A player can appear in several troop-type answers. |
| Conflicts | Two tiers for the same player and troop type coexist and are flagged at selection time. Review blocks saving until the organiser keeps one tier. |
| Nonrespondents | Never touched. The commit only maps over the respondents' records; every other player object is returned unchanged (asserted by reference equality in tests). Not voting is never treated as a negative. |
| Downgrades | Held back by default. They are only saved if the organiser ticks *Apply this lower tier*. |
| Stale data | The review stores each field's previous value. The commit runs inside the shared-workspace updater against the latest data and skips (and reports) any field that changed since review. Players removed meanwhile are reported. |
| Confirmed fields only | Only fields the organiser confirmed are written, with the same stamps the profile editor writes. Unrelated player data is preserved. |
| Local vs synced | "Poll saved on this device" appears after the local save. "Synced" appears only after `retry()` returns a server copy that contains every saved value. Otherwise the page says "Not synced yet" (with *Check sync again*) or "Cross-device sync is unavailable". |
| Drafts | Written to this device on every change. They survive reloads, interruptions and Supabase outages, restore with a *Keep / Start over* banner, and clear after a complete save. |

## Visual fidelity
Screenshots: `docs/troop-poll/reference/` (approved prototype) and `docs/troop-poll/implementation/` (real app) at 320, 390, 540, 768 and 1440 px, in five states (initial, recording, conflict, review, saved). All 8 required widths (320, 375, 390, 430, 540, 768, 1194, 1440) were captured and measured; the folder holds a subset to limit size.

`tests/3573-troop-poll-visual.mjs` measures the same elements in both and compares them. Result: **88 of 88 measurements match** (`layout-comparison.json`): title 28px / section heading 19px, 58px rows, 44px search, tier select, type buttons and gold action, 12px panel radius, gold `#D9B477`, panel `#192B3D`, zero horizontal overflow at every width.

Deliberate differences from the prototype (please confirm):
1. **Alliance filters and *Hide recorded* start collapsed on short phones** (viewport under 600px wide *and* under 760px high, e.g. 320x568). Pinned open they take about 40% of a small screen, which defeats "keep the answer and search accessible". They are open by default on 390x844 and larger, as in the prototype.
2. **Search and number inputs use 16px text** (the prototype uses 15px) so iOS does not zoom the page when they are focused.
3. **Review uses compact rows grouped by answer** rather than one panel per record, because 300 panels is unusable and the brief asks to avoid unnecessary cards. It also adds sections the prototype lacks: Conflicts, Not in the roster, Potential downgrades, Count differs and Check these players.
4. Real avatars, real names and the app's surrounding header and navigation replace the prototype's demo avatars and chrome. At 768px and up the app sidebar sits beside the workspace.
5. The saved page reports honest local and sync status instead of the prototype's "demo" message.

The original Members cards were re-captured and compared against the pre-change baseline: **24 of 24 card screenshots pixel-identical** (`tests/3573-members-card-fidelity.mjs`).

## Test results
* Unit: `node --test tests/*.test.js roster-site/src/foundry/*.test.mjs`: 788 pass, 0 fail (15 new in `tests/troopPoll.test.js`).
* Browser: `tests/3573-troop-poll-browser.mjs` runs 50 checks against a fixture of 669 directory players and a 300-respondent answer: entry point, search (decorative, duplicate, previous names, ID), focus retention, alliance counts, hide recorded, undo/redo, independent answers, conflicts, review, downgrades, save, verified sync, failed sync, concurrent edits by another organiser, draft restore with the shared service down, a 300-respondent poll saved with all 369 other players untouched, and 8 viewports. Also green: adaptive layout, player management, sidebar and toolbar, workspace, castle, smoke, bulk import and retrieval recovery.

### Performance (Chromium, this machine, fixture of 669 players / 300 respondents)
Time from a tap or keystroke until the next frame is painted:

| Condition | Select a respondent (300 taps) | Search (5 queries) |
|---|---|---|
| No throttling | median 16.6 ms, p95 17.7 ms, max 32 ms | median 8.6 ms, max 21 ms |
| CPU throttled 4x (rough mobile proxy) | median 52 ms, p95 95 ms, max 169 ms | median 17 ms, max 122 ms |

These are desktop Chromium measurements, not real phones. No on-device iPhone or iPad measurement has been made.

## Known limitations
* **Not verified on real iOS Safari or Android.** WebKit is not installed in this environment. On-screen keyboard behaviour was checked by shrinking the viewport to 360px high in Chromium.
* The browser suite cannot force the narrow race where another organiser's change lands in the instant between review and the Save tap. The stale-field detection is covered by unit tests (`commit detects concurrent edits…`). In the browser, changes that arrive while reviewing are reconciled before saving.
* Undo/redo history is in memory only: after a reload the draft returns, but undo history starts fresh.
* The draft is per device and per browser profile; it is not shared between organisers or devices.
* "Synced" means the server copy contained the saved values at check time. If another organiser changes the same field right afterwards, the check may report "Not synced yet" even though the save succeeded.
* Matching respondent counts is shown as a verification aid only.
* The directory list shows 100 rows at a time ("Show more"); search and filters cover all 669 players.
