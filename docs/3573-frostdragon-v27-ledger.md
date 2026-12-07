# Frostdragon Tyrant V2.7 — implementation ledger

Branch: `claude/wonderful-meitner-tlisud`, started from `work/3573-frostdragon-v23` @ f9ce34d (4 commits ahead of protected production `ebe7a41`).
Production (`3573-caroline.vercel.app`) is **not touched**: no deploy, promotion, auth, secret, database or Sheets change has been made or is planned without explicit approval.

## Reconciliation of the repository against the V2.7 handover (Milestone 0)

| Area | What already exists (V2.3 branch) | V2.7 decision |
| --- | --- | --- |
| Frostdragon UI | `roster-site/src/frostdragon/Frostdragon.jsx` — registration, drag-less allocation, coverage table, scenarios (V2.3 shape) | Keep and leave untouched. V2.7 is a new guided module in `frostdragon/guided/`; the old workspace stays reachable until the preview is approved. |
| Availability, Norah primitives | `availability.js`, `norahCoverage.js` (explicit proximity edges) + tests | Kept. V2.7 `guided/time.js` re-states the same half-hour full-slot semantics (verified against A02 14:15–15:45 → 14:30, 15:00). |
| Tier Troop Power | Foundry `FoundryTab.jsx` `tierValue`/`tierScore` (T10/T11 tables, mean of three types, `null` if any type unknown) | Reused verbatim in `guided/tiers.js`. Fixture ids such as `H8` are mapped to the app label `Helios FC8`. Fixture tier values are never treated as authoritative. |
| Members cards | `src/components/players/PlayerCard.jsx` (+ `PlayerIdentity`) | Reused in the guided UI (see UI milestone). |
| Design tokens | `roster-site/src/events/eventCommandCentre.css` (`--command-*`), `src/utils/constants.js` | Reused. No new palette, no purple (team colours blue/pink/green/yellow only). |
| Isolated preview | `roster-site/frostdragon-preview.html` + `BUILD_FROSTDRAGON_PREVIEW=1` build, separate Vercel project | Reused as the review vehicle; synthetic 56/180 fixtures are bundled (they are fictional, per handover). |

## Requirement → code → test evidence

| Req | Code | Test | Status |
| --- | --- | --- | --- |
| V27-05 scoring (weights, healing, coverage, missing data) | `guided/scoring.js` | `3573-frostdragon-v27-scoring.test.js` | Engine verified by unit tests. UI pending. |
| V27-05 shortlist (targets, locks, explanations, infeasibility) | `guided/shortlist.js` | same | Engine verified. |
| V27-10 data contract (import preview, no duplicate IDs, unknown ≠ zero) | `guided/fixture.js` | `3573-frostdragon-v27-fixture.test.js` | Verified for both fixtures. |
| V27-04 workflow (shared state, stale marking, derived completion) | `guided/plan.js`, `guided/stages.js` | `3573-frostdragon-v27-pipeline.test.js` | Engine verified. |
| V27-06 allocation (teams, joint solver, greedy baseline, carry dedicated/leave shared) | `guided/suggest.js`, `guided/alliances.js` | pipeline test | Verified; solver is a bounded local search, **not proven optimal** (status reported to the user). |
| V27-07 readiness (Norah matching, gaps, donor impact, repairs, hard vs warning) | `guided/readiness.js` | `3573-frostdragon-v27-readiness.test.js` | Verified on deterministic scenarios. |
| V27-04/08 approval, immutable snapshot, draft repair | `guided/approval.js` | readiness + pipeline tests | Verified. |

## Honest limitations (running list)

- Shortlist/solver measurements (runtime p50/p95, quality vs alternatives) are **not yet taken**; no quality claims are made.
- Norah matching uses same-alliance, team-membership and availability edges only. Per-rally proximity/timing compatibility is not modelled in V2.7 plans (the V2.3 `norahCoverage.js` module has explicit edges); unknown proximity is therefore not yet flagged in V2.7.
- 60-per-alliance capacity and the Capital/Spire objective names are illustrative pending rules verification (handover 02).
- No usability result exists. The 10 s / 5 s / 3-interaction / 30 s targets are targets, not measurements.
