# Events design correction

The written acceptance specification defines the component hierarchy below. The original interactive preview screenshot is pending retrieval. The [production phone capture](previous-production.webp) shows the previous live Command Centre layout supplied by Caroline. It is the before-state for comparison.

- Existing app header and bottom navigation.
- Events title and alliance selector in the same row.
- Events / Calendar / Reliability segmented control.
- Events: Canyon Clash, Foundry, Castle Battle, Tundra Arms League. Legion summaries belong to their event card. Each type shows the most recent recorded report per alliance and legion, with one expanded row across the page. Compact contextual actions link to real outstanding tasks. Event headers open existing planners. Expanded attendance shows the eligible denominator, absent combatants, copy and secondary details.
- Calendar: upcoming stored events in time order, with date tiles and an empty state if there are none.
- Reliability: five priority alliance rates and repeat no-shows. Both respect the filter. Individual history and the complete archive, trends, troop power and team reports are available through secondary actions.

The palette follows the requested dark page, cards, controls, muted text, green attendance and red no-show colours. Compact grouped rows have subdued separators. The attendance service and workspace API remain the source of existing eligibility, history and access rules.

## Review captures

- [Previous production and corrected Events](production-and-corrected.webp). The left image is the supplied production screenshot. The right is a 428px browser capture with synthetic attendance records.
- [Expanded legion, calendar and reliability on iPhone](iphone-states.webp)
- [iPhone, iPad and desktop examples](responsive-states.webp)

Browser review used 320, 428, 820 and 1280 CSS pixels. The corrected header has a single row and an intrinsic-width selector. Event order is fixed, and attendance, dates and secondary actions appear only at their designated levels. No width overflow was observed. The full screenshot matrix is captured by the Command Centre browser workflow.

The original interactive preview was unavailable at the time of this comparison. Exact visual matching against that artifact remains an approval gate.
