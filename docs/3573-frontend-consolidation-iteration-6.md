# State 3573 frontend consolidation · Iteration 6 first gate

Production baseline `026a418d1cbf674bfaac035a37c84cb1ee5518d6`, Vercel rollback deployment `dpl_52jQpgsr3avyTQ6sL1FbPcTLNMq6`.

Foundry, Canyon Clash and the existing TAL organiser panel identify the recorded creator and last recorded editor with server times in UTC where available. They display the name, username and alliance captured at the time. Old plans with no known creator show “Not recorded.” A new occurrence cannot inherit attribution from the previous event. The panels read the last confirmed shared copy. A local edit keeps its waiting status until that copy catches up. Confirmed offline attribution is identified as such.

The existing workspace write path derives the actor and self-declared profile claims from a signed session, checks the submitted workspace revision and stamps attribution using the roster at the time of the save. The panel never displays internal session identifiers. Shared leader access and player linking permit self-reported attribution. Strong individual accountability would require a separate decision on individual authentication. This preview requires no data migration, backfill, permission change or Supabase function deployment. TAL remains paused in production.

## Following approval gates

1. Review the existing history and previous-version controls. Agree on which actions should be retained, who should see them and how the interface should distinguish edits from restorations.
2. Review the existing revision checks with two organisers editing the same plan. Agree on conflict handling for overlapping edits, offline changes and restoration before expanding that behaviour.

The release checks cover historical attribution across roster changes, unknown creators, ignoring submitted attribution for display, new event occurrences and the existing stale-restoration test. Browser checks exercise the Foundry organiser panel with seeded shared data. Production deployment requires approval.

## Visual regression correction

The previous candidate `990a2e9427c5da30e1d074c65b908c7ac755d63a` always rendered nested attribution boxes and placed management below two browser-default disclosures. This correction replaces that presentation with a shared, collapsed-by-default panel. The expanded card uses a gold Manage action, an avatar-led primary organiser row, stored historical attribution in UTC and matching disclosure rows. Creation attribution lives within Activity history. The shared-leader explanation is available from a separate information row.

Foundry and Canyon show the panel for the selected alliance and legion directly below the planner view controls. That keeps attribution attached to the active plan and avoids a long stack of organiser panels. Plans for alliances absent from the current roster remain selectable. TAL uses the same shared component when its existing planner is available. TAL remains paused in production. Castle Battle did not have this attribution feature, so its existing screen and data remain in their previous scope.

### Browser evidence

The captures use synthetic records in Chromium at 320, 428, 820 and 1280 CSS px. The before capture comes from the previous candidate. The approved expanded reference was compared directly with the browser captures. Its single surface, text scale, identity order, gold action and subdued separators are visible in the corrected card. The keyboard focus ring marks a focused control. The header chevron accommodates the requested collapsed state.

- [Before](https://chatgpt.com/library?file_id=libfile_7aa8e8f829808191908236b372c1496f&account_id=personal) · [Approved expanded reference](https://chatgpt.com/library?file_id=libfile_4da47ea2bd888191baebe7615d57c55c&account_id=personal)
- [iPhone collapsed](https://chatgpt.com/library?file_id=libfile_dc8079ea3024819182cdd89911b4bd2a&account_id=personal) · [iPhone expanded](https://chatgpt.com/library?file_id=libfile_ef2d350475708191a2755f2058350a93&account_id=personal) · [iPhone management sheet](https://chatgpt.com/library?file_id=libfile_80c6864c84ec81918559b18609b49ac1&account_id=personal)
- [iPad expanded](https://chatgpt.com/library?file_id=libfile_51d7648318a88191a7334c0f7fcea0af&account_id=personal) · [iPad activity and version history](https://chatgpt.com/library?file_id=libfile_6aaeb1882e048191885a9973eb3eaed6&account_id=personal)
- [Desktop expanded](https://chatgpt.com/library?file_id=libfile_ab0ae054b0bc8191a46bf7f775f7ae5e&account_id=personal) · [Desktop planner context](https://chatgpt.com/library?file_id=libfile_eec56b5260bc81919e2bd5209ff3da9f&account_id=personal) · [Desktop pending changes](https://chatgpt.com/library?file_id=libfile_9aa7ee99fb5081919fb1f72281c6592f&account_id=personal)

### Functional verification

- Browser checks cover the collapsed and expanded states, an empty edit in Canyon, an unassigned primary organiser, a long assigned organiser name, two supporting organisers, a recorded editor without a linked identity, empty and populated activity and versions, UTC dates and historical identities distinct from the live roster.
- Browser checks review and cancel a restoration, assert pending and cached copy messaging during a synthetic storage failure, and verify that the previously confirmed organiser stays visible when a new local assignment is queued. The existing service suite covers stale revisions, protected writes, restore scope and historical attribution.
- Browser checks open organiser management from the identity row, dismiss from the search input with Escape and verify focus and scroll return, the selected Teams view and an unsaved team message. The Escape test caught the search input intercepting the key. The corrected dialog handles dismissal and returns focus without scrolling. Scoped axe WCAG A/AA checks pass for the card and management sheet.
- The full local automated suite passed 734 tests with zero skips. The root and roster-site production builds passed. Both builds still emit the existing large-chunk advisory. The release workflow runs the organiser accessibility checks alongside existing browser coverage.
- Backups, portable transfers, Sheets, profile linking, permissions, sync, audit snapshots and schema use their existing paths. Outage evidence uses controlled faults in the browser fixture. Production records were not written for verification.

### Internal visual assessment

Each perspective scores five criteria out of 20. These are internal assessments based on the browser captures and interaction results.

| Perspective | Score | Criteria and evidence |
| --- | ---: | --- |
| Apple-inspired | 97/100 | Restraint 20, hierarchy 20, interaction 19, accessibility 19, responsive behaviour 19. The panel stays collapsed until needed. The mobile sheet closes by Escape and returns focus. Axe and 320 px checks passed. Physical touch and VoiceOver remain unverified. |
| Canva-inspired | 96/100 | Alignment 19, spacing 19, colour 20, consistency 19, polish 19. Shared icons, blue-grey labels and the single gold action match the reference. At tablet and desktop widths the panel stays bounded. Long names wrap and the secondary metadata naturally adds height. |
| ChatGPT-inspired | 97/100 | Clarity 20, hierarchy 20, efficiency 19, system states 19, discoverability 19. The confirmed identity and UTC edit time are separate from the pending message. The gold action and assignment row both open management. Creation metadata takes one extra disclosure, as approved. |

Rollback for the preview is to select or redeploy the previous Iteration 6 commit `990a2e9427c5da30e1d074c65b908c7ac755d63a`. If a later promotion needs rollback, the verified Iteration 5 deployment `dpl_52jQpgsr3avyTQ6sL1FbPcTLNMq6` is the existing baseline. This correction has no migration to reverse. Shared access and self-reported identity continue to limit individual accountability.
