# State 3573 Caroline · Iteration 7 polish

Started from the live Iteration 6 commit `804046083890d4918d3ea1d5a15de129473235d0` and Vercel deployment `dpl_Cc2myrJgBr3v1qh9SsjmKF1ukH6C`. Iteration 7 follows the programme's accessibility, typography, density and keyboard scope. The approved screen compositions remain the visual references.

The phone navigation labels measured 10 CSS px. This pass uses the 12 px supplemental-text scale, with the existing 52 px tap height and navigation geometry. The iPad and desktop labels measure 14 px. The browser matrix checks target width and height, and that all four labels fit inside their buttons. The screenshots were compared at matching phone dimensions and reviewed in context at tablet and desktop widths.

Pressing Escape in the organiser profile search field left the dialog open in the production baseline Chromium fixture. The dialog now handles Escape when the user isn't composing text or saving, restores focus to its opener and preserves the scroll position. The regression test reproduces the failure on the old build and verifies the corrected behavior at six viewport sizes. A short-viewport search check also verifies that keyboard-selected player results remain visible below the header.

## Evidence

- Chromium used synthetic data at 375×812, 390×844, 430×932, 768×1024, 1024×768 and 1440×900 for navigation and profile settings. Search and player actions use five widths, including 320 px and a 240 px-high viewport to exercise confined search results.
- Chromium browser coverage includes profile linking and recovery, permission checks, Workspace, and transfers across two independent sessions during simulated database and spreadsheet outages. Scoped profile axe and keyboard assertions passed.
- The full automated suite passed 734 tests with zero skips, including isolated Redis. Both production builds passed. The main site bundle moved from 268.08 kB to 268.11 kB gzip. This is a bundle-size comparison, with no runtime speed change measured. The existing large-chunk advisory remains.
- The branch workflow runs Chromium and WebKit, the previous organiser and attendance checks, and the event-planner layout and paste gates. It also runs profile keyboard and accessibility checks and portable transfer acceptance. Browser fixtures do not use production records. Physical iPhone, iPad, VoiceOver and other assistive hardware were unavailable.

### Screenshots

- [iPhone before](https://chatgpt.com/library?file_id=libfile_5ab810587d088191bfc5235b86fbd54d&account_id=personal) · [iPhone after](https://chatgpt.com/library?file_id=libfile_7be586b90de08191aa864577546ca891&account_id=personal) · [Profile settings](https://chatgpt.com/library?file_id=libfile_31f468d723e08191889ee19c04b6d940&account_id=personal)
- [iPad portrait](https://chatgpt.com/library?file_id=libfile_5fbb80ea41dc819193da5c74dccf4b88&account_id=personal) · [iPad landscape](https://chatgpt.com/library?file_id=libfile_adbba32ed5608191a54313d62c847300&account_id=personal) · [Desktop](https://chatgpt.com/library?file_id=libfile_bb1c2aa7b8948191aafb3345d8901ddc&account_id=personal)

## Release and rollback

Verify the preview's SHA, signed-out session response and workspace permission gate before approval. This change has no database migration. If a future production release needs to be reverted, restore Iteration 6 deployment `dpl_Cc2myrJgBr3v1qh9SsjmKF1ukH6C`. Event rules, permissions and record persistence use the existing production paths.
