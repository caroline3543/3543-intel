# Iteration 1 — frontend stabilisation

Status: incomplete; not approved for production.
Baseline: ced72251fe40504e8a731db20e7df3388f17b752 (active production at investigation). Main diverges by one scheduler commit; do not merge it as part of frontend work. Design system, profile link, portable sharing, Castle rally teams, manual sync and independent API refresh branch tips are ancestors; ancestry is not functional verification.

## Changes
- d2a1ed1: distinguish shared data update time from connection check; warn when dirty local data is not verified saved; protect sign-out in that case.
- 2d13f7b: remove connection-check fallback from header age.

## Owner visual references
Seven supplied screenshots: semantic system states; saved views; attendance/Undo; three player card variants; global search; phone layout; tablet/desktop layout. Retain gold Helios per written interaction spec (preview green conflicts). Later features remain out of scope. Existing Workspace and organiser profile reference documents remain authoritative for those screens.

## Verification
Source inspection only so far. Local GitHub DNS resolution failed; GitHub connector reads/writes work. No push workflow runs returned for baseline. Preview SSO protection remains enabled. Full build, browser screenshots, outage tests, permissions, preservation register and performance evidence outstanding. No production changes or database migrations authorised. Rollback candidate by reverting isolated branch commits; production unchanged.
