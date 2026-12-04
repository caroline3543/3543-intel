#!/usr/bin/env python3
"""PreToolUse hook: block production Vercel deploys, unflagged Supabase remote
migrations, and force-push to main/master.

Only matches real shell command tokens -- heredoc bodies and multi-word quoted
strings (prose, e.g. a commit message mentioning these commands) are stripped
before matching, so this hook doesn't block on text, only on commands.
"""
import json
import re
import sys

HEREDOC_RE = re.compile(r"<<-?\s*['\"]?(\w+)['\"]?.*?\n\1\b", re.DOTALL)
QUOTED_RE = re.compile(r"'([^']*)'|\"([^\"]*)\"")


def strip_prose(cmd: str) -> str:
    cmd = HEREDOC_RE.sub(" ", cmd)

    def _quote_sub(m):
        content = m.group(1) if m.group(1) is not None else m.group(2)
        # Multi-word quoted content is prose (e.g. a commit message); a
        # single-token quoted value (a branch name, a flag) is a real
        # command argument and must stay visible to the checks below.
        return " " if re.search(r"\s", content or "") else m.group(0)

    return QUOTED_RE.sub(_quote_sub, cmd)


def main():
    try:
        data = json.load(sys.stdin)
    except Exception:
        return
    cmd = (data.get("tool_input") or {}).get("command") or ""
    sanitized = strip_prose(cmd)

    block = None
    if re.search(r"(^|[;&|\s])vercel(\s+--cwd\s+\S+)?\s+(--prod\b|promote\b)", sanitized):
        block = ("Blocked: production Vercel deploy/promote is not permitted under the "
                  "Phase 2 constraints (no production deployments, no preview deployments). "
                  "Build/test locally instead.")
    elif re.search(r"(^|[;&|\s])vercel\s+deploy\b", sanitized) and "--prebuilt" not in sanitized:
        block = ("Blocked: 'vercel deploy' without --prebuilt targeting a non-production build "
                  "is not permitted (Phase 2 constraint: no preview/production deployments).")
    elif re.search(r"(^|[;&|\s])supabase\s+(db\s+push|migration\s+up)\b", sanitized) and not \
            re.search(r"--local\b|127\.0\.0\.1|localhost", sanitized):
        block = ("Blocked: 'supabase db push'/'migration up' against the linked remote project "
                  "requires an explicit --local/staging target (Phase 2 constraint: no "
                  "production DB mutations).")
    elif re.search(r"(^|[;&|\s])git\s+push\b", sanitized) and \
            re.search(r"--force\b|\s-f\b", sanitized) and \
            re.search(r"\b(main|master)\b", sanitized):
        block = "Blocked: force-pushing to main/master is not permitted (Phase 2 constraint)."

    if block:
        print(json.dumps({
            "hookSpecificOutput": {
                "hookEventName": "PreToolUse",
                "permissionDecision": "deny",
                "permissionDecisionReason": block,
            }
        }))


if __name__ == "__main__":
    main()
