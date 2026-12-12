# Foundry programme — requirement ledger

Branch `foundry/programme`, based on the **deployed production commit `d8c6543`** (`work/foundry-integrated-1212`, live on `3573-caroline`), not on `main` (`878d967`, three commits behind production).
Status key: **implemented** (code + automated evidence) · **baseline** (already in the deployed commit, preserved, not re-verified clause by clause) · **partial** · **missing** · **conflicting** · **unverified** (cannot be verified here).
Evidence: `T:` test file · `B:` browser check (`browser-checks.json`, `simulated-journeys.json`, screenshots) · `BM:` benchmark.

## R01 Registration and event entry
| Clause | Status | Evidence / note |
|---|---|---|
| Plan battle opens Players registration directly, idempotent draft, alliance-only question | baseline | d8c6543 "direct registration"; not re-tested |
| Both legions; fresh by default; date/time unset unless known; history selector; reuse previous plan as secondary action | baseline | "Reuse a previous battle plan" link + menu |
| Date/time editable from registration summary | baseline | B: players-*.jpg ("Battle time · Set time") |
| Add players + Import players visible; Update troop power hidden until players exist; empty-state copy | baseline | d8c6543 |
| Unknown power em dash; confirmed zero distinct | baseline | `—` in rows and balance; T: existing troopPower tests |
| Consolidated sync statuses (local, shared, failure, retry) | baseline / unverified | existing `saveStatus`; not exercised against a live server |
| Investigate observed sync failure separately | **missing** | needs production logs and organiser report; not claimed fixed |
| Modal overlap, nav layering, safe areas, full dates | partial | new views use safe-area insets; legacy sheets not re-audited |
| Preserve attendance, strategy, handovers, draft recovery, change review, organiser controls, sharing | implemented | Attendance moved to planner menu (five workspaces); earlier share messages reachable from Plan/Review |

## R02 Player profiles and relationships
| Clause | Status | Evidence / note |
|---|---|---|
| One shared reciprocal relationship per pair (preferred / together / apart) | baseline + adapter | Single store = deployed `rules` + `pairs`. `src/services/foundry/relationships.js` is a read/write adapter only (no second store). T: foundry-constraints |
| Contradictions refused at entry | baseline | deployed `change()` returns null; T: "store refuses a contradiction" |
| Migrate existing preferred without loss; legacy groups | implemented (read) | legacy `groups` read as preferred by the adapter; no destructive migration run |
| State-wide search by name/ID; retained across renames | baseline | deployed `Relationships.jsx` searches all players by stable id |
| Organiser-only; never exported | implemented | instructions take no relationship input; T: "private relationships never exported" |
| Same editor in profile, Players and Teams; chips with icon and muted colour | baseline | deployed `Relationships.jsx` used in all three |
| Bulk group creation, multiple separation targets, filters, Undo | baseline / partial | multi-select + filter + Undo exist; filters are a select, not segmented |
| Switches off = unknown; legacy explicit negatives kept separately | partial | normaliser keeps only booleans that exist; legacy `false` still not separated from unknown |
| OCR spellings under Data details | baseline / unverified | not inspected |
| Changes flag affected allocations; never silently regenerate | implemented | readiness item `hard`; Teams alert "Review relationships · …"; B: conflict-teams-*.jpg |

## R03 Mandatory allocation constraints
| Clause | Status | Evidence / note |
|---|---|---|
| Hard: together (transitive), apart, locks, capacity, explicit sizes | implemented | T: foundry-constraints (11 tests) |
| Applied to generation, rebalancing, manual move, swap, bulk, drag, final review | implemented | deployed `applyTeamOp` wrapper checks every allocation op; generation uses the new allocator in both paths (`balanceEventSquads`, `balancePreview`); T: "deployed team ops enforce hard rules" |
| Disable invalid destinations with reason; preview all members moving; atomic Undo | baseline | deployed destination pills disabled with reason, "Move A, B, C to"; team-history Undo |
| Preserve allocations on failure; timeout ≠ infeasible | implemented | allocator returns `infeasible` (proven, exhaustive) vs `timeout`; T: "proven infeasible vs timeout" |
| Absent / other-legion players never block | implemented | T: "absent or other-legion players never block" |
| Mandatory rules outrank power; deviations explained | implemented | `explanation` lines shown in Teams preview |
| Soft objectives: power target, languages, preferred pairs | implemented | BM: see benchmark section |
| Optional gathering/looting opt-in; names never decide roles | implemented | roles stored once in `teamMeta.role` (deployed); Strategy sets them via the deployed `setup` op |
| Exact count for selected teams, others auto-filled | baseline | Teams › Balance settings › Set team sizes (blank = automatic), stored as `teamCaps`; allocator treats caps as exact |
| Foundry integer power (13467 → 13,467); new event blank; shared by both legions; Canyon separate; 30 + 10 | baseline | existing tests; preview fixture includes 13,467 |

