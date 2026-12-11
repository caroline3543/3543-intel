# Player Importer V3.4 — visual contract
Open reference.html in a browser. It is a standalone interactive design reference, not production code. Sample data and save states are illustrative. No backend is connected. Preserve the previously approved implementation and persistence repair.

## Layout contract
Mobile: 16px gutters, 48–52px player rows, 44px minimum interactive targets, 12–16px surface padding, 20–24px section gaps, 4–8px related spacing, 10–12px radii. Desktop: centered 760px maximum workflow width, no stretched rows. Sticky footer must respect safe areas and never obscure the last row. Use flat lists and tabular numbers. No individual full-size player cards.

## Behaviour
Import: validate pasted TSV automatically; retain raw input and drafts. Preserve missing fields and Unicode. Resolve incomplete duplicates only with explicit approval; never merge conflicts silently. Match: default to exceptions; show imported and suggested identities, avatar if available, alliance, manual search and set-aside action. Review: prioritize team-impact changes, then registrations, then routine power updates, then unresolved entries. Expand details on demand. Preserve allocations and missing fields. Distinguish source, matched and projected saved totals. Other legion does not authorize changes to that legion. New events start with blank troop power. Partial imports preserve unresolved entries. Save must be verified; local and shared outcomes are independent. No indefinite Check save state. Next action is Prepare teams or Review teams.

## Verification checklist
- Compare reference and implementation at 390, 430, 768 and 1280 CSS pixels; capture each stage and expanded exception state.
- Check actual computed font sizes, weights, row heights, padding, colors and sticky footer clearance. Aim for ±2px on specified geometry at default zoom.
- Test Safari text autosizing, 200% zoom, keyboard navigation, long Unicode names and 100-player lists. Never disable accessibility scaling.
- Test four simulated leaders: first import, time pressure, multilingual matching, interrupted concurrent editing.
- Test partial save, local failure, sync pending, verified shared success and retry without duplicate writes.
- Keep production unchanged until authorized. Do not claim visual parity until rendered comparison is complete.

## Limitations
Reference uses sample data, not live roster or verified source CSS. Desktop width and detailed state arrangements are proposed implementation defaults. This is a specification-backed reconstruction of the approved inline prototype, not a pixel export of that prototype. No production screenshots or browser comparison have been verified.
