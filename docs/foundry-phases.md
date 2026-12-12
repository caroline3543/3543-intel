Production verified through 3573-caroline.vercel.app on 12 December 2026. Deployment dpl_DPdACXhyVdG3hWZK3NbkLXCiiwx9 serves d8c6543fc6f02a1b326905fe6fef902450e6b949 from work/foundry-integrated-1212. Default branch differs.

Keep eventPlanner, eventPower (integer per occurrence, shared across legions), relationships (reciprocal edges, bounded component search), teamPlanning operations, team library, direct Players entry, import recovery and attendance. FoundryTab currently uses fixed per-player building slots, separate from the new team-level phase responsibilities. Preserve legacy slots for individual tasks. Existing service-only commit acknowledgement wraps revision-checked JSONB workspace writes and workspace.js merges separate fields. Use optional versioned event fields and alliance library entries. No SQL changes. Older clients may omit unknown fields on replacement, so avoid mixed-version editing.

Rollback before release by discarding the preview branch. For an approved future release retain the deployment above and a pre-release workspace revision. Repoint hosting separately from data. Preserve newer revisions, reconcile newer edits before any restore, and leave optional JSON fields intact. No database rollback required for this branch.

## Verification at checkpoint 05

The isolated sample runs the real EventPlanner component with a session-only host. Build it with node tests/phase-preview/build.mjs after npm ci. Use Python Playwright and CHROMIUM pointing to a local Chromium executable for the two scripts in tests/phase-preview. No production API, credentials, imported account data or Supabase client are supplied. The sample intentionally cannot test remote OCR, shared presence, or real server writes.

| Check | Observed result |
| --- | --- |
| npm test with temporary Redis 7.4.2 on PATH | 1,340 passed, 0 skipped, 0 failed. Updated one obsolete expectation for unknown versus confirmed negative reliability. |
| Vite build in roster-site | Passed. Existing large chunks trigger a warning. |
| phases.test.mjs and 3573-integrated.test.js | Phase inheritance, unlocks, point limits, handovers, omitted sites, strategy projection, atomic relationships, stale restore and parallel workspace edits passed. |
| layout.py | Chromium, 390, 430, 768, 1024, 1280 and 1440 px. Five views per width. No horizontal document overflow. Tablet and desktop balance and map stayed visible after scrolling. Phone balance scrolls. |
| journeys.py | Empty registration with integer 13467 through generation and review, saved strategy reuse with Undo and Redo, phone phase edit and PNG, tab reload and resume, withdrawal and change-only output passed. |
| Accessibility | Keyboard focus and axe-core WCAG 2.0/2.1 A and AA tags at 390 px, five default views, no reported violations after correcting power button labels. Reduced motion enabled. |
| Public preview | https://caroline-foundry-phases-1212-jfrqj63r5-sunfire-castle-planner.vercel.app returned 200 for all three static assets anonymously. Each matched local bytes. |

The reconstruction uses the current planner header and schedule controls with a separate sample banner. The phase map uses schematic coordinates. Legacy player building instructions remain separate from team phase instructions. The team allocator uses relative weights and existing relationship constraints. Coverage suggestions use priority, workload, relative distance and recorded power. They do not jointly optimise all possible allocations and phase schedules. Role text is editable for team leaders and looters. No unverified translations, travel timings, benefits, exact workshop markers or chat splitting are provided.

Remaining release checks include live organiser replacement and competing saves in an isolated test database, real iOS keyboard and VoiceOver, external OCR and authenticated Events entry. The original sync failure was not reproduced. No production write or database migration was performed.
