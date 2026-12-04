---
name: release-acceptance-testing
description: Use before calling any change on this repo done, fixed, or ready — the mandatory regression/acceptance checklist and commands. Run before committing, before a PR, and before reporting completion to the user.
---

# Mandatory release acceptance and regression testing

Nothing on this repo is "done" on the strength of reading the code or writing a test that passes in isolation. Run the real commands and see real output before claiming success — this mirrors `superpowers:verification-before-completion`, scoped to this repo's actual commands.

## The checklist

1. `npm test` — runs `node --test tests/*.test.js roster-site/src/foundry/*.test.mjs`. Must be 100% pass, not "mostly passing" or "the new tests pass." Compare the pass count to the baseline you captured before starting, so a pre-existing failure isn't mistaken for one you introduced (or vice versa).
2. `npm run build` — the root `wos-alliance-manager` app. Must be clean.
3. `npx vite build roster-site` — the actual State 3573 site. Must be clean.
4. If you touched anything that talks to Redis (presence, rate limiting, any Lua-script budget): add or run a **real local `redis-server`** integration test, not just a mock-based one. See `tests/3573-presence-store.test.js` or `tests/3573-shared-provider-redis.integration.mjs` for the two patterns already in use (per-test unix socket vs. fixed port). Mocks can't catch atomicity/retry-storm bugs in the Lua script.
5. If you touched the event planner, offline/outage handling, or anything the Playwright browser suite covers: run the relevant script directly (`node tests/3573-event-planner-browser.mjs`, `node tests/3573-offline-browser.mjs`) against a real build, not just the unit tests. CI builds an isolated fixture first (`BUILD_PROFILE_FIXTURE=1 vite build` inside `roster-site/`) — reproduce that if the change could affect it.
6. If CI exists for the branch (check `.github/workflows/`), after pushing, verify the actual run result with `gh api repos/caroline3543/3543-intel/actions/runs/{id}` — don't assume green from "the workflow looks right."

## What counts as a regression

Compare behavior before/after, not just "tests still pass." A test suite with gaps can stay green while behavior breaks. For anything touching shared state (Redis budgets, Supabase migrations, membership data), think through: what happens on retry, on partial failure, on concurrent access — then write a test for the scenario you're worried about if one doesn't already exist.

## Before reporting to the user

State the actual commands run and their actual pass/fail counts (e.g. "4/4 pass in the new suite, 704/704 in the full suite, both builds clean") — not "tests pass" as an unverified summary. If something couldn't be verified (e.g. no browser available, a dependency missing), say so explicitly rather than implying it was checked.
