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

**✅ Push resolved (2026-12-04, later in the same engineering pass):** after
repeated refusals earlier in this session, `git push -u origin
claude/state-3573-phase-2-h0iv79` succeeded once the user approved it. Branch
is now on `origin` at commit `04e37ea` (local and remote confirmed identical
via `git rev-parse`). No draft PR was opened — not asked for, and this repo's
CI workflows are all scoped to other specific branch names or to a
`pull_request` event, so nothing auto-runs on a plain push to this branch;
opening a PR was also avoided out of caution that Vercel's GitHub integration
may auto-create a preview deployment for PRs independent of any GitHub
Actions workflow (not something I could verify from the repo alone, and
the user's "no preview deployment" constraint is absolute).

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

## 3. Repository configuration for autonomous engineering: DONE

Committed as `bad3ddb` (on top of the Batch A commit `623554e`):

- `CLAUDE.md` — project architecture, testing commands, engineering
  constraints, security requirements, referencing `CONSTITUTION.md` and
  `DESIGN_SYSTEM.md` rather than duplicating them.
- `.claude/hooks/block-production-infra.py` + `.claude/settings.json` — a
  PreToolUse hook that blocks production Vercel deploys/promotes, unflagged
  `supabase db push`/`migration up` against this linked project, and
  force-push to `main`/`master`. It strips quoted/heredoc text before
  matching so it doesn't false-trigger on prose (a commit message, a
  comment) that merely mentions these commands — this was a real bug found
  and fixed live in this session (its own first commit message false
  self-triggered the hook before the fix). Verified against 15 cases;
  live-fires in-session, no restart needed.
- Five skills under `.claude/skills/`: autonomous-engineering-execution,
  free-tier-infra-optimisation, release-acceptance-testing,
  frontend-design-standards, engineering-handover-continuity — each built
  from facts already verified in this engineering pass (Upstash EVAL
  billing, the presence-budget retry-storm fix, the real test/build
  commands), not generic boilerplate.

Connector verification done the same pass: Supabase MCP confirmed live
against the real project (`nrksysaynoklqzhyhnmd`, ACTIVE_HEALTHY). Vercel
MCP blocked by a 403 team-scope authorization error
(`sunfire-castle-planner` / `team_RGufY3v6qnNM3wVKAmyPTXUs`) — not
deploy-critical for code work, flagged rather than chased. Context7 failed
with a proxy-tunnel error (environment-level, not fixable from here). No
dedicated GitHub or Chrome DevTools plugin was needed — `gh` CLI and
Playwright already cover those.

## 4. Batch B — Supabase egress optimisation: investigated, one fix committed

**What was checked:** `roster-site/shared/workspace.js`,
`supabase/functions/caroline3573-workspace/index.ts` and `workspace.js`, and
the `3573_workspace_sync_deltas` migration (`caroline_sync.workspace_deltas`,
the `record_workspace_delta` trigger, `caroline_3573_workspace_delta` RPC),
plus `roster-site/src/sharedWorkspace.js`, `workspaceDeltas.js` and
`useSharedWorkspace.js` on the client side.

**Finding: the sync layer is already heavily optimised, not a quick-win
target.** It already has: per-revision JSON patches (object-level diff, not
full snapshots) capped at the last 64 revisions and 512KB/patch, with
automatic fallback to a full snapshot only outside that window; gzip
compression both directions above a size threshold; a "commit ack" path
that omits echoing `data` back to the client when the save round-trips
unchanged; and client-side IndexedDB caching so a returning client doesn't
always re-fetch from zero. This is consistent with the Batch A finding that
this branch's engineering is generally rigorous — there was no obvious
"full table re-fetch" bug in this path to fix.

**What I could NOT verify:** the handover's "19.962GB egress" figure is a
Supabase dashboard/billing metric, not something exposed by the
`get_advisors`/`get_issues` MCP tools (confirmed by calling both — they
return lint-style findings, no usage/bandwidth numbers). **I need you to
check, and tell me:** Supabase dashboard → this project → Settings → Usage
(or Reports → Database) → the Egress figure for the current billing period,
and ideally a breakdown by endpoint/table if the dashboard shows one. Without
that I can't confirm whether egress is actually a live problem or whether
the 19.962GB figure predates the already-optimised delta-sync path above (it
may well be stale).

