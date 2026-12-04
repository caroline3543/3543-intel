---
name: autonomous-engineering-execution
description: Use when carrying out an authorized autonomous engineering pass on this repo (multi-batch work, fix-and-verify, "take over and complete X") — how to execute without excess ceremony while staying inside the Phase 2 deployment/security constraints.
---

# Autonomous engineering execution

For doing real engineering work on this repo (3543-intel / State 3573 roster-site) without a human in the loop for every step, while staying inside the hard constraints in `CLAUDE.md`.

## Before touching code

1. **Verify, don't trust, any handover prompt or doc.** Branch names, commit hashes, file paths and "previously reported" numbers go stale. Check them against the real repo (`git log`, `git diff`, `gh api .../actions/runs`) before acting on them. If a prompt's claims and the repo disagree, the repo wins — note the discrepancy and move on.
2. **Read `docs/phase-2-completion.md`** (or whatever the current handover doc is) for what's already done and what's next.
3. Establish a test baseline (`npm test`, `npm run build`, `npx vite build roster-site`) before changing anything, so you know what you broke vs. what was already broken.

## While working

- Prefer TDD: write/extend the failing test first, confirm it fails against the current code for the reason you expect, fix, confirm it passes. This catches "the test was wrong" vs. "the code was wrong" cases that matter a lot when auditing cost/security logic (see the Batch A presence-budget retry-storm bug in `docs/phase-2-completion.md` for a worked example).
- Do the audit, not just the patch. A spec will often describe a requirement ("prevent retry storms") that the landed code only partially satisfies. Verify the actual mechanism (read the real billing docs, the real Lua script, the real schema) rather than assuming the existing tests prove it.
- Batch logically, not by time. Finish one coherent unit (one Redis budget, one Supabase table, one test suite) before starting the next, and commit at each stable point.
- Use subagents for independent review, not for doing the work itself: `pr-review-toolkit:code-reviewer`, `silent-failure-hunter`, `pr-test-analyzer` after a change, before calling it done.

## Hard stops (do not route around these)

- Never push to `main`/`master`, force or otherwise.
- Never deploy to Vercel production or preview. The `.claude/hooks/block-production-infra.py` PreToolUse hook enforces part of this — if a command you need is blocked by it, that's a signal to find a local/safe alternative, not to disable the hook.
- Never mutate the linked production Supabase project directly (migrations go through `--local` first).
- If a push or other git operation is denied by the permission system, that's the user's call to make, not something to retry through variations. Say so plainly and move to other work.

## Keeping the human informed without stalling

Update `docs/phase-2-completion.md` (see [[engineering-handover-continuity]]) after each milestone, then keep going — don't wait for acknowledgment on routine progress. Do stop and ask when a decision is genuinely the user's (e.g. whether to continue into a new batch after something risky was found, or whether a blocked push should be retried differently).
