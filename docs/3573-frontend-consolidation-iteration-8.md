# State 3573 Caroline · Iteration 8 restoration safety

The original roadmap ends at Iteration 7. This follow-up addresses the two-organiser and version-restoration review recorded in the [Iteration 6 handover](3573-frontend-consolidation-iteration-6.md#following-approval-gates). The starting production commit is `30bfe30d86878a185565c98fb87081956ce9ea59`. Its Vercel deployment `dpl_8guJgTmiJ4N1jTTTvWvUe4fAp26A` is the production rollback target.

Ordinary workspace saves already required the shared revision to advance before confirming success. Restoration accepted the original revision if the response contained the expected plan. The client now requires the revision to advance for both paths. An unconfirmed response leaves the last verified plan on the device. The existing planner prompts the organiser to review the latest shared plan before trying again.

The regression fixture uses two workspace clients, separate device caches, server-side attribution, and an in-memory revision gate. It covers another organiser saving either before the restoration's fresh read or between the read and write. Both paths retain the newer work and attendance. A separate failing-before test exercises a valid-looking response with an unchanged revision and a successful response with a newer revision. These are controlled tests and do not modify production records.

This change uses the current conflict rules, attribution, identity, storage, and permissions. No migration is required. Individual identities or a new conflict-resolution policy would require a separate product decision.
