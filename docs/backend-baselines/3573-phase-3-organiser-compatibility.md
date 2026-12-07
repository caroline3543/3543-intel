# State 3573 Caroline · Organiser compatibility candidate

This branch advances the approved rollout checks from the Phase 2 candidate, 7c24e0bb8b1d45d840cbf825e89dd5c35b45d63c. Production remains on Iteration 8, 239d352f6325c5d8c57add76fb448c8b37dcaf95. Production workspace Edge v20 is the older implementation captured in the Phase 1 manifest. No production migration, deployment, configuration change or encrypted data export was made.

## What the candidate changes

Old workspace Edge code accepts a general commit and stores the submitted plan, but does not consume organiser assignment or version-restoration commands. That can record a command as if it were a plan field. A local failure to verify the resulting save does not undo a write already accepted by the old backend.

The Vercel workspace route now sends those commands as commit-organiser. The known old Edge implementation rejects that action before running a write. The candidate Edge accepts both commit and commit-organiser and uses the same signed leader identity, server-owned stamping and revision checks for both. Existing clients and ordinary saves retain the general commit path. No read, role, identity or permission policy changes. This command includes both Foundry/Canyon and TAL plan formats already handled by the existing server functions.

## Evidence and limits

- The Vercel route test exercises the observed old action contract, then a synthetic new bridge using the actual attribution and restore logic. It covers rejection without writing, continued ordinary commits, two separate signed sessions, assignment, stale restore rejection and verified restoration.
- The Deno runtime test invokes the actual Edge HTTP handler with a substituted in-memory PostgREST adapter and a synthetic site token. It checks authorization, consumed organiser commands, compatibility with ordinary writes and stale revision protection.
- Existing restoration and attendance tests continue to verify scope and preserve history. Phase 1 established live workspace/attendance definition parity with the synthetic PostgreSQL restore. Phase 2 verified bounded delta compatibility in isolated PostgreSQL. These are separate proofs. They do not exercise a live shared workspace or a real Edge-to-production-PostgREST round trip.
- The verified Vercel preview serves the candidate app and does not validate a deployed candidate Supabase function. Direct provider retrieval is still opt-in and its production shared-budget prerequisite remains open.

## Before rollout

1. Obtain the approved encrypted backup destination, access and retention. Confirm current production alias, Edge digest, migration ledger, backup integrity and rollback responsibilities.
2. Stage the compatible Edge bundle and database capabilities using isolated data. Verify identical signed contracts and authorised role boundaries. Exercise old/new app and Edge combinations before any change to the live workspace. Keep ordinary commits compatible throughout deployment.
3. Approve and perform bounded production verification independently. Confirm organiser assignment and reviewed restoration consume their commands and preserve newer revisions and attendance. Keep the direct provider switch off until the live bridge and worker share the same credit guard.
4. If the workspace candidate regresses, prefer reverting the application while keeping the compatible Edge implementation. Returning to Edge v20 makes the new app's organiser commands fail safely and still permits ordinary saves. Preserve queued edits and review before retrying. The infrastructure rollback and production-data recovery are separate operations.

## Post-release recovery integration check

Vercel production was promoted to `ebe7a412ae9d3308e32e5c4a4668643418f98550`
(`dpl_9vyhRpWVuP61ejyqrruMdR6Cq8Bp`). The production Supabase workspace
function remained on v20. The app blocks unsupported organiser operations
from being written to the old backend. Shared organiser saves and previous
version restores still need the compatible Edge function to be rolled out.

Run `scripts/3573-rehearse-workspace-recovery.sh --edge` as a non-root
user with PostgreSQL 17 and Deno 2. The rehearsal starts two isolated
loopback clusters in sequence, restores a synthetic archive into the second,
checks permissions and attendance, and then runs the candidate Edge
handler against that restored database. Only the Supabase client transport
is substituted. The fixture connects using the temporary password created
by the rehearsal and executes real workspace reads and the
`caroline_workspace_commit` RPC as the service role.

The test covers denied unauthenticated writes, organiser assignment,
continued ordinary edits by another fixture organiser, rejection of an
outdated restore, and a successful restore after review. The live fixture
row ends at revision 13, with the three pre-write snapshots at revisions
10 through 12. Neither organiser command persists as a plan field.
The recovery script also checks that the archive restores the workspace
and historical revisions, preserves grants and RLS, and passes the existing
attendance contract. Test data and clusters are removed on exit.

This check used synthetic data and exercised the real Deno handler and
PostgreSQL together. It did not exercise managed PostgREST, change the live
Supabase function, export production data, or alter production service
settings. The hosted contract check and approval of the encrypted production
backup destination, access, key custody and retention remain rollout gates.
This test-only change requires no production rollback.
