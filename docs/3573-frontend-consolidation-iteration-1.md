# State 3573 frontend consolidation · Iteration 1

State 3573 only. Production baseline `ced72251fe40504e8a731db20e7df3388f17b752`, Vercel deployment `dpl_Hhww8dBC6PmRiHrFYm8PigKx8gYB`. Branch `work/3573-frontend-consolidation-1`. The initial candidate was `6c898cb76d0b05c12f174a32fdb0c863d395bb95`. Both were checked on Vercel. The baseline is an ancestor of the continuation. Main's separate scheduler commit belongs outside this frontend iteration.

## Changes

- The handover commits `d2a1ed1` and `2d13f7b` separated the age of saved shared data from the time of the last connection check and preserved the backup and sign-out warning.
- `1b12630` uses a single scoped token source and shared button, icon, notice and service row in Workspace, portable sharing and profile linking. Service text and tones are driven separately by player retrieval, shared persistence and Sheets. Empty, unopened devices do not receive a misleading backup warning.
- Workspace handles Escape and Tab when focus has dropped to the page after an action disables. Closing returns focus to the exact header button that opened the panel. Portable transfer storage failure shows plain-language feedback and retains the original error for diagnostics. The failed write leaves the in-memory records and transfer receipt untouched.
- Approved mobile composition, gold refresh and Helios, and the optional red profile card are preserved. Phase 2 performance work, adaptive navigation, global search and planner changes stay in their scheduled phases.

## Component inventory

| Component | Use in Iteration 1 | Contract |
| --- | --- | --- |
| `CarolineButton`, `CarolineIcon` | Workspace, transfer, profile | Native controls, 44px touch baseline, decorative icons and existing surface variants |
| `CarolineNotice` | Retrieval and profile results | Live text with neutral, progress, success, pending or action tone |
| `ServiceSummary` | Three Workspace service rows | Native disclosure, text status as well as tone |
| `workspaceServices`, `workspaceBackupRisk` | Workspace | Independent conditions and a warning only for actual data at risk |
| Existing roster, planners, attendance, Castle, Charts and identity components | Preserved | Existing game rules, workflows, permissions and layouts |

Development examples are exercised in `tests/3573-workspace-browser.mjs` and `tests/3573-organiser-profile-browser.mjs`. The catalogue shows applied states from running app fixtures. The product navigation has no gallery route.

## Preservation and release evidence

