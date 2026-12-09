# State 3573 frontend consolidation · Iteration 4

Production starting commit `40224d7a40b673c9ccc13cf2f4f928696f8cc274`. Production rollback deployment `dpl_8uaov4NCyBD2ZryAMC3R7XdfjRFt`. Candidate branch `work/3573-frontend-consolidation-4`.

## Player management

- The header search opens over the current screen. It searches the roster available to the signed-in leader and matches current names, nicknames, previous names and exact game IDs. Keyboard navigation and the player’s alliance and ID help distinguish similar names. Search uses loaded records, including available device copies during an outage.
- Quick actions open the profile or player’s change history without leaving the current tab. Copy confirmation follows clipboard success. Registration requires a specific upcoming Foundry or Canyon legion and role. It reuses the existing registration rules and shared-save confirmation. Already assigned players must be moved using the planner. Registration leaves team placement to the planner.
- Members has compact presets and named saved views. Views store filter definitions and sorting on this device. Castle availability uses the current battle and keeps Unknown separate from Unavailable. Criteria for multiple troop types apply together. The saved list is scoped to the workspace organiser session identity.
- Search and Members, Castle and registration rows share player identity rendering while retaining their contextual controls and statistics. No data migration is required.

## Visual and release verification

The browser captures use synthetic data. I compared the search sheet and rows with approved reference IMG_0091, saved views with IMG_0088 and player identity variants with IMG_0090. The search rows show full IDs for disambiguation. The preset row scrolls on narrow screens, and view management opens separately. Browser device emulation covers iPhone and iPad sizes.

- [3573-iteration4-desktop-actions.png](https://chatgpt.com/library?file_id=libfile_20140a64c4ec81919b8d98e3377b789d&account_id=personal)
- [3573-iteration4-ipad-search.png](https://chatgpt.com/library?file_id=libfile_499bbb30fa80819187562b51369da52b&account_id=personal)
- [3573-iteration4-iphone-search.png](https://chatgpt.com/library?file_id=libfile_6a5eee239e388191bf2b0d8b5bec92af&account_id=personal)
- [3573-iteration4-iphone-views.png](https://chatgpt.com/library?file_id=libfile_defb04c50b0c8191a87dfab55d218d70&account_id=personal)

Run `node tests/3573-player-management-browser.mjs` and repeat with `--webkit`. The implementation workflow runs both and publishes browser captures. It measures that streamed refresh progress does not re-sort the roster while Castle Battle availability is empty. It also runs the repository suite, both production builds and the existing 3573 browser checks. Production promotion requires owner approval.
