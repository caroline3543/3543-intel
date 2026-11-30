# Events design correction

Caroline's approved mobile captures are the visual reference for [Events](approved-events.webp), [Calendar](approved-calendar.webp) and [Reliability](approved-reliability.webp). The [production phone capture](previous-production.webp) records the previous live layout.

- The existing app header and bottom navigation frame the full-width outlined selector. The original page title is available to assistive technology. The app subtitle identifies Events visually.
- The Events, Calendar and Reliability tabs use an individually selected pill. Canyon Clash and Foundry use icon tiles, inset separators and grouped legion rows with large attendance rates. Castle Battle and Tundra Arms League use single rows. Tundra retains its existing entry to the under-development screen.
- A main card chevron collapses the legion group. A legion row expands its own detail and closes any other open legion. Event names open planners. A genuine outstanding task is shown in the relevant card.
- Calendar uses separate date-tile cards with real upcoming schedules. Reliability uses one alliance attendance card and separate repeat no-show rows. The small action next to Alliance attendance opens the complete archive and trends. A legion's secondary event details show outcomes, troop-power impact and team attendance.
- Shared attendance, history, eligibility and workspace APIs continue to provide the data.

## Three-way comparisons

| View | Approved preview, previous production design and corrected browser |
| --- | --- |
| Events | [Events comparison](production-and-corrected.webp) |
| Calendar | [Calendar comparison](calendar-comparison.webp) |
| Reliability | [Reliability comparison](reliability-comparison.webp) |

The Events baseline is Caroline's live screenshot. The Calendar and Reliability baselines were captured with fixture data from the production implementation. Corrected captures use test records, so rates, counts, names, dates and available schedules differ from the references. The crop of the approved design excludes the existing app header. The corrected app retains it and the existing fixed navigation. Usernames and schedule metadata wrap when required for readability. The reference's placeholder data is replaced by actual workspace records in the preview and live app.

[Inline and expanded phone states](iphone-states.webp) and [representative screen widths](responsive-states.webp) supplement the comparisons. Browser checks cover all three tabs and expansion at 320, 428, 820 and 1280 CSS pixels. The preceding screenshot comparison caught a tab animation mid-transition, so the final captures use reduced motion and assert the selected tab before capture.