| Area | Result and evidence |
| --- | --- |
| Workspace and Members | Pass in Chromium at 375×812, 390×844, 430×932, 768×1024, 1024×768 and 1440×900 CSS px. Refresh hierarchy, shared shortcut, streamed alliance progress, partial retry, no-change, history, independent statuses, offline fallback, backup and sign-out risk. Desktop Escape, trigger focus restoration and 200% browser layout zoom passed. |
| Profile identity | Pass at the same six sizes. Browser and signed session tests cover link, save name only, change, unlink, cached players, pending reload, interrupted save, stale or replaced sessions, and recovery. The profile dialog passed the scoped axe checks. R5 linking does not grant extra access. |
| Portable sharing | Pass across two browsers with independent leader sessions and simulated storage outages. Field-level conflict review, duplicate prevention, recovery snapshot, role gate and transfer receipt covered. The interrupted-write test proves no transfer was applied or marked as saved. |
| Events, Members, Compare and Changes | Pass in the navigation and Command Centre fixtures. Calendar, Reliability, filters, history and visible roster metrics retained. |
| Foundry and Canyon | Pass in planner browser tests at 390 and 1280, and attendance tests at six widths. Pending-only combatant bulk attendance and substitute participation remain distinct. |
| Castle Battle | Pass in the browser fixture at 320, 390, 820 and 1440, including rally controls, availability, recovery and scoped axe checks. The existing joiner eligibility rule remains unchanged. |
| TAL | Existing under-development production entry retained and browser-tested. Planner domain tests passed. The placeholder does not offer the full planner. |
| Sheets | Existing open/sync/preview paths, read-only fallback, authorised writes, conflicting spreadsheet edits and idempotent recovery exercised through fixtures and server tests. No live spreadsheet writes in this verification. |
| Service outages and data integrity | Pass with controlled provider and shared-storage simulations. Coverage includes rate limit, partial retrieval, fresh-but-local data, concurrent leaders, signed workspace requests, stale revisions and sync/transfer errors. A full production provider outage was not induced. |
| Automated suite | Pass, 725 tests with no skips, including the real Redis concurrency and allowance test over isolated loopback TCP. |
| Plan organisers, Iteration 6 follow-up | Browser checks cover the shared Foundry and Canyon panel, retained drafts, historical identities, saved versions, keyboard management and pending assignments. [Verification and scope](3573-frontend-consolidation-iteration-6.md#functional-verification). |
| Build | Repository build, roster-site release build and fixture build completed. Main release JavaScript measured 259.85 kB gzip on the production baseline and 260.32 kB on Iteration 1 using the same build command. No runtime performance gain claimed. |

WebKit 27.2 also passed Workspace and organiser profile at all six widths and Castle at 320, 390, 820 and 1440. The primary browser matrix uses emulated viewports. Physical iOS and iPad hardware were unavailable. The pinned Linux packages for the WebKit and Redis checks were extracted into temporary directories. No hosted service or production infrastructure was changed for these tests.

Browser fixtures and API unit tests use synthetic data. Browser profiles do not access the live database. The initial candidate's combined GitHub status reported successful Vercel builds. The listed browser and unit tests were run directly against the matching application source. Before deployment, verify the final preview Git SHA and anonymous authentication response against the branch.

## Visual comparison

- **V09 Plan organisers, Iteration 6 follow-up.** The [approved organiser reference](https://chatgpt.com/library?file_id=libfile_4da47ea2bd888191baebe7615d57c55c&account_id=personal) governs the expanded panel. The [Iteration 6 engineering record](3573-frontend-consolidation-iteration-6.md#visual-regression-correction) records the compact default, platform captures and review results.

- **V01 Workspace** follows the [approved upper and lower panels](design-baselines/3573-workspace.md). The gold button, three services, contextual warning and sharing retain their order. Service sublabels wrap below their titles on phones. Confirmed, pending and action states show text as well as colour.
- **V02 Members and V03 profile** retain the registered header, profile shortcut, red card copy, and compact green or gold header state after linking. The red card reference is [IMG_1600.jpeg](https://chatgpt.com/library?file_id=libfile_a9deae1b0f7081918715fbae87491b49&account_id=personal). The exercise uses synthetic names and counts.
- **V04 Events and V06 Castle** use the existing [Events references](design-baselines/events-design-correction/README.md) and [Castle reference](design-baselines/castle-joiners/README.md). The actual overview, event grouping, filters, roster rows and readiness controls were reviewed. Attendance and planner browser tests preserve the existing V05 workflows. Compare and Changes were exercised as unchanged V07 flows.
- **V08 concepts** `IMG_0087` through `IMG_0093` were reviewed. The semantic feedback reference applies here. Saved views, additional Undo, new player card variants, search and wide adaptive navigation are tracked by later iterations. `IMG_0094` documents the prior execution blocker.

[Visual comparison](https://chatgpt.com/library?file_id=libfile_512c7a13dc4c81918175ee5ce5b78091&account_id=personal) · [iPhone](https://chatgpt.com/library?file_id=libfile_fd943205f7c8819187b89ba5b89aa0f5&account_id=personal) · [iPad](https://chatgpt.com/library?file_id=libfile_022a709fdc5c8191b327616040369e27&account_id=personal) · [Desktop zoom](https://chatgpt.com/library?file_id=libfile_8222961b224481918158090cc6b484ce&account_id=personal)

## Rollback

The active production deployment remains the rollback baseline. The candidate requires no database migration, secret change or storage reset. Reverting the isolated frontend commits preserves existing local drafts and profile, transfer and sync state. Production and Iteration 2 require the owner's explicit approval.
