# State 3573 organiser profile linking

The profile entry point sits in the existing header. Members shows one red attention card while the session is unlinked. A dedicated dialog contains selection and confirmation. Mobile displays the dialog as a bottom sheet. Leaders can continue using the roster with setup incomplete.

## Why the original screen behaved that way

The old profile component rendered its form in normal page flow and opened it automatically for unlinked sessions. It used the generic fallback section with mostly unstyled form controls and committed a link directly from each result row. Search read the browser's roster snapshot. The session endpoint checked a new association against the authorised workspace and could fail while that snapshot was available. The form surfaced this check as player availability and had no durable pending state.

## Identity and persistence

| Concept | Authoritative representation |
| --- | --- |
| Access | Existing signed leader session, validated on the server |
| Organiser principal | Existing server-derived actor scoped to the signed session |
| Display name | User-provided organiser name in the signed session |
| Linked player | Optional stable workspace player ID in the signed session |
| Current name and alliance | Current roster lookup by stable player ID |
| Pending selection | Browser-local draft keyed to the authenticated session scope |
| Confirmed display | Fresh session response confirms the saved association |

The server validates a newly selected player against the authorised workspace. Saving a name or removing a link needs no new player lookup. Linking an R5 or another alliance's player leaves the leader role, workspace and session actor unchanged. The client never uses a roster rank to authorise actions. The server validates the same-origin request and checks the expected profile before changing it. The browser uses an origin-scoped lock where supported and checks the resulting signed-cookie state. Shared credentials, cookie sessions and browser locks provide limited concurrency guarantees. They provide no cross-device account record. Signing in again establishes a new session principal.

If roster storage fails, cached players remain searchable. The pending indicator requires a verified local draft write, and a saved draft is retried on reload, reconnection or explicit request. A changed session profile requires review before the draft can be applied. Drafts from a prior sign-in are ineligible in the new session. Plan and roster synchronisation use their existing paths.

## Future attribution

The existing workspace writer already receives the authenticated actor and optional profile details from the server-side session. Its existing attribution helper snapshots display name, linked player ID, roster username and alliance at write time. Existing history remains intact. A future audit write should add server time, stable plan or occurrence ID and action type to the identity snapshot. Legacy records with no known author remain unattributed.

Reliable individual accountability requires individually authenticated accounts, durable organiser IDs across sessions and devices, explicit workspace membership and policies, and an append-only server-controlled audit trail written with the originating action. Profile linking is self-declared.

## Rollback

The preview requires no database migration or data backfill. If a future production promotion needs reversal, restore the previous Vercel production deployment and confirm its production alias. The previous app can still read existing signed organiser and player claims. Pending drafts use a separate browser key and can be resumed when the linking release returns under the same session.