## R04 Team balance and appearance
| Clause | Status | Evidence / note |
|---|---|---|
| Sticky balance panel on the left ≥768px; normal scrolling on phones | implemented | supersedes deployed "balance above team list"; B: teams-768/1024/1280/1440 |
| Proportional bars, zero baseline, common scale; max–min and % of strongest; unknown explicit | baseline | |
| Consistent team colour in headers, pills, map, timeline | implemented | all views use `teamDefs` |
| 24 colours, Soft/Vibrant; soft default; per-team; contrast verified | baseline + implemented | palette from deployed commit; `auditPalette` T: min contrast ≥ 3 on canvas |
| Warn on identical/similar colours; names as cue | baseline / partial | dialog warns on similar colours; `appearanceWarnings` helper not yet surfaced in a team-wide view |
| Reset names and colours with Undo; never moves players | baseline | deployed Library "Reset names and colours" |
| Preserve appearance through regeneration | baseline | `apply-balance` never touches `teamMeta` once teams exist |

## R05 Reusable identities and setups
| Clause | Status | Evidence / note |
|---|---|---|
| Alliance-specific shared libraries, separate Foundry/Canyon | baseline | `talTeamPreferences.libraries['foundry:ARC']` |
| Setups: use, save, manage, default, rename/duplicate/delete; never overwrite silently; mismatch review; never move players | baseline | deployed `TeamLibrary.jsx` |
| Saved strategies in the same library | implemented | `libraries[scope].strategies`, revision-guarded; T: library tests |
| Historical events snapshot configuration | implemented | archives are never rewritten |
| Default setup applied when teams are created | baseline | deployed: default setup preselected before first generation |

## R06 Workspace and beginner workflow
| Clause | Status | Evidence / note |
|---|---|---|
| Five non-linear workspaces Players / Strategy / Teams / Plan / Review | implemented | B: all 30 workspace screenshots |
| Simple/Advanced only in Strategy, Simple recommended, non-destructive | implemented | `battle.mode` only toggles disclosure |
| Guided/Compact independent | partial | Compact hides the next-action bar; no other density changes yet |
| Editable starting points (Balanced control, High-value, Gathering support, Custom), none mandatory | implemented | T: strategy tests |
| One adaptive next action from actual decisions; optional checklist | implemented | `readiness()`; Review checklist; T: "23 combatants… next action" |
| Review only affected decisions after changes | partial | warnings re-open on fingerprint change; outdated instructions + change-only output; no per-decision diff view |
| Sticky reference panel per workspace | partial | Strategy map, Teams balance, Plan phase map, Review readiness; Players keeps its existing summary (not sticky) |

## R07 Strategic planning and phases
| Clause | Status | Evidence / note |
|---|---|---|
| Ordered priority groups, equal priority within group | implemented | T; instructions print "(equal priority)" |
| Fixed map positions, phases 0–15 / 15–30 / 30–60, unlocks, points | implemented | T: totals 5280 / 7560 / 840 |
| Verified benefits shown separately | **missing** | building benefits are not in the supplied data; not invented |
| Weapon Workshop locations/scoring | not invented | labelled unverified everywhere |
| Proximity advisory and workload warnings; no travel times | implemented | `strategyWarnings` |
| By building / by team same data; changes first, unchanged collapsible; inheritance | implemented | Plan view |
| Boiler (gathering) team at 30, whole team or selected players, explicit handover / undefended / decide | implemented / partial | whole-team flow complete; "selected players" scope stored, but no player picker yet |
| States assigned / needs review / undefended / decide / not yet open; omissions preserved by generation and reuse | implemented | T: "intentional omissions survive" |
| Consolidated acknowledgement, re-review only affected | partial | per-warning acknowledgement with fingerprint |
| Relative strength normalisation; provisional when unknown | implemented | T: `powerTargets` |
| Theoretical points calculator (clamped, explicit first capture) | implemented | Advanced; T |
| Save strategy, preview compatibility, apply as draft, Undo, preserve registrations/power/locks | implemented | B: strategy-check |
| Reuse sheet: library + previous battles | implemented | archived plans with a battle record are listed |

## R08 Leadership workflows
| Clause | Status | Evidence / note |
|---|---|---|
| Same planner for first-time, returning, mobile, replacement organiser, last-minute | implemented | readiness-driven next action |
| Handover notes; shared activity with actual editor/time | partial | notes with time; editor name not yet passed (organiser identity not wired into battle ops) |
| Selective reuse, never copy registrations/power | implemented | |
| Targeted replacement + affected leader review; unaffected teams unchanged | implemented | Review › Last-minute change; T: replacement test |
| Current draft vs last recorded shared plan | implemented | "Mark as shared" snapshot + outdated badge |
| Full and change-only instructions; copy ≠ delivery | implemented | T |
| Incomplete roster can plan, never falsely ready | implemented | T; B: incomplete-review-1280 |

