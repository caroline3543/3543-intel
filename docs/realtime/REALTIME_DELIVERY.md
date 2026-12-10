# Realtime collaboration: delivery report

Branch `claude/event-planner-lifecycle-reset-tat2uf`. State 3573 leader workspace.
Everything measured below was measured against an **isolated** Supabase project with synthetic data
(40 players). Nothing here was measured on production. Production findings are listed separately.

## What it does

Leaders keep one receive-only Supabase Realtime connection. When any writer saves, a database trigger
broadcasts **only the new revision number** on the private topic `workspace:3573-leaders`. Each leader's
sync engine then fetches the change through the existing authenticated endpoint and merges it with the
existing conflict-safe logic. Realtime never carries workspace data. If Realtime is unavailable the app
keeps its controlled polling fallback, so live updates are an acceleration, not a dependency.

Parts:

| Part | Where |
|---|---|
| Revision bell trigger and receive-only policy | `supabase/migrations/20261211000000_3573_workspace_revision_bell.sql` |
| Session minting (Supabase Auth session, scoped by `app_metadata`) | `supabase/functions/caroline3573-workspace/realtimeSession.ts` |
| Dedicated session function (no workspace access) | `supabase/functions/caroline3573-realtime/index.ts` |
| Token relay for signed-in leaders | `roster-site/api/realtime-token.js` |
| Client bell, transport, sync integration | `roster-site/src/realtimeBell.js`, `realtimeTransport.js`, `sharedWorkspace.js`, `useSharedWorkspace.js` |

## The Run #2 failures: cause and fix

Run #2 of the live suite passed 6 of 10. Diagnosis, from the stored test output and the project's Auth and
function logs:

* **Cause.** Auth keeps one outstanding magic-link token per user. Two leaders asking for a session at the same
  moment each called `generateLink` for the same service user. The second call overwrote the first token, so the
  first caller's `verifyOtp` failed with `otp_expired`. The token endpoint mapped that failure to a permanent
  "unconfigured" answer, the client waited 10 minutes to retry, and that leader never connected. The Auth log shows
  two `/admin/generate_link` calls within milliseconds, then one `/verify` returning 403 `otp_expired`.
* **Effects.** Four failed checks followed from one missing connection: the two-leader connection check, the
  latency check (every trial was served by polling at 4 to 5 seconds, with no realtime frame), the
  subscription-count check (0 sockets) and the frames check (no frames received).
* **Fix.** Callers in one function instance share a single in-flight mint, and an `otp_expired` result is
  retried (at most three retries, with jitter) with a fresh link. Session failures are now transient, not
  permanent. Unit tests cover concurrency, retry, bounded retry and non-retry of other errors.
* **Confirmed in the logs.** Two simultaneous token requests produced exactly one `generate_link` and one
  `verify`, all 200.

Two further findings were faults in the test harness, not in the product, and were fixed in the tests:

* The frames check searched for the word "broadcast", which binary Realtime frames never contain, and demanded a
  payload of exactly `{revision}`. Realtime adds its own message `id`. The check now matches on topic and revision,
  allows exactly `id` (a UUID) and `revision` (an integer), and still fails on any other field or any workspace
  content in any frame.
* The suite needs a clean 40-player fixture before every run. Two runs failed because an earlier run had deleted
  a player and the stored rows had a different shape. What wrote that shape at 07:19:14 UTC was not identified.

## Results

Isolated project, local copies of the real leader API handlers, browsers on this sandbox's network path.

| Run | Result |
|---|---|
| Two-leader suite, workspace function (before the routing change) | 10 of 10 |
| Two-leader suite, dedicated function | 10 of 10 (latency p50 1594 ms, p95 1841 ms, max 2325 ms over 20 trials) |
| Four-leader run 1 | 8 of 8 |
| Four-leader run 2, dedicated function | 8 of 8 |

Four-leader detail (`four-leader-run-1.json`, `four-leader-run-2.json`):

| Measure | Run 1 | Run 2 |
|---|---|---|
| All four leaders live after opening at the same instant | 6.4 s | 2.5 s |
| Fan-out latency over 120 observations (p50 / p95 / max) | 878 / 1621 / 1790 ms | 1160 / 1826 / 3509 ms |
| All four edit different players at once: convergence (p50 / max, 5 rounds) | 2.5 s / 4.1 s | 2.6 s / 3.1 s |
| Leader offline, edits, rejoins: all converged after | 1.5 s | 1.7 s |
| Revision identical on all four at the end | 249 | 341 |
| Revision frames received, all four leaders | 256 | 256 |
| Token requests for four leaders | 4 | 4 |

The latency spread between the runs is real: run 2 had a p95 spike (carol as writer, max 3509 ms). One slow
observation in 120 is not a trend, and two runs are not a distribution. Do not read these as production latency.

