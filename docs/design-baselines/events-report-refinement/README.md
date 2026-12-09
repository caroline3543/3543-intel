# Events and attendance reports visual contract

The supplied references define [event identity, attendance and absences](approved-attendance.webp) and [power, secondary records and actions](approved-power.webp). The captures omit surrounding chat controls where the crop permits. The compact Events heading, adjacent alliance selector and three-segment control follow the written specification. The attached images show the report screen.

The previous live revision is 309b12c. It uses a full-width selector, individual navigation pills, a grid of attendance tiles, and a second grid of power tiles. The approved report uses event identity, one attendance card with a ring and three counts, an integrated absence list, one power card, a secondary record group and contextual actions.

The shared site header and fixed bottom navigation remain. Report percentages, completion, historical reliability and historical power use the existing workspace calculations. Pending and excused records and explicit substitute participation retain their existing meanings. Reports never estimate missing historical power from current city power. Snapshot coverage and the underlying records are available by disclosure.

## Browser evidence

- [Attendance reference, previous design and refinement](attendance-comparison.webp)
- [Power reference, previous design and refinement](power-comparison.webp)
- [Previous Events, refined Events, inline expansion, Calendar and Reliability](events-and-tabs.webp)
- [Loading, empty Calendar, collapsed absences and expanded breakdown across devices](responsive-states.webp)

Previous captures use an isolated local build with the same source tree as the live 309b12c revision. Before and after use synthetic attendance snapshots. Figures, names and dates in the approved reference are reference examples. The app uses the existing workspace results.

The corrected report retains the site header and fixed navigation, includes a contextual Open attendance action for current events, and shows a chevron on the open absence list. Partial power totals are labelled; unavailable net and retained figures are displayed as dashes to avoid presenting a result without sufficient historical readings. The full-page browser captures may show the fixed navigation at the viewport boundary partway down a long report.

Browser checks captured 320, 428, 820 and 1280 CSS pixels. They include inline expansion, profile navigation, exact snapshot coverage, attendance and completion labels, both copy actions, negative power and retention, breakdown and team rows, empty calendar and deferred report loading.
