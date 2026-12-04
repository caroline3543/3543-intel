---
name: free-tier-infra-optimisation
description: Use when auditing or optimizing Redis/Upstash or Supabase usage against free-tier limits on this repo — cost-per-call accounting, budget/quota logic review, egress reduction.
---

# Free-tier infrastructure optimisation

For keeping this repo's Upstash Redis and Supabase usage inside free-tier limits, and for auditing any budget/quota code that's supposed to enforce that.

## Upstash Redis — verified facts (re-check against current docs before relying on them for a new audit; they can change)

- Free plan: 500,000 commands/month, ~250-256MB data, 10GB bandwidth. [Upstash pricing](https://upstash.com/pricing/redis), [Upstash billing docs](https://upstash.com/docs/redis/overall/billing).
- **`EVAL`/`EVALSHA` is billed as 1 command, plus 1 for every `redis.call`/`redis.pcall` the script executes.** A script doing a `GET` and a `SET` costs 3 commands, not 1. [Upstash EVAL billing](https://upstash.com/docs/redis/commands/scripting/eval). This is the detail that's easy to get wrong when writing a Lua-script-based budget — always count the *real* Redis calls inside the script, including ones on a rejection path.

## Auditing a Redis-backed budget or quota

1. Read the Lua script line by line and count every `redis.call`/`redis.pcall`, including inside loops (worst case: a loop bound by hash size, capacity cap, etc.) and on every return path — not just the happy path.
2. Check that a call charged on a **rejected** reservation is actually charged. A common bug: the script reserves worst-case cost, checks the limit, and only calls `INCRBY` after the check passes — meaning a call that fails the check was never billed for the `EVAL`+`GET`+whatever-else it already cost. A client that retries after rejection then burns real commands for free, forever. (This exact bug was found and fixed in `roster-site/server/presenceStore.js` — see `docs/phase-2-completion.md` Batch A for the full writeup and the real-Redis test that proves it.) Fix: commit the charge (`INCRBY`) *before* the rejection check, not after.
3. Verify the daily/monthly limit constant against the real math: (fixed cost per call) × (expected calls/day) × 31, compared to the plan's monthly command budget, with the actual feature's expected usage pattern (how many concurrent users, how often they call it) — not a round number picked without justification.
4. Write a real-Redis test (local `redis-server`, not just a mock) for any budget's concurrency and retry-storm behavior — mocks don't catch atomicity bugs in the Lua script itself.

## Supabase egress / usage

- Get current numbers from the live project via the Supabase MCP tools (`get_advisors`, `get_issues`, `list_tables`, or the dashboard) — never trust a handover doc's cached figure (e.g. an "X GB egress" number) without re-checking it.
- Common egress sources to check first: a "full workspace read" pattern that re-fetches an entire row/table on every sync instead of deltas, missing indexes causing wide scans, and Edge Functions that return more columns than the client needs.
- Any fix must be verified against a local/isolated Supabase branch or fixture, never by pushing a migration to the linked production project directly (see `CLAUDE.md` deployment restrictions).