## R09 Recovery and collaboration
| Clause | Status | Evidence / note |
|---|---|---|
| Field-level merge; same-field conflict; stale device cannot overwrite; Undo cannot undo another organiser | implemented (battle plan) | `battleOps.js` guarded patches; T: battle ops test |
| Conflict review UI for incompatible battle edits | partial | conflicts are refused with a message; no side-by-side review sheet |
| Local / shared / offline / pending / failure / conflict states | baseline / unverified | existing sync layer |
| Import recovery, draft recovery, restore points | baseline / unverified | |
| Unknown vs zero, provisional balance, indirect contradictions, preserve allocation on failure | implemented | |
| Instructions marked outdated | implemented | fingerprint |

## R10 / R11 Visual system and responsive workspace
| Clause | Status | Evidence / note |
|---|---|---|
| Tokens, type scale, tabular numerals, dark only, British/NZ English | implemented (new views) | `battle.css` |
| 44px targets | implemented (new views) | browser check: 0 controls under 36px in Strategy/Teams/Plan/Review |
| Compact 48px rows, no stacked cards | partial | Players list keeps the deployed card rows (87 small controls flagged by the check) |
| Phone: collapsible reference, bottom next action above safe area | implemented | B: *-390/430 |
| Reduced motion, focus, keyboard | implemented (new views) | no drag-only actions (timeline editor alternative) |

## R12 Battlefield visualisation
| Clause | Status | Evidence / note |
|---|---|---|
| Points mode (area ∝ points/min), Combined mode | implemented | Strategy uses Points, Plan/Review Combined |
| Coverage-only mode toggle | partial | supported by `BattleMap mode="coverage"`; no toggle exposed |
| Neutral before assignment; suggested vs applied | partial | neutral yes; suggestions apply directly as an undoable draft rather than a dashed preview |
| Theoretical coverage only, no predictions | implemented | |

## R13 Timeline A2
| Clause | Status | Evidence / note |
|---|---|---|
| Horizontal 0–60 axis, parallel blocks, continuous duties, translucent fill + solid leading edge, sticky axis and labels | implemented | B: plan/review screenshots |
| By team / building / phase; tap to edit; optional drag with accessible alternative | implemented | |
| Visual handover links | partial | listed under the timeline ("↳ Boiler at 30 min: decide in battle"); not drawn as connectors |
| Explicit deferred / intentional / unassigned states; no overlap | implemented | lane packing |
| Linked map selection; read-only in Review; auto-populated; Undo + conflict protection; no regeneration on replacement | implemented | |

## R14 Leadership and allocation intelligence
| Clause | Status | Evidence / note |
|---|---|---|
| Command overview, dependency, backups, leader language direct/bridge/gap/unknown | implemented | Review › Command overview |
| Leader suggestions not simply strongest | implemented | T: suggestLeaders |
| Dated historical evidence; reinforcement trade-offs; Advanced contingencies | **missing** | |
| Non-destructive what-if / up to three alternatives | partial | `alternatives()` and `compareAllocations()` exist and are tested; no UI |
| Targeted replacement with power delta, language, constraints, disruption | implemented | |
| Benchmark existing vs proposed on identical fixtures | implemented | BM below |

## R15 Battle instructions
| Clause | Status | Evidence / note |
|---|---|---|
| Generated from the plan; Discord/plain; copy team / entire plan | implemented | |
| Action-first, combined phases, exact names, deferred wording without invented confirmation | implemented | T: example text |
| Change-only; outdated; contradictions (structured + suspected free text) | implemented | |
| Reusable custom role templates | partial | defaults + storage (`battle.templates`); no editor UI yet |
| Phase map exports with legend and handover notes | **missing** | not found in baseline; not added |
| Earlier change-only/share messages preserved | implemented | reachable from Plan/Review |

## R16 Measured learnability and performance
| Clause | Status | Evidence / note |
|---|---|---|
| Human usability (4 organisers, 12 readers) | **unverified** | not possible here; protocol in package |
| Simulated first-time journey (automation) | implemented | 1.7–1.8 s scripted at six widths — a script, not a human |
| Generation ≤ 2 s | implemented (desktop CPU) | BM median 11–129 ms, max 246 ms; mobile unmeasured |

## R17 Engineering and verification
| Clause | Status | Evidence / note |
|---|---|---|
| Built on actual deployed commit | implemented | rebased onto `d8c6543` after discovering `main` ≠ production |
| Single plan model | implemented | `slot.battle` + existing team fields; roles/caps/libraries/relationships single-sourced |
| Additive migrations; historical unchanged | implemented | JSON-only, additive `battle` field; no SQL migration |
| Six widths, keyboard, contrast, reduced motion | implemented (automated) | 38 screenshots, 0 overflow, 0 JS errors |
| Isolated password-free preview, no secrets, no production writes | implemented | separate Vercel project, fixture data, no API calls |
| Production deployment | **not done** (by instruction) | |
