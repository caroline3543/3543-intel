# State 3573 Caroline · Phase 1 baseline and recovery

**Recorded 7 December 2026, Pacific/Auckland.** Production still serves commit 239d352f6325c5d8c57add76fb448c8b37dcaf95, Vercel deployment dpl_Fzv6L4926aQcRwZMSPcp3SFrGWmA. The release root is roster-site. Phase 1 uses a separate work/3573-backend-phase-1 branch based on that exact commit.

## Baseline you can verify

- [Production manifest](3573-production-baseline.json) pins the app and rollback candidate, 20 active Edge bundles, file SHA-256 hashes, deployed versions, JWT flags, current capabilities and 31 migration ledger records. Each deployed bundle either has a complete byte match on a scanned Git tip or is in the restricted recovery archive.
- Fourteen complete bundles have matched Git provenance. Six differ or are absent from Git. Their 12 source files were captured through Supabase management, screened for credential literals and checksum-verified. The archive preserves bytes and paths for review. It is not an auto-deploy package or an export of environment settings. [Restricted source archive](https://chatgpt.com/library?file_id=libfile_27287f391b288191881be5a8d219ce41&account_id=personal)
- Nine SQL ledger entries match a file at a scanned tip, allowing outer whitespace or a terminal semicolon difference. The other 22 have live ledger provenance, not a verified portable replay script. A missing digest match can be caused by packaging or statement boundaries. Do not replay an unmatched entry or run reset against production. Review ordered schema dependencies and credentials registration before any data-bearing recovery.
- The live PostgreSQL commit RPC and both attendance RPC definitions match the definitions restored locally, by digest. Live workspace access denies anonymous and ordinary authenticated table reads. The service role can read. The live workspace timestamp remains 1 December 2026 at 11:16 NZDT, revision 8548. This rehearsal uses no live workspace data.
- The deployed workspace still lacks server-side organiser stamping/restoration and the delta and compact-ack functions remain absent from the live schema. Phase 1 captures those as explicit compatibility gaps. App sign-in, current routes, schema, permissions, provider transport, scheduler and deployment configuration were not changed.

## Rehearsal performed

Run scripts/3573-rehearse-workspace-recovery.sh with PostgreSQL 17 client and server binaries, OpenSSL and GNU coreutils. Set PG_BINDIR to the PostgreSQL binary directory if pg_config is unavailable or points elsewhere. The script accepts no remote connection settings. It starts its own password-protected server on 127.0.0.1, port 55437, with Unix sockets disabled. Use an idle port and run as a non-root user.

The script bootstraps synthetic roles, applies the repository's workspace and attendance definitions, writes a fake workspace through the service role, produces a custom-format logical backup, verifies its SHA-256 and restores into a second freshly initialized local cluster. It compares the current workspace and two historical revisions, checks restricted grants and RLS, rejects a stale write, and re-runs the attendance contract against the restored database. Both clusters and their files are removed after completion. It makes no provider requests.

| Measured item | Result |
| --- | --- |
| Engine | PostgreSQL 17.12 local, production 17.6. Same major version. |
| Three consecutive restore and verification runs | 755 ms, 638 ms, 589 ms. Includes target initialisation and synthetic assertions. No extrapolation to production recovery time. |
| Workspace data and history | Revision 2 and two history records matched the source digests. |
| Access | RLS and grants restored, service role could read, anonymous and authenticated had no direct workspace/history read or commit privileges. |
| Stale-write/attendance checks | Rejected stale workspace revision and stale attendance receipt, and confirmed that applying attendance preserves unrelated players, roster fields, plan and historical attendance. |
| Production RPC comparison | caroline_workspace_commit, caroline_3573_attendance_commit and caroline_3573_attendance_snapshot matched the read-only live definition digests exactly. |

PostgreSQL database archives require server-level roles to be available on the restore target. The test intentionally recreates scoped roles separately and restores permissions with the data. Supabase Storage objects, connector credentials, Edge env configuration and deployment settings are separate recovery items. [PostgreSQL restore reference](https://www.postgresql.org/docs/17/app-pgrestore.html) · [Supabase backups](https://supabase.com/docs/guides/platform/backups)

## Real backup authorization and recovery path

**Still open.** The owner needs to approve an encrypted destination outside the production project, authorized administrators, key custody and retention. No production payload, user list, secret, OAuth credential or Vault contents were extracted. No automatic backup or new service was configured. The synthetic rehearsal does not establish actual production recoverability.

Proposed for review, assuming daily copies are sufficient: up to **24 hours of data loss** and **four hours to restore service**. Both are unverified production targets. Use a shorter target if losing one day's event changes is unacceptable. Establish a measured backup and recovery window before reporting either target as met.

1. Before an approved run, record the exact production alias, Vercel and Edge bundle IDs, migration IDs, scheduler state, workspace revision and current restriction. Confirm the backup scope and read-only credentials from existing authorized infrastructure. Budget egress. Avoid a bulk dump during a quota restriction unless the owner explicitly directs it.
2. Use an authorized, consistent database export and a separate role/extension inventory. Include only approved schemas and data. Keep login identity, Storage objects, Vault and integration credentials under independent approved recovery procedures. Encrypt before transferring to the approved store, record a checksum and creation time, and restrict restore and decryption access separately.
3. Restore into an isolated target with networking and outbound jobs disabled. Provision needed roles and extensions under review, verify tables, RLS, checksums, revisions and read/write contracts with sample data. Re-enable any outbound integration only after endpoint scope and authority are verified. Inspect history and pending device drafts before any data reconciliation.
4. For a website regression, return the production alias to the previously verified Vercel release only after checking compatibility with the active Edge bundle. For an Edge regression, use the matching versioned source and configuration under a separate release approval. Prefer additive schema correction and revision-checked repair to a wholesale restore over a newer database. A Vercel rollback cannot roll back Supabase data or clear billing quotas.

### Separate credential and configuration recovery

| Dependency | Restore steps to approve and document | Evidence without secrets |
| --- | --- | --- |
| Vercel access and scope | Restore the server-side session signing and access hash via the authorized environment store. Deliberately evaluate session invalidation if rotation is needed. Keep preview pointed away from live write APIs. | Signed-out status, protected workspace gate and synthetic same-origin auth tests. |
| Supabase workspace and jobs | Restore scoped roles, extensions, RLS, Edge JWT settings and authorized environment references. Re-enable the membership schedule only after confirming the intended single active trigger and controlled worker access. | Manifest plus scoped grants, revision commit, lease and scheduler receipts. |
| Whiteout Stats/MightPulse/Redis | Reconnect validated server-side token and budget references from the approved secret store. Preserve independent local fallback and keep fixtures from spending provider allowance. | Auth/config paths and controlled outage and credit-guard tests. |
| Google Sheets and Apps Script | Inventory the authorized workbook, account mappings, script transport and allowed operation. Recover secret references through their existing admin workflow, never via Git. | Confirm read-only status first. Any sync or write test requires separate authorization and scope. |
| Auth/Storage and device caches | Scope legacy Auth and Storage separately. Device pending edits and portable exports are not part of the database dump. Collect them privately as directed before reconciling an incident. | Recovery inventory, permission checks and fixture merge/reload. |

Phase 1 leaves the production backup destination and recovery targets for the owner. Phase 2 transport and quota work has a separate approval gate. No Vercel preview or production deployment is required to run this recovery rehearsal.