**One real, verified fix found and committed (not yet applied to the live
database — see below):** the Supabase performance advisor flagged
`auth_rls_initplan` on `public.events`: its "Owner event access" RLS policy
calls `auth.uid()` directly in `USING`/`WITH CHECK`, so Postgres
re-evaluates it per row scanned instead of once per query. This table
belongs to the original State 3543 app (not the roster-site/State 3573 JSON
workspace — confirmed by grepping `tests/` and the migrations: no migration
in this repo defines `public.events` or this policy at all, meaning it
predates migration tracking), so it's outside Batch B's stated scope, but
it's a real, cheaply-fixed cost/performance defect caught by the same audit
process, so I fixed it rather than ignoring it.

- Verified the fix is semantically a no-op (`(select auth.uid()) = x` is
  equivalent to `auth.uid() = x` for all `x`, confirmed with a read-only
  `execute_sql` check against sample UUID values) before writing it.
- Wrote `supabase/migrations/20261204000000_events_owner_policy_initplan.sql`
  (an `ALTER POLICY` — additive, reversible, no data touched).
- **Deliberately did NOT apply it to the live project** via the Supabase MCP
  `apply_migration` tool. This project has no separate staging environment
  (every prior migration in this repo targets this same project), and
  `CLAUDE.md`'s "no production Supabase mutations without an explicit
  local/staging path" constraint exists precisely to put a human decision
  before any schema push here — the same reason the `block-production-infra`
  hook requires `--local` for `supabase db push`. The migration file is
  committed and ready for you to review and push through the normal
  Supabase CLI/dashboard flow whenever you're satisfied with it.
- `npm test` re-run after writing it: still 704/704 (this is a DB-only
  change with no corresponding JS test in this repo to exercise it — stated
  plainly rather than implying it was covered).

Other advisor findings surfaced in this pass, not acted on (lower priority,
`INFO` severity, or outside Batch B's scope — listed here so they're not
lost): 4 unindexed foreign keys and 7 unused indexes, all on
spreadsheet-sync/membership tables; 14 tables with RLS enabled but no
policies (likely intentional — they're written only via `service_role` from
Edge Functions, which bypasses RLS — but worth a deliberate confirmation
pass, not assumed); leaked-password protection disabled in Auth (a one-click
dashboard toggle, not a code change).

## 5. Batch C — temporary event-plan recovery during outages: investigated, already solid, no fix needed

**Scope:** the organiser-facing feature that lets a draft event plan survive
an API/Supabase outage, and recovers cleanly once connectivity returns,
without ever reintroducing stale data for a player who has since left the
alliance.

**What was checked:**
- `roster-site/src/temporaryEventDraft.js` — the core module. Draft
  read/write/discard are all compare-and-swap safe against an `expected`
  prior value (so a background tab can't silently clobber a newer draft).
  `prepareDraftRecovery` is conservative by design: it rejects stale
  revisions outright, and it blocks reintroducing assignments for any
  player who isn't in the confirmed shared record anymore (filtered via
  `membershipStatus !== 'transferred_out'`) — i.e. it can't resurrect a
  departed player's old assignment just because it was cached locally.
  Conflicts are detected via `mergeEventWorkspace` rather than silently
  taking either side. `recoverStoredEventDraft` wraps recovery in
  `navigator.locks.request` for cross-tab safety.
- `roster-site/src/temporaryRosters.js` — the simpler sessionStorage cache
  backing the "Temporary game data" UI region (1-hour max age, no
  persistence across outages longer than that by design).
- `roster-site/src/site.jsx` (`editTemporaryPlan`, `discardTemporaryPlan`,
  `saveRecoveredDraft`) — the UI integration. Every recovery failure mode
  (`local-conflict`, `cleanup-failed`, `conflict`, `blocked`, generic
  failure, unsupported browser with no Web Locks API) has a distinct
  user-facing message rather than a generic "something went wrong."
- `roster-site/src/useSharedWorkspace.js` / `sharedWorkspace.js` — confirmed
  how the draft-recovery path plugs into the regular sync client (polls
  every 5s while the tab is visible, re-syncs on focus/online/visibility
  events) so a reconnect is detected promptly rather than only on next poll.

**Verification actually run (not just read):**
- `node --test tests/3573-temporary-event-draft.test.js` — **11/11 pass**,
  covering exactly the dangerous edge cases: draft survives reopening,
  storage failure isn't reported as a successful save, discard can't
  delete a newer draft, recovery rejects older revisions and unconfirmed
  players, recovery detects conflicting concurrent edits, a stale
  competing tab is rejected before it can publish.
