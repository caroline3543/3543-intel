# State 3573 Event Command Centre

The Events tab opens on Overview. Calendar uses saved UTC schedules and displays local time. Reports contain the archive, reliability watchlist and comparisons. The alliance selection persists on the device. ARC, HOT, RKG, WAR and LUN appear first. Dashboard actions open the existing planner at the selected alliance and legion.

## Design and permissions

Use the soft dark theme, segmented navigation, compact grouped rows, existing avatars, 44 CSS pixel controls and responsive grids. Expand event summaries and report groups on demand. Open absent combatants first. Keep leadership reports inside the signed leader workspace and use its existing access and correction rules. Analytics use the synchronised workspace snapshot and require no per-player requests.

## Metric contract

- Combatant attendance = attended / (attended + no-show). Completion = (attended + no-show + excused) / registered combatants. Show no rate when no resolved eligible obligations exist. Substitutes have separate participation counts. Legacy pending call-ups contribute no participation or completion obligation.
- Group rates use summed numerators and denominators. Historical alliance comes from the event. Current alliance can be shown as player context.
- Historical power requires a matching occurrence and event type with a saved reading dated by event start. Current city or event power does not backfill missing history. Coverage accompanies power totals. Net and retention require complete relevant snapshots and resolved combatant attendance.
- Team history uses saved archive assignments. Name and avatar use the current profile when available. History-only events without a saved roster cannot establish the complete registration denominator. Preserve and surface existing attendance rows.
- Readiness uses actual registrations, saved schedules and planner assignments. Team and building preparation are advisory. No minimum is inferred from capacity.

## Production data audit before implementation

At workspace revision 8094, six active plans had schedules, recorded plan power and teams. Four archive objects existed, one with a schedule, and none contained plan power or teams. The player history contained 204 attendance records across six occurrence IDs, including five unresolved legacy call-ups. These observations describe stored field coverage, and plan power alone does not establish historical per-occurrence coverage.

## Browser capture references

The Chromium acceptance test uses synthetic players and runs at 320, 428, 820 and 1280 CSS pixels. It checks the schedule and local time, report and comparison navigation, filters, long names, avatar rendering, copying, and return from a player profile. The CI workflow retains the full captures, including the watchlist. These repository copies are resized or cropped for review.

- [iPhone overview](event-command-centre/iphone-overview.webp)
- [iPhone attendance report](event-command-centre/iphone-report.webp)
- [iPad calendar](event-command-centre/ipad-calendar.webp)
- [Desktop comparisons](event-command-centre/desktop-comparisons.webp)

Hosted persistence is verified separately using the existing isolated attendance QA workspace. The test changes and restores one synthetic result per event type, requires a second authenticated browser context to update its open report, and checks that event archives remain intact.
