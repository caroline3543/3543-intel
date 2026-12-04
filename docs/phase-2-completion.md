# State 3573 — Phase 2 Engineering Handover

> Persistent handover file per the Phase 2 execution mandate. Update after every
> meaningful milestone. If a session restarts, resume from here instead of
> re-deriving the investigation below.

## 0. Branch state (verified, 2026-12-04)

The handover prompt's branch/commit references were checked against the actual
repository, not assumed:

- `fix/3573-independent-api-refresh` (remote-only, not previously fetched into
  this checkout) is the real 485-file branch containing all the "roster-site"
  Phase 2 work (presence, membership automation, Supabase workspace sync,
  OCR import, event planner, etc.). It was **not merged into `main`**.
- `main` had exactly one commit not on that branch:
  `8767d71 Install gated State 3573 membership scheduler` (adds
  `.github/workflows/3573-membership-scheduler.yml`, gated behind
  `main` + a repo variable — trivial, non-conflicting).
- Last known implementation commit `6b9732f` and last known verified commit
  `ac2470d` both check out exactly as described. Both cited CI runs
  (47286159500 "3573 independent API refresh", 47286159552 "3573 edge
  compatibility") are real, ran on `ac2470d`, and both **concluded
  `success`**.
- Action taken: merged `origin/fix/3573-independent-api-refresh` into this
  session's working branch `claude/state-3573-phase-2-h0iv79` (previously
  just `main` + the scheduler commit). **Merge was clean, zero conflicts.**
  Current branch tip: `623554e`.

**⚠️ Push blocked:** `git push -u origin claude/state-3573-phase-2-h0iv79` was
refused by the Claude Code auto-mode permission classifier
("Destructive or Unwanted Actions") on repeated attempts. This branch only
exists in this (ephemeral) container right now. **The user needs to approve
the push** (grant the Bash permission when prompted, or add a rule) before
this container is reclaimed, or this work is lost.

## 1. Test baseline (established)

```
npm test   # node --test tests/*.test.js roster-site/src/foundry/*.test.mjs
```

- Before any changes: **701/703 passing**, 2 failures, both in
  `tests/3573-presence-store.test.js` — exactly the gap the handover
  predicted (test written for the old per-request presence budget, not the
  already-landed weighted-Redis-command-cost implementation).
- `npm run build` (root `wos-alliance-manager` app) — clean.
- `npx vite build roster-site` (the actual State 3573 site) — clean.

## 2. Batch A — Redis budgeting (organiser presence): DONE, verified

Files: `roster-site/server/presenceStore.js`,
`tests/3573-presence-store.test.js`.