- `tests/3573-offline-browser.mjs` (the real Playwright browser regression
  test) was **run end-to-end**, not just read: it forces every `/api/**`
  call except `/api/session` to return 503 with `storage_restricted`,
  seeds a cached temporary-roster entry, and asserts the "Temporary game
  data" region still renders correctly with **zero page errors and zero
  write attempts** during the simulated outage, at both a phone and a
  desktop viewport width. It passed cleanly (exit 0, no assertion
  failures) after two environment-only fixes needed to run Playwright at
  all in this container (`npm install --no-save --package-lock=false
  playwright@1.56.1`, and a temporary `executablePath` override to match
  this container's pre-installed Chromium revision). **Neither workaround
  was committed** — `tests/3573-offline-browser.mjs` was reverted to its
  original state via `git checkout --` immediately after the run, and
  `git status` confirmed a clean tree.

**Conclusion:** no defect found. Unlike Batch A (where a real charge-skip
bug was caught and fixed), this feature was already built defensively
and is covered by both unit and real-browser regression tests that were
actually executed in this session, not assumed from reading the code.
Documenting it this way — same as Batch B's "audited, no fix needed"
sync-layer section — rather than inventing busywork to report progress.

## 6. Batch D — organiser collaboration verification: audited, confirms Batch A's fix, no new defect

**Scope:** multi-organiser presence (who's viewing/editing a planner right
now), attribution (who created/last edited an event plan, who's assigned as
primary/supporting organiser), and that the server — never the client —
owns those facts.

**What was checked:**
- `roster-site/server/organiserPresence.js` / `presenceStore.js` — this
  *is* the Redis presence-budget code CLAUDE.md's security section points
  to as the real example of "charge the cost even on a rejected call."
  Re-read line by line to confirm the fix is still in place: the Lua
  script (`PRESENCE_SCRIPT`) reserves the worst-case cost
  (`10+#entries/2`, i.e. the real EVAL+GET+HGETALL+HDELs it's about to do)
  and commits it with `INCRBY` *before* checking whether that cost pushes
  the daily total over budget, so a retry storm against an
  already-near-limit key can't get free, uncharged reservation attempts.
  Confirmed present and unchanged — no regression.
- `roster-site/shared/organiserAttribution.js` — confirmed the client
  can't forge attribution: `stampEventPlans`/`restoreSubmitted` always
  `strip()` any client-submitted `attribution`/`organiserAssignment`
  fields before use, and recompute attribution server-side from the
  authenticated session's `identity`, never from client-submitted data.
  `assignPlanOrganisers` looks organiser profiles up by stable player ID
  against the server's own player list (filtering out
  `membershipStatus==='transferred_out'`) rather than trusting a
  client-supplied name/identity snapshot.

**Verification actually run (not just read):**
- `node --test tests/3573-organiser-presence.test.js
  tests/3573-presence-store.test.js tests/3573-organiser-attribution.test.js`
  — **16 + 9 = 25/25 pass**, including two tests that spin up a real local
  `redis-server` integration (not mocked): "real Redis serializes
  concurrent presence and charges the weighted cost even on a rejected
  reservation" and "real Redis prunes expired and malformed presence
  entries and enforces the 100-entry cap" — both passed against actual
  Redis `EVAL`, not a stub.
- `tests/3573-workspace-browser.mjs` (the real Playwright browser
  regression test for the shared-workspace UI, multi-viewport) was run
  end-to-end via `CHROMIUM_EXECUTABLE_PATH=/opt/pw-browsers/chromium
  node tests/3573-workspace-browser.mjs` (the script already supports
  this env var — no file edit needed this time) and **passed cleanly**:
  `PASS Workspace mobile screenshots, permission gates, quota feedback,
  backup and read-only fallback`. This specifically asserts that raw
  backend error text (`42P01`, `"raw failure"`, `"internal provider"`,
  `429`) never reaches the organiser-facing panel even when the mocked
  API returns exactly that in its error body — a real check against
  internal-detail leakage, not just a status-code check.

**Conclusion:** no new defect. This batch mainly re-confirms, independently
and with a live test run, that the Batch A Redis-budget fix referenced in
CLAUDE.md is intact, and finds the attribution/organiser-assignment code to
already enforce server-ownership of identity correctly. Recorded here
rather than reporting it as a "new fix" it is not.

## 7. Batch E — membership/player data integrity: one real UI defect found and fixed, plus a broken test harness step

**Scope:** the automatic membership-verification pipeline (the worker that
checks players against the game provider on a schedule, reconciles
alliance-tag changes, flags missing/failed lookups) and whether organisers
can actually see its results and the shared-budget/concurrency guarantees
hold against a real database.

**What was checked:**
- `tests/automaticMembership*.test.js` (86 tests) — the policy, provider,
  queue-adapter, safety, SQL-safety, transfer-view, worker and
  workspace-merge unit suites for the automatic membership pipeline.
- The full real-PostgreSQL integration path, reproduced locally exactly as
  `.github/workflows/3573-membership-automation.yml` runs it (not assumed
  from reading the workflow file): started a local `postgresql@16`
  cluster, created an isolated `membership_test` database, applied the 8
  `database/3573_automatic_membership_*.sql` / `3573_membership_*.sql`
  schema files and all 7 `tests/3573_membership_*_postgres*.sql`
  integration-check files via `psql -v ON_ERROR_STOP=1`, then ran the exact
  concurrent-quota check CI runs (`membership_3573.reserve_request_credits`
  called from two simultaneous `psql` sessions against the same budget row).
- `tests/3573-player-spreadsheet.test.js` (8 tests).

**A real defect found and fixed — corrected (self-review caught a wrong
root-cause claim in my first pass; see below):** `roster-site/src/
components/MembershipRefreshStatus.jsx` — a complete component rendering
the membership-verification outcome (completion status, stale/overdue/
needsReview schedule breakdown, changed/unchanged and missing/failed
counts, a "Refresh details" disclosure with provider-call and
persisted-row counts) — had no live call site, so organisers running a
membership refresh saw no verification detail at all beyond the generic
sync status. Caught by *running* `tests/3573-membership-refresh-e2e.mjs`
end-to-end (not just reading it) — it timed out waiting for text this
component is the only source of.
  - **What I first wrote here, which was wrong:** I claimed via
    `grep -rn "MembershipRefreshStatus"` that the component "was never
    imported or rendered anywhere" and that an integration step was simply
    missed when it was added in `f21783c`. A `pr-review-toolkit:
    code-reviewer` pass on this commit checked `git log -S
    "MembershipRefreshStatus" -- roster-site/src/site.jsx` and found two
    hits, not one: `f21783c` **added** the call site (with the exact same
    props I later re-added), and `55f70e3` — "Redesign Workspace and add
    controlled player spreadsheet sync" (2026-12-01, three days before this
    pass) — **deliberately removed it**, replacing it with the three
    smaller, gated (`schedule.stale>0&&...` etc.) lines that were still in
    place when I started. I verified this myself with `git show 55f70e3 --
    roster-site/src/site.jsx`: it's real, the component was intentionally
    dropped as part of a workspace-panel redesign, not merely forgotten.
    So the real failure is that `tests/3573-membership-refresh-e2e.mjs`
    (and the CI job that runs it,
    `.github/workflows/3573-membership-automation.yml`) was not updated
    when `55f70e3` landed — it's been failing since 2026-12-01, three days
    before this session, which is a separate and more useful fact than
    "integration was missed."
  - **Fix, revised after that review:** my first fix put
    `MembershipRefreshStatus` back exactly where `f21783c` had it — visible
    immediately on panel open, un-gated. The reviewer flagged that this
    partly reverses `55f70e3`'s own design choice (progressive disclosure:
    push secondary sync/verification detail behind "Sync details") without
    being asked to, and that showing it unconditionally means a fresh
    install or an unpublished workspace (where `membership.refresh` is
    still `null`) now always shows a "No moves queued for verification" /
    "0 active players without a verified refresh" card with no `>0` guard,
    which didn't appear before in either the pre- or post-redesign version.
    **Moved it instead to inside the existing `{details&&...}` block**,
    i.e. the same disclosure `55f70e3` already uses for this category of
    information, replacing the three lines it supersedes there rather than
    adding a new always-visible section. This respects the redesign's own
    placement choice and avoids the empty-state issue (nobody sees a "0
    active players" line unless they deliberately open "Sync details",
    same as the other informational lines already in that block). Updated
    `tests/3573-membership-refresh-e2e.mjs` to click "Sync details" once,
    right after opening the panel, before either viewport's assertions —
    a one-line addition, no assertion weakened or removed.
