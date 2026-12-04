---
name: engineering-handover-continuity
description: Use at the start and end of any multi-session engineering effort on this repo — how to read and maintain the persistent handover doc (docs/phase-2-completion.md or its successor) so work resumes cleanly across sessions.
---

# Persistent engineering handover and session continuity

Multi-batch engineering work on this repo spans sessions that don't share memory. The handover doc is what makes resuming cheap instead of re-deriving everything from scratch.

## At the start of a session continuing prior work

1. Read the current handover doc (`docs/phase-2-completion.md` or whatever supersedes it — check `docs/` if unsure which is current).
2. **Verify its claims against the real repo before trusting them**: branch names, commit hashes, file paths, "previously reported" numbers (egress figures, usage stats, test counts). A handover doc is a snapshot; `git log`, `git diff`, `gh api .../actions/runs`, and the live Supabase/Upstash dashboards are the source of truth. If they disagree, note the discrepancy in the doc and proceed from reality.
3. Resume from the doc's "exact next executable action" section rather than re-planning the whole effort.

## While working

Update the doc after each meaningful milestone — not continuously, not only at the very end. A milestone is: a batch/section completed and verified, a real bug found and fixed, a blocker hit that needs the user's input.

Each update should include, for what you just did:
- What was verified (commands run, actual output/counts — see [[release-acceptance-testing]]), not just "done."
- What's genuinely not yet started, stated plainly rather than implied as complete.
- The exact next executable action, specific enough that a fresh session with no memory could pick it up (file paths to read, commands to run).

## What NOT to do

- Don't let the doc accumulate unverified progress claims ("mostly working", "should be fine") — every claim should be backed by something you actually ran.
- Don't treat a stale number in the doc as current without rechecking it — it exists to save re-deriving *context*, not to replace rechecking *facts* that change (usage stats, CI status, branch state).
- Don't skip updating the doc because "it's a small change" — the next session (possibly you, with no memory of this one) needs it regardless of size.

## Format

Keep the doc's existing structure if one exists (numbered sections, a clear "next action" at the end) rather than restructuring it — continuity of format matters as much as continuity of content.
