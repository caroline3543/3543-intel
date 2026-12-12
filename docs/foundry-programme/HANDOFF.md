# Foundry programme — implementation report and independent-review handoff

## Exact references
- Repository: `caroline3543/3543-intel`
- Branch: `foundry/programme` (pushed). Code commit for the preview: see `PREVIEW.md` (deployment metadata names the exact SHA).
- Base: **`d8c6543`** — the commit actually deployed to production (`3573-caroline`, Vercel deployment `dpl_DPdACXhyVdG3hWZK3NbkLXCiiwx9`, branch `work/foundry-integrated-1212`). `main` (`878d967`) is three commits **behind** production; building on `main` would have reverted live relationship, team-library and direct-registration work. A first pass made on `main` is kept for reference only as `foundry/programme-v1-on-main` (local, not pushed).
- Production: untouched. No production deployment, no production database writes, no Edge Function deployment, no SQL migration.
- Isolated preview: separate Vercel project `caroline-3573-foundry-programme-preview` (no environment variables, no protection, synthetic fixture data, no API calls). URL in `PREVIEW.md`.

## What was built
One battle plan drives strategy, map, timeline, readiness and instructions: `plan.battle` inside the existing event-plan slot, plus the existing team fields. Nothing is stored twice.

| Data | Single source of truth |
|---|---|
| Relationships | deployed `talTeamPreferences.rules` + `pairs` (adapter: `src/services/foundry/relationships.js`) |
| Team identity and role | deployed `plan.teamMeta` (`role`: standard · gather · loot) |
| Exact team sizes | deployed `plan.teamCaps` (Teams › Set team sizes; blanks auto-filled) |
| Team setups, identities, saved strategies | deployed `talTeamPreferences.libraries['foundry:ALLIANCE']` (+ new `strategies`) |
| Strategy, phases, responsibilities, handovers, acknowledgements, notes, last-shared snapshot | new `plan.battle` (guarded field patches) |
| Registrations, power, locks, leaders, teams | unchanged existing fields |

New pure modules (`src/services/foundry/`): `battlefield` (reference data, theoretical points), `strategy` (presets, suggestion, inheritance, gathering transition, warnings, coverage, reuse), `plan` (A2 timeline model, readiness and single next action, fingerprints), `instructions` (team/full/change-only, contradictions), `constraints` (transitive groups, contradictions, oversize, lock conflicts, capacity, violations, move/swap planning), `solver` (constraint-first allocation), `intelligence` (leader suggestions, language reach, dependency, replacement), `battleOps` (merge-safe patches), `library` (strategies), `appearance` (palette audit).

UI (`roster-site/src/foundry/battle/`): Strategy, Plan, Review workspaces, battlefield map, A2 timeline, next-action bar. Teams keeps the deployed workspace, now with the sticky left balance column and the new allocator behind both generation paths. Attendance moved to the planner menu so the tab bar holds exactly the five approved workspaces.

## Architecture decisions
1. **Rebase onto the deployed commit**, adapt to its storage formats, and remove my duplicate relationship store, editor and library (kept deployed `Relationships.jsx` and `TeamLibrary.jsx`).
2. **Allocator replaced only after benchmarking** (`scripts/foundry-benchmark.mjs`, `benchmark-results.json`, 60 seeded fixtures per scenario, identical inputs):

| Fixture | Solver | Hard-rule violations | Median spread | Worst spread | Split preferred pairs | Median ms |
|---|---|---|---|---|---|---|
| standard | existing greedy | 143 in 59/60 runs | 0.44% | 2.61% | 1.63 | 1 |
| standard | deployed `solve` | 0 | 7.00% | 10.63% | 2.57 | 0.4 |
| standard | **proposed** | 0 | 0.55% | 3.48% | 0.35 | 129 |
| heavy constraints | existing greedy | 245 in 60/60 | 0.43% | 5.32% | 1.62 | 0.7 |
| heavy constraints | deployed `solve` | 0 | 6.47% | 53.8% | 2.62 | 0.3 |
| heavy constraints | **proposed** | 0 | 1.15% | 48.8% | 1.02 | 79 |
| no relationships | existing greedy | 0 | 0.37% | 2.32% | – | 0.8 |
| no relationships | deployed `solve` | 0 | 4.97% | 10.92% | – | 0.2 |
| no relationships | **proposed** | 0 | 0.27% | 1.06% | – | 11 |

   The proposed allocator is used for both the even path and the constrained path (it replaces the call to `relationships.solve` inside `balancePreview`). Large worst cases in "heavy constraints" are structural (a 9-player must-stay-together group in 5 teams of 6), and the preview explains them. Runtime is desktop Node; mobile is unmeasured. `solve` remains in the codebase for the benchmark and rollback.