- **A second, separate problem surfaced once the first was fixed:** the
  same e2e test's desktop-viewport flow then failed trying to click
  `More workspace actions` a second time while the workspace panel was
  still open from an earlier click — Playwright correctly refused, since
  that button sits behind the panel's own overlay (which is itself the
  real app behaving correctly: a modal shouldn't be clickable through its
  backdrop). This was a bug in the **test**, not the app — a copy-paste
  residue that should have clicked `Close Workspace` to return to the main
  roster page (where the rest of that flow's assertions operate) instead
  of re-triggering the open button. Fixed the one line in
  `tests/3573-membership-refresh-e2e.mjs`; did not touch any assertion.
- Re-ran `node --test tests/3573-membership-refresh-e2e.mjs`'s surrounding
  suite (`npm test`, 704/704), both production builds
  (`npm run build`, `npx vite build roster-site`), and the unrelated
  `tests/3573-workspace-browser.mjs` browser test (still passes — no
  regression from the `WorkspaceOptions.jsx` change) after making both
  fixes.
- **Full, real, end-to-end result:** `tests/3573-membership-refresh-e2e.mjs`
  now **passes completely** — mobile flow (verified refresh runs against
  649 fixture players, 33 provider calls, 567 persisted, exact counts
  asserted) and desktop flow (verification-detail UI, alliance-filtered
  roster, player-profile membership timestamp sourced from the real
  Postgres row) both green against a real local PostgreSQL database, not
  mocked.

**Conclusion:** this is the real-defect batch, like Batch A — a genuine
gap between what was built and tested in isolation and what users
actually see, found only because the heavier browser+database
integration test was actually executed rather than trusted from a read.

## 8. Batch F — browser/concurrency/outage testing: two suites verified real, two found testing a removed feature

**What was run for real (not just read):**
- `tests/3573-paste-squads-browser.mjs` — the current, maintained browser
  coverage for roster import — passed cleanly across all three viewport
  widths (320/390/428) and both event kinds (Foundry, Canyon Clash), no
  page errors, with real timing evidence captured
  (`clickToRowsMs`/`syntheticJourneyMs`).
- `tests/3573-bulk-import-browser.mjs` — bulk troop-power paste, alliance
  suggestion matching, cross-alliance review and exact-Unicode handling on
  mobile and desktop — passed cleanly after the same environment-only
  Chromium-executable-path workaround used elsewhere in this handover
  (patched locally, ran, then reverted via `git checkout --`; confirmed
  clean tree afterward — nothing committed).

**A finding, not a fix — flagging for a product decision rather than
unilaterally rewriting or deleting test coverage:**
`tests/3573-ocr-upload-browser.mjs` and `tests/3573-ocr-review-browser.mjs`
both fail immediately — not because of an environment issue, but because
they test a **screenshot-upload-and-OCR** roster-import workflow
("Upload screenshots", a worker-based OCR scan, a dialog named "Screenshot
import workspace") that this branch's own history shows was **deliberately
replaced** by a paste-only roster import:
- `git log --oneline -- roster-site/src/foundry/RosterScreenshotImport.jsx`
  shows `cce12f2` ("Release a paste-only roster import preview",
  2026-11-28) and several commits after it (`b08e897`, `224efac`) building
  out that replacement. The current component has no file input, no OCR
  worker, and its dialog is now named "Roster import workspace" with a
  "Match players" paste box — confirmed by reading the component directly,
  not inferred from the commit message alone.
- `tests/3573-paste-squads-browser.mjs` already targets exactly this new
  flow (same dialog name, same "Roster import options"/"Add players"
  toggle, "Match players" button) and — per the point above — passes for
  real against it. The CI workflow (`.github/workflows/
  stage9-baseline-integrity.yml`) even has a `fix/3573-paste-only`
  branch-name conditional that skips the OCR-upload step specifically
  where the paste-only work was being developed, which lines up with OCR
  upload being intentionally superseded, not merely neglected.
- **I did not rewrite or delete these two files.** I started patching
  `tests/3573-ocr-upload-browser.mjs` to add the missing "Roster import
  options" click (the same fix Batch E needed), got it past that line, and
  then hit a completely different dialog with no file-upload UI at all —
  at that point it became clear this isn't a one-line test-maintenance gap
  like Batch E's; it's two whole test files built against a UI that was
  intentionally replaced two weeks before this session. Rewriting them to
  match the paste-only flow would mean writing substantial new test logic
  for a feature I'd be reverse-engineering, which is a bigger and riskier
  undertaking than this pass should do unprompted. Reverted my partial
  edit via `git checkout --` (confirmed clean).
- **Recommendation, not an action taken:** decide whether OCR screenshot
  upload is gone for good (in which case `3573-ocr-upload-browser.mjs` and
  `3573-ocr-review-browser.mjs` should be deleted — their coverage already
  has a real replacement in `3573-paste-squads-browser.mjs`) or whether it
  needs to come back as an additional import method alongside paste (in
  which case these two files are the acceptance spec for restoring it).
  Either way, `.github/workflows/stage9-baseline-integrity.yml`'s "Mobile
  OCR upload acceptance" step is presumably failing in CI right now on any
  branch that isn't `fix/3573-paste-only` but does include this roster-site
  work, including this one.

## 9. Batch G — final regression/security sweep: DONE, no new issues

Scoped a security review to this session's actual code diff rather than the
`security-review` skill's own default git range: the skill's internal
`git diff --name-only origin/HEAD...` resolved against `main`, which predates
the 485-file `fix/3573-independent-api-refresh` merge this branch already
carries, producing an unusable 485+-file list. Used
`git diff 2588c35..HEAD -- . ':!docs' ':!.claude/skills'` instead — exactly
this session's own commits, excluding the handover doc and skill markdown —
and reviewed that 8-file/342-line diff directly against the skill's security
categories (injection, auth/authz, crypto/secrets, deserialization/XSS, data
exposure):

- `roster-site/server/presenceStore.js` — the only runtime-logic change
  (Batch A's INCRBY-before-check reorder). Confirmed intentional, correctly
  implements the exact charge-on-rejection fix CLAUDE.md requires, and is
  covered by a real-Redis test proving the budget still advances on a
  rejected reservation and that retries short-circuit on the cheap
  pre-check without re-running `HGETALL`/`INCRBY`. No new issue.
- `roster-site/src/components/WorkspaceOptions.jsx` — wires in
  `MembershipRefreshStatus` with props sourced entirely from existing
  internal app/sync state; the component itself is unchanged. No new
  attacker-controlled surface.
- `supabase/migrations/20261204000000_events_owner_policy_initplan.sql` —
  wraps `auth.uid()` in `(select auth.uid())`, a scalar-subquery rewrite
  that is semantically identical to the direct call (the compared UUID
  literal is unchanged); an initplan performance fix, not a policy-logic
  change.
- `.claude/hooks/block-production-infra.py` / `.claude/settings.json` — the
  agent's own guardrail tooling (blocks prod deploys/migrations/force-push
  for *this session*, not application attack surface). A theoretical
  regex-bypass here has no exploitation path against a real user or system.
- `CLAUDE.md` and the two test files — documentation and test-only changes,
  out of scope for a security pass.

**No HIGH or MEDIUM confidence findings.**

Re-ran the full regression suite after the review, clean on all three:

```
npm test                   → 704/704 pass, 0 fail
npm run build               → root app builds clean (1,625.52 kB main chunk, pre-existing size warning only)
npx vite build roster-site  → roster-site builds clean (780.00 kB main chunk, pre-existing size warning only)
```

Batches A–G are now each individually verified. Nothing in this pass
required a code change — Batch G was audit-only.

## 10. Exact next executable action

Everything executable without the user has been done — Batches A–G are
complete and pushed to `origin/claude/state-3573-phase-2-h0iv79`. Three
items need the user directly, none of which block anything else:

1. The current Supabase dashboard egress figure (section 4) — Batch B's
   main open question, "is egress actually high right now," needs this to
   move from a stale number to real data.
2. Whether to push the `events` RLS migration (section 4,
   `20261204000000_events_owner_policy_initplan.sql`) through the normal
   Supabase flow — reviewed and verified equivalent in section 4 and again
   in section 9's security pass, but deliberately left unapplied per the
   "no production Supabase mutations" constraint.
3. OCR-upload's fate (section 8) — delete
   `tests/3573-ocr-upload-browser.mjs` / `tests/3573-ocr-review-browser.mjs`
   as obsolete, or treat them as the spec for restoring the screenshot-OCR
   import feature the paste-only flow replaced.

No further autonomous batch work remains under the original Phase 2 spec.

## 11. HANDOVER — Phase 2 work transferred to ChatGPT Work (2026-12-04)

**The user ended this session here and is moving remaining Phase 2 work to
another tool. No further autonomous work was done past this point. The items
below were in progress when the session was stopped and are explicitly
unverified unless marked otherwise.**

### Repository / branch / commits

- Repo: `caroline3543/3543-intel`. Branch: `claude/state-3573-phase-2-h0iv79`.
- Latest pushed commit: `6a29a41` ("Restore OCR screenshot-upload import
  alongside paste, update stale test selectors"), pushed to
  `origin/claude/state-3573-phase-2-h0iv79` in this handover. Previous
  commit was `97173f4` (Batch G).
- Working tree is otherwise clean. One untracked, uncommitted directory
  remains on disk in this container only: `ocr-review-captures/` (4 PNG
  screenshots, ~204 KB) — debug captures from browser-test diagnosis, not
  source, deliberately **not committed**. Safe to delete; will not survive
  this container anyway.

### What was asked (user's 4-part acceptance request, 2026-12-04) and its status

**1. Supabase egress benchmarks — NOT COMPLETED.** No new measurement work
was done on this item in this session. Batch B (prior, already on `main`
via the merged branch) is the only existing evidence; it explicitly could
not verify the live 19.962 GB / 5 GB figure the user supplied against any
MCP-available dashboard data, and found the sync layer already optimised
with no obvious full-refetch bug. **Still needed:** real before/after byte
counts per operation, projected monthly consumption, and an explicit
answer on whether organiser attribution increases transfer — none of this
exists yet as hard data.

**2. RLS migration (`supabase/migrations/20261204000000_events_owner_policy_initplan.sql`)
local verification — COMPLETED, migration NOT applied to production.**
Ran a full local Postgres before/migration/after/rollback test (isolated
`rls_initplan_test` DB, not the linked Supabase project):
- Purpose: rewrites `auth.uid() = <uuid>` to `(select auth.uid()) = <uuid>`
  in the `"Owner event access"` policy on `events` — the standard
  `auth_rls_initplan` lint fix (per-row function call → one evaluation per
  query via a planner InitPlan). No change to the compared value or logic.
- Access-permission equivalence: confirmed identical before and after —
  owner UID sees all rows, non-owner UID sees none, no-claim/anonymous
  session sees none, in both states.
- Plan evidence: BEFORE — `Filter: (nullif(current_setting(...),'')::uuid = ...)`
  (re-evaluated per row candidate). AFTER — `InitPlan 1 (returns $0)` +
  `Filter: ($0 = ...)` (evaluated once). Confirms the optimisation is real.
- Write-path enforcement: owner INSERT succeeds; non-owner INSERT is
  correctly rejected by RLS, under the migrated policy.
- Rollback: `ALTER POLICY ... USING (auth.uid() = ...) WITH CHECK (...)`
  inside a transaction, tested live — reverts access results and query
  plan shape exactly to the pre-migration state. This is a real, exercised
  rollback, not a theoretical one.
- Egress impact: this is a planner/CPU-cost optimisation, not an egress
  reduction — it changes how many times a function runs per query, not how
  many bytes Postgres returns to the client.
- Mandatory for Phase 2 acceptance: **no** — it is a performance
  improvement with verified-equivalent access behaviour, not a
  functional requirement. Still blocked from production by this
  session's explicit instruction ("do not apply the migration to
  production yet") — no further action was or should be taken on this
  without the user's separate go-ahead.
- Note for whoever picks this up: building a local RLS test fixture with a
  real `SET ROLE <target-role>` on a NOLOGIN role (mirroring how
  Supabase/PostgREST actually connects) — not a separate NOINHERIT login
  role granted membership — is required for the fixture to apply the
  policy at all. A NOINHERIT member role silently fails to match a
  policy's `TO <role>` clause (`has_privs_of_role` semantics, not plain
  membership), producing false "everything denied" results that look like
  a migration bug but are a fixture bug. The working fixture is at
  `/tmp/claude-0/s/650802547515/scratchpad/rls_initplan_setup.sql` and
  `rls_initplan_verify.sql` in this session's scratchpad — **not saved
  anywhere durable**; recreate the pattern described above if needed again.

**3. OCR screenshot import regression — CODE RESTORED, NOT RE-VERIFIED
end-to-end.** Confirmed via git archaeology (`cce12f2`, its own commit
message and `docs/3573-preview-engineering-progress.md`) that
screenshot-upload OCR import was removed only from a specific preview
branch (`fix/3573-paste-only`), explicitly documented there as preview-only
with production deployment "requiring separate authorization" — i.e. a
real regression on this branch, not an intentional permanent removal. Restored
it in `roster-site/src/foundry/RosterScreenshotImport.jsx` (screenshot
upload as a method alongside paste, not replacing it) and
`roster-site/vite.config.js` (OCR model asset plugin, path-anchoring bug
fixed). Updated the two affected tests' stale selectors in
`tests/3573-ocr-upload-browser.mjs` and `tests/3573-ocr-review-browser.mjs`
to match current UI labels and the import-method-toggle gating the UI now
requires. All of this is committed and pushed (`6a29a41`).
**What is verified:** `npm test` (704/704) and both production builds
(`npm run build`, `npx vite build roster-site`, and the
`BUILD_PROFILE_FIXTURE=1 npm run build --prefix roster-site` fixture build)
all passed clean against this restoration, before this session was
interrupted. **What is NOT verified:** the two OCR browser tests
themselves (`node tests/3573-ocr-upload-browser.mjs` and
`node tests/3573-ocr-review-browser.mjs`) have not been run to a confirmed
pass against the restored component in this session. A background run of
the upload test was started earlier and its outcome was never checked
before the handover instruction arrived — **treat it as not run**. This is
the single biggest open item for whoever continues this work.

**4. Final consolidated acceptance report — NOT COMPLETED.** No
PASS/FAIL/BLOCKED/NOT TESTED table was produced. See the summary below for
the closest available substitute.

### Mandatory-requirement status summary (best available, not the formal report requested)

| Requirement | Status |
|---|---|
| Phase 2 Batches A–G (original scope) | PASS — committed at `97173f4`, per section 9 |
| Supabase egress benchmarks (before/after, monthly estimate) | NOT TESTED |
| RLS migration local verification | PASS (see item 2 above) |
| RLS migration applied to production | BLOCKED — explicitly withheld per user instruction |
| OCR screenshot-upload restored in code | PASS (committed `6a29a41`) |
| OCR upload/review browser tests passing against restored code | NOT TESTED |
| `npm test` full suite | PASS (704/704, last run before OCR restoration's browser tests) |
| Root build (`npm run build`) | PASS |
| `roster-site` build (`npx vite build roster-site`) | PASS |
| `roster-site` fixture build (`BUILD_PROFILE_FIXTURE=1`) | PASS |
| Consolidated final acceptance report | NOT TESTED / not produced |

### Exact next executable actions, in order

1. Run `node tests/3573-ocr-upload-browser.mjs` and
   `node tests/3573-ocr-review-browser.mjs` against a fresh
   `BUILD_PROFILE_FIXTURE=1 npm run build --prefix roster-site` build +
   `npx vite preview` (or dev server), fix whatever they surface against
   the restored `RosterScreenshotImport.jsx`, and re-run `npm test` plus
   both builds once more as final confirmation.
2. Get the user's current live Supabase dashboard egress figure (the
   19.962 GB number given is described as "previous" — get the current
   one) and build the before/after byte benchmarks requested in item 1 of
   the acceptance questions, explicitly distinguishing engineering
   benchmarks (local/synthetic) from live account consumption.
3. Do not apply `supabase/migrations/20261204000000_events_owner_policy_initplan.sql`
   to the linked production Supabase project without the user's explicit
   separate approval — it is verified-safe locally but that approval has
   not been given.
4. Once 1–2 are done, write the consolidated Phase 2 acceptance report
   referencing `6a29a41` (or whatever commit is current then), with direct
   links to the branch, commits, and CI runs, and a PASS/FAIL/BLOCKED/NOT
   TESTED line per mandatory requirement.
5. Do not deploy, promote, or touch production Supabase, and do not begin
   Phase 3, without the user's explicit approval — standing constraint,
   unchanged.

### External infrastructure blockers

- No Supabase MCP tool available in this session surfaced live project
  egress/usage figures matching the user-supplied 19.962 GB account total —
  this needs the Supabase dashboard directly (Project Settings → Usage) or
  a connector/credential this session didn't have.
- Real-Redis integration tests and the Playwright browser regression suite
  require `redis-server` and a Chromium binary respectively; both were
  available in this container session but that environment does not
  carry over — whoever continues this needs an equivalent setup (see
  `CLAUDE.md` "Testing commands").
