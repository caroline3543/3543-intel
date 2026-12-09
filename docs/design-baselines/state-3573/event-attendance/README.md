# State 3573 event attendance

Foundry and Canyon Clash have the same attendance workflow. Open Attendance from the planner or a scheduled legion on Events. Record no-shows and excused absences first. Use Participated on substitutes who took part, then confirm pending combatants. Search and filters only affect the rows on screen. The confirmation applies to pending combatants across the selected occurrence, including hidden rows. Completion depends on combatants. A legacy call-up without a result appears as Not called up. The organiser can tap Participated or confirm Not called up through the row menu.

The planner keeps scheduling under Players and makes attendance available one hour after the UTC start. The locked state shows the opening in local time and UTC. Historical occurrences keep the original alliance, legion and registration roles. Reliability uses attended and no-show outcomes, with separate Foundry and Canyon Clash sample sizes.

## Visual contract

- Compact rows with 40 px profile avatars and touch targets of at least 44 px.
- Main #0c1625, cards #142335, controls #203448 and selected tabs #30465c.
- Gold #f5ad36 for confirmation. Attended #9ce0c3, no show #f29a9a with row background #38242e, excused #b4d8f7 and secondary text #adc2d6.
- Separate combatants and substitutes. On wider screens the rosters can sit side by side.
- Place confirmation and Undo immediately above the bottom navigation. Use text alongside colour for every status.
- The attendance browser test creates reference captures at 320, 390, 430, 820, 1180 and 1280 px for both planners.

## Persistence

Attendance commands go through the existing signed leader session, same-origin checks and service-role workspace CAS transaction. The server reads the latest revision and retries upon a revision conflict. The confirmation supplies the pending combatant IDs shown on the full-roster summary. If another device made additional combatants pending, the server requires fresh confirmation. Existing outcomes are preserved by rescoping each retry to records still pending.

Each accepted command has an operation ID, confirmation time and signed-session actor. Undo restores only players whose last edit is that bulk confirmation. It remains available after refreshing the same browser tab with the same leader session. The shared leader password identifies the signed session and cannot identify a named individual.

Use synthetic fixture rosters when running browser checks. The fixture page saves only to the browser's session storage. The production app connects to the existing Supabase workspace.

## Browser references

- [Foundry at 320 px](foundry-320-review.jpg)
- [Canyon Clash at 820 px](canyon-820-review.jpg)
- [Events page at all six widths](events-review.jpg)

The implementation-checks workflow retains the individual screenshots of both planners and the Events page.