3. **Battle edits are guarded patches**: each carries the value the editor saw; different fields merge, a changed field is refused (never silently overwritten), Undo is an inverse patch under the same guard.
4. **Additive and reversible**: JSON-only, new optional `battle` field validated server-side (`validateBattle`), shared/Edge workspace validators untouched (they must stay byte-identical and the Edge Function was not deployed).

## Tests and verification (all in this workspace)
- `npm test`: 1,316 pass, 8 fail. The same 8 fail on the untouched deployed commit `d8c6543` (7 need packages that can't be installed here — `xlsx` etc. — and 1 is an existing `talTeamPreferences` assertion). No new failures.
- New suites: `tests/foundry-constraints.test.js`, `tests/foundry-plan.test.js` (21 tests: constraints, solver, phases and totals 5,280/7,560/840, gathering transition, omissions, readiness for 23 combatants, merge/conflict/stale Undo, deployed team-op enforcement, instructions wording and privacy, replacement, palette, roles single-sourced).
- Browser (headless Chrome against the static preview build): 38 screenshots across 390/430/768/1024/1280/1440 (`screenshots/`, `browser-checks.json`): no horizontal overflow, no JavaScript errors, no controls under 36px in Strategy/Teams/Plan/Review; the Players list (unchanged deployed UI) still has small controls.
- Simulated first-time journey (`simulated-journeys.json`, script `scripts/foundry-preview/journey.py`): strategy → first allocation → suggested leaders → copy at all six widths in about 1.7–1.8 s of automation. **This is a script, not a human measurement.**
- Real Vite production build of the preview succeeded on Vercel (React 18).

## Known gaps (see LEDGER.md for every clause)
Missing: building benefits (data not supplied), phase-map image export, dated historical leader evidence, reinforcement trade-offs/contingencies, investigation of the observed sync failure, human usability testing. Partial: role-template editor, selected-player gathering picker, what-if/alternatives UI, coverage-mode toggle, handover connectors drawn on the timeline, battle-plan conflict review sheet, organiser name on battle edits, Players list density, legacy explicit negative traits.

## Rollback
- Deployment: nothing deployed to production. If this branch is later deployed and must be reverted, promote the current production deployment `dpl_DPdACXhyVdG3hWZK3NbkLXCiiwx9` (commit `d8c6543`).
- Data: the only new stored data is `plan.battle` and `libraries[...].strategies`. Older code ignores both; no migration to undo. To roll back the allocator alone, restore the `solve(...)` call in `balancePreview` and the earlier body of `balanceEventSquads` (kept as `legacyBalanceEventSquads`).

## Reproduce
```
git checkout foundry/programme && npm ci && npm test
node scripts/foundry-benchmark.mjs
cd roster-site && BUILD_FOUNDRY_PROGRAMME_PREVIEW=1 ../node_modules/.bin/vite build   # preview: dist/foundry-preview.html
python3 scripts/foundry-preview/shoot.py <preview-url>/ <outdir> '<plan json>'          # needs Playwright + Chrome
```
Preview scenarios: `?scenario=fresh` (first-time), `planned`, `conflict` (keep-apart rule added after teams were made), `incomplete` (23 combatants). Changes stay in the browser tab; "Reset scenario" restores the fixture.

## For ChatGPT Work (independent review)
Use `CHATGPT_PROMPT.md` from the package with this document, `LEDGER.md` and the preview. Work on a new branch from the exact preview commit (e.g. `foundry/programme-review`; the preview project also builds that branch name). Treat every "implemented" above as a claim to verify. Priority checks: hard constraints under concurrent edits, allocator quality versus the benchmark, single source of truth (no second relationship/role/size store), A2 timeline fidelity, mobile layout, copy and privacy of exports. Do not deploy production without Caroline's approval.