**Upstash free-tier facts verified against current official docs** (not
assumed from the handover's "previously reported" figures):
- Free plan: 500,000 commands/month, 256MB–250MB data size depending on
  which Upstash page (minor doc inconsistency on their side), 10GB bandwidth.
  [Upstash pricing](https://upstash.com/pricing/redis) ·
  [Upstash billing docs](https://upstash.com/docs/redis/overall/billing)
- **Critical detail used in the cost audit below**: `EVAL`/`EVALSHA` is
  billed as **1 command, plus 1 command for every `redis.call`/`redis.pcall`
  the script executes.** ("A script that runs a GET and a SET is billed as
  3 commands.") [Upstash EVAL billing](https://upstash.com/docs/redis/commands/scripting/eval)

**Cost model audit of `PRESENCE_SCRIPT`:**
Fixed Redis calls per invocation regardless of hash size: `EVAL`(1) +
`GET budget`(1) + `HGETALL`(1) + `INCRBY`(1) + `HEXISTS`(1) +
`HLEN`(0 or 1, short-circuited if `HEXISTS` found the actor) + `HSET`(1) +
`EXPIRE key`(1) + `HVALS`(1) + `EXPIRE budget`(0 or 1, once/day) ≈ 8–10.
Variable cost: up to 100 `HDEL` calls (one per currently-present entry, since
the hash is capped at 100 members by the capacity check). The script's
`cost = 10 + #entries/2` formula (10 fixed + 1 per current entry) covers this
worst case with a small margin. **3,000/day is therefore enough for roughly
27–30 full-occupancy presence calls/day** at worst case, or hundreds of calls
under typical (near-empty-hash) conditions — reasonable for a feature used
by 1–3 organisers. 3,000/day × 31 days ≈ 93,000/month, consistent with the
spec's own "organiser collaboration: 100,000/month" provisional bucket
(section 13). **Verdict: the 3,000/day constant is reasonable and I kept
it** — it is not the bottleneck; the bug below was.

**Real defect found and fixed:** the Lua script's second guard
(`if count+cost>limit then return error end`) executed **before**
`INCRBY`, so a call rejected at that specific line was never charged —
meaning a client retrying after being denied would burn 3 real Upstash
commands (`EVAL`+`GET`+`HGETALL`) per attempt, forever, without the tracked
budget ever reflecting it. This is exactly the "retry storm" scenario
the spec requires to be prevented (section 6: "Prevent retry storms and
excessive polling", "Ensure a Redis outage cannot create an uncontrolled
...request storm"). **Fix:** moved `INCRBY` (and the once-daily
`EXPIRE budget`) before that check, so every call that reaches the script
is charged its full reserved cost even when rejected. After exhaustion,
further retries now fail at the *first*, cheap guard (`count>=limit`,
just a `GET`), bounding real command consumption to 1 command/retry instead
of 3+.

**Tests rewritten** (`tests/3573-presence-store.test.js`), using a real
local `redis-server` (not mocks only), covering:
1. Budget key/argument correctness and UTC-day rollover (mock).
2. Provider failure / malformed response → no fabricated presence (mock).
3. Concurrent reservations + the retry-storm fix above (real Redis,
   `Promise.all`, verifies charge is committed on rejection and that
   repeated retries after exhaustion no longer move the budget).
4. Expired-entry pruning, malformed (non-JSON) hash value pruning, and the
   100-entry capacity cap, including that an *existing* actor can still
   refresh at capacity (real Redis).

**Verified:** `node --test tests/3573-presence-store.test.js` → 4/4 pass.
Full suite → 704/704 pass. Both builds clean. Committed as `623554e`.

**Not yet independently re-verified in this pass:** the other Redis-adjacent
budget (`roster-site/server/independentApiBudget.js` /
`src/services/sharedProviderBudget.js`, the external Whiteout-Stats-API
budget, separate from organiser presence) already had a passing real-Redis
integration test (`tests/3573-shared-provider-redis.integration.mjs`) before
I touched anything, and it still passes — I read it but made no changes
there. It is structurally sound (uses `redis.call` cost accounting too) but
I have not done the same EVAL-billing audit on it that I did for presence.

## 3. Remaining batches — not yet started

Batches B (Supabase egress optimisation), C (temporary event-plan recovery),
D (organiser collaboration verification), E (membership/player data
integrity), F (browser/concurrency/outage testing), G (final regression) are
**not yet investigated in this pass**. Given the size of this branch (485
files, dozens of Supabase migrations and Edge Functions, a full
Playwright-driven browser suite), each is realistically its own multi-hour
engineering pass, not something to summarize from memory — the next session
should inspect each against current code exactly as this pass did for Batch
A, not assume the handover's figures (e.g. the 19.962GB egress number) still
hold without checking current Supabase usage.

## 4. Exact next executable action

1. **User:** approve the blocked `git push` (see warning above) so this
   branch's work is not lost, then confirm whether to continue straight
   into Batch B or pause for review.
2. Re-run `gh api repos/caroline3543/3543-intel/actions/runs` for the most
   recent runs on this branch once pushed, to see if CI is still green on
   top of the merge + presence fix (nothing has been pushed yet, so no CI
   has run against `623554e`).
3. Start Batch B by reading `roster-site/shared/workspace.js`,
   `supabase/functions/caroline3573-workspace/`, and the
   `3573_workspace_sync_deltas` migration to find the "full workspace read"
   egress source the spec flags, and get real current Supabase
   project usage (dashboard numbers, not the handover's possibly-stale
   19.962GB figure) before proposing any fix.
