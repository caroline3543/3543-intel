---
name: frontend-design-standards
description: Use before writing or changing any UI in this repo (React components, inline styles, layout) — points to the repo's actual design authorities and the hard rules that a generic frontend-design pass would otherwise miss.
---

# Approved frontend design standards

This repo already has its own design authorities — read them, don't reinvent or default to generic patterns.

1. **`CONSTITUTION.md`** — the hard, non-negotiable UI/data rules: no `window.confirm`/`alert`, no CSS files (one vendored exception for the Bear Hive iframe), no router, no hover states (mobile-first, tap-only), 44px minimum touch targets, max width 480px centred, furnace level always a string, UTC times only, Skill 5 joiner heroes only, `joinerMeta.js` as source of truth, Live Room state kept separate, no TypeScript yet, and size limits on components/hooks/services (300/150/200 lines).
2. **`DESIGN_SYSTEM.md`** — the fuller design system (colour tokens via `C.` from `utils/constants.js`, component patterns, etc.). Read the relevant section before adding a new UI pattern instead of inventing one that doesn't match.

## When these conflict with generic frontend advice

This app is a mobile-first PWA used one-handed during live, time-pressured events (5-hour SvS). A pattern that's good practice in general web design but violates a `CONSTITUTION.md` rule (hover-dependent interaction, a router, a native confirm dialog) is wrong here even if it's otherwise reasonable. The repo's own constitution wins.

## Before any UI change

- Check whether an existing component/pattern already does what you need (search `src/components` or the relevant `roster-site` equivalent) before writing a new one.
- Confirm touch targets, inline-style-only, and the 480px max-width constraint are respected.
- If genuinely introducing a new visual pattern not covered by `DESIGN_SYSTEM.md`, use the `frontend-design` or `design:design-system` skill for aesthetic judgment, but apply its output *within* the constraints above, not instead of them.
