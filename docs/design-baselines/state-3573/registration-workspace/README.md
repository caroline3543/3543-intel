# State 3573 registration workspace

Foundry and Canyon Clash use the same full-screen, alliance- and legion-scoped editor. The header and footer remain visible while a single content area scrolls. The four steps are Combatants, Substitutes, Power and Review, with gold for the active step, green for completed steps and muted blue-grey for upcoming steps.

Selection uses grouped avatar rows, live limits, exact displayed usernames, event power, search, sorting, an explicit cross-alliance option and an All players/Selected filter. A move from another legion requires confirmation. Combatants cannot appear among substitute candidates. Existing participants are preselected.

Power edits are staged with registration. Per-player numeric inputs and bulk paste operate on selected participants and preserve exact integers. Blank readings are allowed and city power is never used as a fallback. Review starts with collapsed Combatants and Substitutes lists and shows counts, totals, missing readings and assignment warnings.

Drafts resume on the same browser and event occurrence. The editor warns before discarding changes. Saving sends one workspace change, verifies shared persistence, and guards against duplicate submissions. Started rosters and previous event attendance are protected. Import and independent power workflows stay on the main planner.

The main Players view keeps the three-column summary and schedule while using grouped navigation, compact launchers, and explicit registration progress fills. Capture every step and the empty and saved states at 320, 390, 430, 820, 1180 and 1280 CSS pixels.

## Captured browser references

- [Foundry four steps, 430 px](foundry-four-steps.jpg) and [Canyon Clash four steps, 430 px](canyon-four-steps.jpg). Each is ordered from Combatants through Review.
- [Responsive review](responsive-review.jpg). Foundry is the first row and Canyon Clash is the second. Columns are 320, 390, 430, 820, 1180 and 1280 CSS pixels.
- [Edge states](edge-states.jpg). The panels show reduced viewport height and a simulated 34 px bottom safe area, missing power, a long Unicode username with an image avatar, and the filled 30/30 and 10/10 progress bars.
- Full-size screenshots of each stage and planner state are retained in the `3573-planner-layout-captures` artifact from the [3573 implementation checks](https://github.com/caroline3543/3543-intel/actions/workflows/3573-implementation-checks.yml).
