# CLAUDE.md

Engineering guide for Claude Code sessions on this repository. Read `CONSTITUTION.md` and `DESIGN_SYSTEM.md` first — this file does not repeat their rules, only adds what they don't cover.

## What's here

Two naming eras of the same repo:
- **State 3543 ("Sunfire Command")** — the original alliance-management PWA at the repo root (React 18 + Vite, no TypeScript, inline styles only). `CONSTITUTION.md` and `DESIGN_SYSTEM.md` govern it.
- **State 3573** — a newer feature area under `roster-site/` (organiser presence, membership automation, Supabase workspace sync, OCR import, event planner), backed by Supabase (Postgres 17, Edge Functions in Deno/TypeScript) and Upstash Redis (REST/EVAL). `docs/phase-2-completion.md` is the live handover for ongoing engineering work here — read it before starting new work in `roster-site/`.

Backing infra:
- Supabase project `3543-intel` (id `nrksysaynoklqzhyhnmd`), used for persistence and Edge Functions.
- Upstash Redis (`KV_REST_API_URL`/`KV_REST_API_TOKEN`) for rate limiting and presence. **Billing fact that matters for cost audits:** `EVAL`/`EVALSHA` costs 1 command plus 1 per `redis.call`/`redis.pcall` the script executes — a script that runs N real Redis operations is billed as N+1 commands. Free tier: 500K commands/month.
- Vercel hosts the deployed app; `main` auto-deploys to production there.

## Testing commands

```
npm test                        # node --test tests/*.test.js roster-site/src/foundry/*.test.mjs
npm run build                   # root wos-alliance-manager app
npx vite build roster-site      # the actual State 3573 site
```

Real-Redis integration tests need a local `redis-server` (see `tests/3573-shared-provider-redis.integration.mjs` and `tests/3573-presence-store.test.js` for the two patterns in use: a fixed port vs. a per-test unix socket). CI (`.github/workflows/3573-independent-api-refresh.yml`) also runs a Playwright browser regression suite (`tests/3573-event-planner-browser.mjs`, `tests/3573-offline-browser.mjs`) against an isolated build fixture (`BUILD_PROFILE_FIXTURE=1`).

A change is not done until `npm test`, both builds, and any relevant integration/browser test have been run and shown passing — don't report work as complete from reading the code alone.

## Engineering constraints (non-negotiable)

- **No production deploys.** Never run `vercel --prod`, `vercel deploy` without `--prebuilt` against a non-prod target, or `vercel promote`. A `.claude/hooks/block-production-infra.py` PreToolUse hook blocks these (and parses out quoted/heredoc prose so it doesn't false-trigger on commit messages that merely mention these commands) — do not work around it.
- **No preview deployments** either, for the same reason: `main` auto-deploys, and any deploy here risks production traffic.
- **No production Supabase mutations.** `supabase db push` / `supabase migration up` against the linked remote project are blocked by the same hook unless an explicit `--local`/staging flag is present. Develop and test migrations locally.
- **No force-push to `main`/`master`** — blocked by the same hook. Force-pushing a feature branch you own is fine.
- **Never push directly to `main`** — it auto-deploys. Work on a feature/working branch and let the user decide when to merge.
- **No disposable Supabase projects, no infra plan purchases**, no deletion/reset of production data.
- **Preserve existing functionality and design** — a fix or feature should not regress something already working, and should follow `DESIGN_SYSTEM.md` where it touches UI.
- **Use local or isolated test fixtures** — never generate unnecessary production traffic (real API calls to Whiteout Stats, real writes to the linked Supabase project) just to test something.

## Security requirements

- Never weaken auth, RLS policies, or rate limiting to make a test pass or a feature simpler.
- Never commit or print secrets (Supabase keys, Upstash tokens, API keys). Use environment variables / the request_credential flow for anything new.
- Any Redis-backed budget or quota (organiser presence, shared external-API budget) must charge its cost on every call that reaches it, including a call it ultimately rejects — a rejection that skips the charge is a retry-storm vulnerability (see `docs/phase-2-completion.md` Batch A for a real example that was found and fixed this way).
- When in doubt about a change's security impact, use the `security-review` skill or the `silent-failure-hunter` / `code-reviewer` subagents (from the pr-review-toolkit plugin) before considering the work done.

## Session continuity

For any multi-session engineering effort (not a one-off fix), keep a persistent handover doc under `docs/` (see `docs/phase-2-completion.md` for the current one) updated after each milestone: what's verified, what's not yet started, and the exact next action. Don't trust a handover doc's numeric claims (egress figures, usage stats, "previously reported" facts) without re-checking them against the current live source — docs go stale, the repo and the dashboards don't.

## Subagents worth using proactively

- `pr-review-toolkit:code-reviewer` / `silent-failure-hunter` / `pr-test-analyzer` before calling a change done.
- `pr-review-toolkit:code-simplifier` or `code-simplifier:code-simplifier` after a feature lands, to tighten it without changing behavior.
- `security-review` skill for anything touching auth, RLS, or request validation.
