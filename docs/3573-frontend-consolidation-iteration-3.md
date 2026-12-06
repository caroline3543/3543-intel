# State 3573 frontend consolidation · Iteration 3

Starting production commit `5c8cd414ada290fb51d320f9d2db58ae07138e64` on Vercel deployment `dpl_DYrvsscyv57wdJFjekk1nbR9mWtc`. Development branch `work/3573-frontend-consolidation-3`.

## Responsive layout

- Below 768 CSS pixels, navigation stays at the bottom, Members stays in a single column and profiles open as sheets. At 768 CSS pixels or wider, the same navigation becomes a sidebar and Members cards use two columns. At 1024 CSS pixels or wider, an open player profile docks alongside a single-column roster.
- The docked profile and sheet use the same component instance. Resizing with an edit open retains the draft. Escape and Close return focus to the original control. A sheet contains keyboard focus and uses the visual viewport when a software keyboard reduces usable space. The desktop inspector allows browsing the roster while it is open.
- Grouped rosters retain their headings and membership. Existing refresh, browsing state, search, filters and planner controls use their existing data paths. This iteration introduces no migration, additional service configuration or new data writes.

## Approved references and visual review

| View | Approved reference | Browser capture |
| --- | --- | --- |
| iPhone | [IMG_0093](https://chatgpt.com/library?file_id=libfile_49992be5a6e48191acc9d1a8bcb4f283&account_id=personal) | [Members](https://chatgpt.com/library?file_id=libfile_4bf6189cea648191a94d479111a2d07f&account_id=personal), [profile sheet](https://chatgpt.com/library?file_id=libfile_691a6f526dc08191ab210eec4f72ea5c&account_id=personal) |
| iPad | [IMG_0092](https://chatgpt.com/library?file_id=libfile_3b90909da220819185564771daee938b&account_id=personal) | [Portrait](https://chatgpt.com/library?file_id=libfile_11658449a7b88191a921ba393a073849&account_id=personal), [landscape](https://chatgpt.com/library?file_id=libfile_d85be1a029088191bde4971ad29abe23&account_id=personal) |
| Desktop | [IMG_0092](https://chatgpt.com/library?file_id=libfile_3b90909da220819185564771daee938b&account_id=personal) | [Roster with open inspector](https://chatgpt.com/library?file_id=libfile_c2ba874559588191a6fe35e6e076ee10&account_id=personal) |

The browser captures were compared with the approved sketches for navigation placement, list columns and inspector placement. The sketches omit existing app controls. The captures retain the organiser profile card, refresh shortcut, search, filters and sort chips. They use synthetic data. The [Workspace reference](design-baselines/3573-workspace.md) remains in effect.

## Verification

- The adaptive Playwright suite checks 375, 390, 430, 768, 1024 and 1440 CSS pixels in Chromium and WebKit. It checks card and navigation geometry, horizontal fit, profile mode, keyboard focus, player switching, unsaved edits across resize, reduced viewport height, effective 200% zoom reflow and the absence of writes during navigation.
- The repository suite passed all 726 tests including its isolated Redis integration. The root and roster production builds and browser fixture build passed.
- Workspace, organiser linking, portable player transfers and Foundry/Canyon checks cover simulated outages, permission gates and recovery without changing live data. Screenshots use browser emulation. Physical iPad and software keyboard behaviour have not been tested.
- The GitHub implementation workflow installs Redis for the existing isolated integration test, runs both browser engines on this branch and publishes the visual captures. To repeat locally, run `node tests/3573-adaptive-layout-browser.mjs` and repeat with `--webkit`. Set `ADAPTIVE_CAPTURE_DIR` to collect screenshots.

Preview approval is separate from production. If a later rollout needs to be reversed, restore deployment `dpl_DYrvsscyv57wdJFjekk1nbR9mWtc`. No data restoration or migration rollback is needed for this frontend change.
