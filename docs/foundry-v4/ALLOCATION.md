# Foundry V4 allocation (M3)

Source: `src/services/foundryV4/allocation.js`. Pure, deterministic: same input gives the same output (players are sorted by id before any tie-break).

## Modes
Two only: **Building priority** (default when a strategy is saved) and **Equal power**. No weighting sliders.

## Power
Raw integer Foundry power (thousands). Each player is summed once. Unknown power is never counted as zero: it is excluded from sums and placed at the median of known values for placement only; the UI reports the unknown count per team.

## Priority scoring
1. Each building has value = points/min × occupiable minutes + first-control bonus. Ranked buildings take values from the sorted pool in rank order; equal-priority groups share their mean.
2. Team demand = peak across opening and main phases. Support rows never add demand.
3. Gatherers: flagged players first, then evidence, then lowest known power. A dedicated gathering team is excluded from combat targets.
4. Leaders: strongest players to highest-demand teams (rally-flagged first).
5. Fill: largest-first to the team furthest below its target ratio; teams within 2% tie-break on teammate affinity.
6. Up to 100 pairwise swap passes to reduce deviation from target.
7. Within a team, opening buildings are assigned by weight.

## Safety
30 combatants max (10 subs separate). Locked players, manual moves and leaders stay put. Output is a preview; nothing applies until "Apply teams", which uses the existing revisioned `apply-balance` operation and so supports Undo. Nothing reshuffles when power or registrations change.

## Limits
Geography (map distance) is not modelled in scoring; it is shown on the Strategy map only. Roles are recommended and warn on conflicts; they do not block.