Behaviour worth knowing: when two leaders edit the **same field** at the same instant, one value wins on the
other three leaders and the losing leader's page moves to `review` and asks for a decision. Nothing diverges
silently. This held in both runs.

## What these results do not show

* No production measurement. Network path, project size and region differ.
* Two four-leader runs, one clean pass each. Earlier two-leader runs varied between 0/10 and 10/10 while the
  causes above were being found. Repeat before relying on a single pass.
* The offline check uses browser offline mode on one leader, not a real network drop.
* The harness is a minimal player list on the real sync hook, not the full application screens.

## Production findings (read before deploying)

Checked read-only on the production project before changing anything:

1. **Production was not on the realtime schema.** No `caroline_sync` schema, no revision bell, and no
   `realtime.messages` policy. The site already in production contains the realtime client, so live sync
   was polling every 10 to 30 s.
2. **The sync-deltas migration is also unapplied in production.** The deployed function tolerates its absence
   (it falls back on a missing function), so the bell migration was applied with only the schema it needs.
3. **The deployed production workspace function is older than the repo.** It lacks the organiser-attribution
   commit action and the BAD alliance rename. The site fails safe for the affected actions (organiser
   assignment and plan restoration answer 503 with a clear message). This is a separate gap and was not
   changed here.
4. **Security review of the `authenticated` role.** Realtime sessions are real `authenticated` Auth sessions.
   In production every table that role can reach has row-level security, each policy pinned to one owner user id
   or to `owner_user_id = auth.uid()`, storage has no policies, and the only executable function is
   `save_event_if_unchanged` (not SECURITY DEFINER). A new service user matches none of these policies. The new
   `realtime.messages` policy is `SELECT` only, on one topic, and requires `app_metadata.workspace`. There is no
   insert policy, so a browser cannot publish.

## Deployment shape

To avoid re-uploading the live workspace function (about 100 KB across 21 files), sessions are minted by a
small, separate function `caroline3573-realtime`. It can read nothing and write nothing in the workspace, and a
fault in it cannot affect saving. The site's token endpoint calls it, and a test pins that target.

Order, with a check after each step:

1. Apply the bell migration to production. **Done before this report was written**: trigger enabled, policy
   present (`SELECT`, `authenticated`), RLS on `realtime.messages`, the trigger function not executable by
   `authenticated`, workspace row untouched.
2. Deploy `caroline3573-realtime` to production, with the same site-key check as the workspace function.
3. Deploy the site from this branch.

## Rollback

* Site: roll production back to `dpl_492rc6GpPJRNFNAcfx7d24feein4` or `dpl_H5BYbbWwjDbJTdbFAKPTtoEPCxSd`, or the
  previous production deployment named in the deployment record. Without the new function the client simply
  keeps polling.
* Function: delete `caroline3573-realtime`. Nothing else calls it.
* Database: `drop trigger caroline_3573_workspace_bell on public.caroline_workspaces;` and
  `drop policy "3573 leaders receive the revision bell" on realtime.messages;`. Both are additive and safe to
  drop while the app runs.

## Not verified end to end on production

The session function needs the production site key to call, which was not available here, and leaders'
sessions require a signed-in leader. So the first real connection can only be confirmed from production logs
once a leader opens the app. The deployment record below says what was and was not observed.

## Deployment record (2026-12-10)

Authorised by the user ("Deploy"), in this order.

| Step | What | Observed |
| --- | --- | --- |
| 1 | Migration `3573_workspace_revision_bell` on production | Applied. Trigger `caroline_3573_workspace_bell` enabled, policy present, RLS on `realtime.messages`, trigger function not executable by `authenticated`, workspace row untouched (revision 8592 before and after). |
| 2 | Function `caroline3573-realtime` v1 | ACTIVE, `verify_jwt` false. Deployed files match what was sent. `caroline3573-workspace` still v21, unchanged. |
| 3 | Site `dpl_JDruEf3K1pF9DXTb8FWixMFDrogf` (commit `5fd6c94`) | READY, aliased to `3573-caroline.vercel.app`, no alias error. |

Rollback target for the site: `dpl_F1D3pDwjUYerzVeCBXNx7kAJ2VfB` (commit `c027e5b`).

Checks after deploy:

* `GET /api/realtime-token` answers 405 (route exists, method refused).
* The home page still serves `/assets/index-DtDIdwfC.js`. This is expected: the client realtime code was already
  in that bundle, and this deploy changed only the serverless token handler, not the front-end source.
* Production function and Auth logs (22:40 to 22:56 UTC) show no call to `caroline3573-realtime` and no
  realtime service-user login yet. Only the unrelated membership worker appears (503s, not part of this work).

Not observed: a boot of the new function (the sandbox cannot reach the production Supabase host), a
successful session mint, a subscription, or a bell message on production. The first leader to open the app
will produce those. Until then the claim is "deployed and wired", not "proven live".
