# Frostdragon Tyrant — Registration V3 and Healing revision

Branch `claude/wonderful-meitner-tlisud`. Production is untouched; only previews are deployed.

## What changed
- **Reserves removed** everywhere (target, metrics, scoring, dedicated and shared assignments, templates, readiness). Teams are `{joiners, alliance}`.
- **Statuses**: Unreviewed / Shortlisted / Waitlisted / Rejected, independent of availability, role and qualifications.
- **Waitlist**: optional, no minimum, takes no capacity, never allocated until promoted. Teams page has a capacity-safe "Swap in" workflow (`replacePlayer`); Readiness Norah repairs can promote a waitlisted player. An empty waitlist never blocks anything.
- **Alliance count**: one authoritative count (`event.alliances`, bounded by `event.allianceOptions`). Capacity is fixed at 60 per alliance, so maximum = alliances × 60. Changing the count never overwrites targets; if it would displace placed teams or leave the roster over capacity the organiser must confirm, and nothing is silently trimmed.
- **Roster Requirements** (expanded by default, collapsible): alliance count, capacity bar per alliance, target participants + "Use maximum", rally leaders and Norah L5 (both counted inside participants). Integer validation with plain explanations.
- **Five metrics only**: Lab score/rank, Troop tier strength, Availability, Healing resources, City power. Attendance, Norah and voice were dropped from the weighted set; they remain visible qualifications.
- **Registration page** order: requirements → scoring → progress → Recommend → assessment → applicants (All/Shortlisted/Waitlisted/Rejected, search, sort, filters) → Complete registration.
- **Approve roster** needs: valid alliance count, target met, leaders confirmed, Norah met, within capacity. Changing the roster re-opens approval; downstream teams are kept and flagged for review.
- **Bug fixed on the way**: consecutive `act()` calls in one tick lost all but the last (bulk status changes). `histRef` is now updated synchronously.

## Scoring methodology
- Weights default 30:25:20:10:10 (the existing ratios, minus attendance/norah/voice), normalised and shown as five whole percentages that add to 100 (largest remainder). The illustrative 30/25/25/15/5 preview weights were **not** hardcoded; the organiser's weights are authoritative.
- Missing data earns no points, lowers evidence coverage and is never treated as zero. Lab rank is only a fallback when Lab score is missing, so it is never counted twice. All-zero or negative weights are rejected.
- **Healing (authorised change)**: `meatAttainment = min(1, meat/target)`, wood likewise; healing suitability = average; contribution = suitability × healing weight. Full precision internally; rounding only for display. Targets are configurable (M/B input such as `500M`, stored in plain units), validated (> 0), persisted, and are thresholds, not eligibility rules. Confirmed zero counts as 0% attainment; if either amount is missing or invalid the assessment is "incomplete", the missing resource is named, and no healing points are given (documented policy).
- Verified example (unit test): 500M/500M targets, 400M meat, 300M wood → 80% / 60% → 70% → 10.5 of 15.

## Migration (non-destructive)
`migratePlan` runs on load. Former reserves → waitlist; dedicated replacements who were shortlisted → ordinary joiners on their team (others → waitlist); shared-pool players stay shortlisted and become unallocated (flagged); `reservesTarget`, `shared`, and the three removed weights are dropped; capacity set to 60. The untouched legacy draft is kept in localStorage under `…:pre-v3`. Idempotent. Approved snapshots remain readable.

## Verification (evidence, run on this branch)
- Unit tests: `node --test tests/*.test.js` → 790 pass, 0 fail (includes healing cases at/above/below target, zero, missing, negative, invalid targets, M/B parsing, target change, manual-selection preservation, migration, capacity).
- Browser: `tests/3573-frostdragon-v27-browser.mjs` 116/116; `tests/3573-frostdragon-v3-registration-browser.mjs` 43/43 (alliance count, validation, Use maximum, healing targets persistence, sort/filter, bulk, undo, waitlist swap on Teams, legacy migration, 320/375/390/430/768/1024/1440 overflow and target-size checks). Visual gates: 0 overflow and 0 small touch targets across 32 stage/viewport combinations.
- Screenshots: `docs/frostdragon-v3-screenshots/`, `docs/frostdragon-v27-screenshots/visual/`.

## Limitations and deviations (honest)
- Only Chromium/Playwright emulation was run: no real iPhone/Safari/Firefox, no screen reader, no keyboard-only walk-through beyond the automated checks.
- The "Rally leaders confirmed" target is capped at the number of objectives (a plan with 4 objectives cannot confirm 9 leaders); the cap is what the progress card displays.
- Desktop side-by-side layout and the compact "‹ Battle plan" header from the reference were not rebuilt; the existing stage header with the stepper is used. Filters are an inline panel, not a bottom sheet.
- The 12 persona simulations and three heuristic reviews were not run as separate scored exercises; no review scores are claimed.
- Strategy, Readiness and Approval pages are only partly restyled; no shareable read-only link.
