# State 3573 — Player Retrieval Reliability: Final Report

Branch: `claude/state-3573-player-retrieval-vttfw1` (commits 500ff5f, 3b1a394, 952b44b, 86a34da on top of production `ebe7a41`).
Production is unchanged. **The incident is NOT declared resolved: the live retrieval path has not been verified (see "Live verification").**

## 1. Root cause (evidence-based, partly proven)

Proven:
- Provider usage and snapshot records stop abruptly on 30 Nov ~22:16 UTC, before the 6–7 Dec deploys, so the Dec deploys did not start the outage.
- Both Supabase consumers (`caroline3573` bridge, membership worker) fail with silent 503s. The bridge's provider `/usage` pre-check and shared-credit guard sit inside a catch that discards the reason, so the failure was invisible.
- The direct Vercel to Whiteout Stats path existed but was dormant: it needed a flag that was never set in production. With the bridge down there was no working route.
- When shared storage was unavailable, retrieved data was never merged into the device workspace, so a successful retrieval still showed as "unavailable".
- The 402 quota episode on 7–8 Dec contributed.

Not proven (leading hypothesis): the provider key rotated on Vercel (created 3 Dec, updated 5 Dec) was never updated in the Supabase secrets. No response bodies were logged and I have no key access.

## 2. Before / after

Before: browser, then Vercel `/api/priority-roster-refresh`, then Supabase bridge, then provider. Any bridge or storage failure meant total failure and a generic message.
After: browser, then Vercel direct, then provider, then validation, then safe merge (`preparePriorityRefresh`), then device persistence, then immediate availability. Supabase sync, Sheets and JSON sharing are downstream and independent. The bridge remains behind kill switch `STATE_3573_DIRECT_LOOKUP_ENABLED=0`.

## 3. Changes
- Server: default-on direct retrieval; categorised failures (auth_rejected, rate_limited, timeout, network, server_error, unexpected_response, schema_changed, empty_roster, budget_*, busy); one bounded retry honouring Retry-After (at most 10 s); duplicate-refresh guard (423 busy); correlation id; sanitised structured diagnostics.
- Client: local merge when remote sync is unavailable; Web Lock cross-tab guard; last attempted / successful / complete timestamps; bounded history (20) with expandable technical details; scope-labelled counters; 72 h policy kept.
- Edge functions (source only, NOT deployed): sanitised reason logging for pre-check failures.
- No failure path deletes players, marks transfers, resets timestamps or replaces cached data with empty results (tests below).

## 4. Test results
- Unit/integration: `npm test` gives 768/768 pass, including 16 reliability scenarios, 8 local-persistence scenarios and 2 log-safety tests. Before the fix the 16 reliability tests failed 16/16 (`evidence/01-before-fix-test-run.txt`). A mutation check confirmed the tests fail when the fix is removed.
- Browser (Playwright, rebuilt bundle): workspace, frontend-performance, offline, retrieval-recovery (new), portable-leadership (updated), smoke, player-management, organiser-profile and command-centre all pass.
- `portable-leadership` was changed deliberately: with database and spreadsheet down, fresh data is now saved on the device instead of a temporary read-only view.
- Pre-existing failures, identical on untouched `ebe7a41`: `event-planner`, `attendance` and `planner-layout` browser tests. Not caused by this work. `membership-refresh-e2e` needs the `postgres` package and a database, so I did not run it.
- Screenshots in `evidence/browser-*.png`.

## 5. Live verification — BLOCKED
- The sandbox proxy denies api.whiteoutstats.com and the production site. I have no API key and no leader login.
- No preview exists for this branch (Vercel built none). Preview and production share `WHITEOUTSTATS_API_KEY` and the Redis credit store, and preview direct mode needs `INDEPENDENT_API_PREVIEW=1`. Enabling it would spend production credits.

## 6. Remaining risks
1. Default-on direct mode and the Supabase worker may both spend provider credits. Credit guards fail closed, but a bounded pilot is advisable.
2. Direct mode needs a Redis host ending `.upstash.io` (unverified) and a valid Vercel key.
3. If the Supabase secret is stale, bridge and worker stay down until it is updated. The app no longer depends on them for retrieval.
4. Root cause of the bridge 503 is unconfirmed until Edge Functions are redeployed with the new logging.

## 7. Rollback
- Instant: set `STATE_3573_DIRECT_LOOKUP_ENABLED=0` (restores the bridge path).
- Full: promote/redeploy production commit `ebe7a41` (`dpl_9vyhRpWVuP61ejyqrruMdR6Cq8Bp`). No data migrations were made, and the device history keys are additive.

## 8. Recommendation
Do not deploy to production yet. Approve a preview with `INDEPENDENT_API_PREVIEW=1`, run one live refresh of a single alliance, then promote. Separately, authorise updating the Supabase provider secret and redeploying the three Edge Functions. I made no credential or production changes.
