# State 3573 frontend consolidation · Iteration 6 first gate

Production baseline `026a418d1cbf674bfaac035a37c84cb1ee5518d6`, Vercel rollback deployment `dpl_52jQpgsr3avyTQ6sL1FbPcTLNMq6`.

Foundry, Canyon Clash and the existing TAL organiser panel identify the recorded creator and last recorded editor with server times in UTC where available. They display the name, username and alliance captured at the time. Old plans with no known creator show “Not recorded.” A new occurrence cannot inherit attribution from the previous event. The panels read the last confirmed shared copy. A local edit keeps its waiting status until that copy catches up. Confirmed offline attribution is identified as such.

The existing workspace write path derives the actor and self-declared profile claims from a signed session, checks the submitted workspace revision and stamps attribution using the roster at the time of the save. The panel never displays internal session identifiers. Shared leader access and player linking permit self-reported attribution. Strong individual accountability would require a separate decision on individual authentication. This preview requires no data migration, backfill, permission change or Supabase function deployment. TAL remains paused in production.

## Following approval gates

1. Review the existing history and previous-version controls. Agree on which actions should be retained, who should see them and how the interface should distinguish edits from restorations.
2. Review the existing revision checks with two organisers editing the same plan. Agree on conflict handling for overlapping edits, offline changes and restoration before expanding that behaviour.

The release checks cover historical attribution across roster changes, unknown creators, ignoring submitted attribution for display, new event occurrences and the existing stale-restoration test. Browser checks exercise the Foundry organiser panel with seeded shared data. Production deployment requires approval.
