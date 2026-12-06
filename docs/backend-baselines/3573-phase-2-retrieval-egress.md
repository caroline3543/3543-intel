# State 3573 Caroline · Phase 2 retrieval and egress candidate

Production baseline: Iteration 8, Vercel deployment dpl_Fzv6L4926aQcRwZMSPcp3SFrGWmA at Git commit 239d352f6325c5d8c57add76fb448c8b37dcaf95. Phase 2 branches from the documented Phase 1 baseline. No production environment settings, providers, Edge Functions or database migrations were changed.

## Candidate

- Vercel can use the already budget-guarded direct Whiteout Stats transport for the lookup and priority roster endpoints. Preview and production require separate opt-ins. Existing signed leader sessions and same-origin checks apply before either provider call. A production opt-in is STATE_3573_DIRECT_LOOKUP_ENABLED=1. Preview-only opt-in remains INDEPENDENT_API_PREVIEW=1, with no shared writes from the direct preview.
- Direct mode chooses one transport before contacting a provider. Redis reservations and verified provider usage are still required. Missing protection fails closed. A priority fetch attempts each selected alliance once, keeps the verified fresh results when other alliances are stale, and uses existing local retention when shared storage is restricted. Provider credentials failing do not sign the leader out of Vercel. In production direct mode a healthy shared store can still use the established lease-and-commit route. The optional lease and read each have a two-second timeout, after which retrieval can proceed without them.
- After a verified unchanged response, periodic idle checks on a visible tab wait 30 seconds instead of five. Focus, reconnect, pending edits and manual sync retain their normal paths. The change applies only while the local and shared snapshots used for that check are still the same objects. An unchanged response with an unexpected revision is treated as unverified.

## Controlled evidence

The signed route fixture simulated Supabase HTTP 402, Redis allowance, and a mixed response from Whiteout Stats. It confirmed one call per unique alliance, one locally retained fresh result, exclusion of the stale result, and no fallback through Supabase. Fixtures also cover missing budgets, provider HTTP 429, timeout, unexpected revision, signed-out requests and cross-origin requests. No live provider credits were consumed.

In a one-minute idle fixture after startup, periodic checks went from a potential 12 to 2 after the unchanged check. This is a request-frequency result, not a measurement of billable production egress.

The existing workspace delta migration and its SQL contract passed in an isolated PostgreSQL 17 cluster seeded from the Phase 1 workspace schema. This was a synthetic fixture of 650 players and one changed note, gzip level 6, workspace bodies only.

| Fixture response | Raw bytes | Gzip bytes |
| --- | ---: | ---: |
| Full workspace at the new revision | 879,444 | 469,415 |
| One-field delta | 211 | 169 |
| Unchanged revision | 81 | 96 |

The unchanged body is already smaller without gzip. The measured delta saving is specific to this edit and fixture. The SQL path caps retained deltas and falls back to a full snapshot for missing ranges. The live database still lacks the delta and compact-ack functions, so the SQL measurements do not describe current production.

## Approval and rollback

- The live Supabase provider bridge and membership worker are both v13. Read-only source inspection found neither uses the shared Redis account reservation used by the direct Vercel route. Before enabling production direct mode, verify all live callers for the account coordinate under one shared credit guard. Capture versions, enable the existing guard compatibly on the relevant paths, then use an independently approved bounded pilot. No new service or spending is assumed.
- Before any live database/Edge change, close the Phase 1 production recovery approval for encrypted backup location, access and retention. Confirm the actual outgoing-byte budget for the pilot. Check stale, partial and quota behavior against the agreed freshness needs. The idle 30-second interval is a proposed operating tradeoff.
- Deploy the workspace delta migration separately under an approved schema and Edge compatibility check. Compare full, delta, unchanged and fallback response counts/bytes in a representative measured window. There is no demonstrated production cost saving yet.
- For direct retrieval rollback, return the production switch to its prior value in an approved release. For an application rollback, return to the recorded Iteration 8 Vercel deployment. No database rollback is needed for this candidate. Keep device drafts and portable transfers intact.
