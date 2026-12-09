# State 3573 frontend consolidation · Iteration 2

Production and starting point `94680733314b3587d719ce1f5ebced622874e48e`. Development branch `work/3573-frontend-consolidation-2`.

## Findings and changes

Player refresh already prevented duplicate outbound requests. Each streamed completion still re-sorted the same Members roster. Opening another tab also discarded the Members query, alliance, sorting, display options and loaded result count.

- Members and Workspace share one priority-refresh hook. It owns progress, the in-flight guard, retry scope, timeout, receipts and refresh history. Unmount cancels the browser request. Provider, persistence and quota policies are unchanged. Temporary retrieved rosters use the latest local snapshot set and keep the existing read-only recovery path.
- Roster visibility and alliance counts are derived from their inputs and reused during unrelated progress updates. The temporary roster merge and membership summary also reuse stable inputs. Membership summary time thresholds still refresh.
- Members browsing state stays in memory across tabs. A deliberate search, filter or sort change still resets progressive loading. Normal tab navigation restores scroll. Drill-down targets and planner return retain their separate navigation behavior. Bulk selection, open dialogs and signed-session data are outside browsing state.
- Castle readiness Undo checks whether the current battle and all affected players still match the original operation. The server repeats the operation and revision checks. An intervening edit blocks the entire undo. The UI acknowledges the request while the existing sync receipt confirms saving.

## Comparable browser evidence

Use `tests/3573-frontend-performance-browser.mjs` with an already built roster site. Run baseline with `PERF_BASELINE=1` against the starting commit. Run the candidate without that flag. Both runs use 650 synthetic players, HOT selected, the same five streamed completion records and three viewport widths. The comparator counter only includes fixture names and measures the work while alliance progress is advancing. Workspace request counts are from the normal fixture path.

| Width | Comparator calls before → after | Refresh requests before → after | Workspace reads before → after | HOT filter and scroll before → after |
| --- | --- | --- | --- | --- |
| 390 px | 774 → 0 | 1 → 1 | 2 → 2 | reset/0 px → retained/450 px |
| 820 px | 774 → 0 | 1 → 1 | 2 → 2 | reset/0 px → retained/450 px |
| 1440 px | 774 → 0 | 1 → 1 | 2 → 2 | reset/0 px → retained/450 px |

Observed quiet-run feedback samples were 38/34/35 ms before and 35/33/33 ms after. These include browser automation overhead and varied under concurrent load. They are neither field INP nor a measured latency improvement. The regression assertion counts redundant roster comparisons. The browser also verifies query retention and one outbound refresh under repeated clicks. Release JavaScript is 261.28 kB gzip versus 260.32 kB in Iteration 1.

## Release checks

- 726 automated tests passed, no skips, including isolated real Redis, authenticated API checks, revision safeguards and the stale Undo test. Repository, production roster and fixture builds passed.
- Browser checks passed for Workspace at six viewport sizes, Castle joiners/rally/Undo with axe, two independent browsers transferring player information during a simulated outage, Foundry and Canyon planners, and organiser profile linking in WebKit at six sizes.
- Browser screenshots show the existing [approved Workspace hierarchy](design-baselines/3573-workspace.md) with actual fixture progress. Desktop and tablet layout changes remain outside this iteration. Hosted outages and authenticated production writes were not induced. The mobile and iPad captures use browser viewport emulation.

[Phone capture](https://chatgpt.com/library?file_id=libfile_f7b7c11f465c8191b0b1541768b5f971&account_id=personal) · [iPad capture](https://chatgpt.com/library?file_id=libfile_134877658cec8191b111d7c2e6f76334&account_id=personal) · [Desktop capture](https://chatgpt.com/library?file_id=libfile_94f3f5ef4c6881918a350573b7f6b000&account_id=personal)

No schema migration, new polling or live service configuration changes. If a future release needs reversal, restore the production deployment for `9468073`. Approval is required for production and Iteration 3.
