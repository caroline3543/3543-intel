# State 3573 event reliability and attendance

## Player profile

- Default order in the affected part of the profile is Teamwork, Event reliability, Officer notes, More. Event reliability is an independent collapsible, reorderable card. Teamwork keeps the manual Reliable toggle. The existing More fields and access controls stay available.
- The compact dark-theme overview shows a circular percentage, the attended/eligible count and a sample-size label. Flag fewer than five eligible resolved events as limited history. A neutral ring and dash represent zero eligible results.
- Three equal tiles use a green check-circle for Attended, a red broken heart for No-show and a blue shield-check for Excused.
- Foundry and Canyon Clash each show their icon, count, progress track and percentage. An empty breakdown shows a neutral track and a dash.
- Expand Attendance history to see up to eight recorded occurrences per event in chronological order, with the newest at right and access to older occurrences. Each icon opens details with UTC date/time, alliance, legion, registration role and result. The legend labels attended, no-show, excused, not called up and pending.

## Calculation and warnings

- Reliability is total attended divided by total attended plus no-shows. Only combatants and called-up substitutes qualify. Excused, pending, unused substitutes and non-participants do not contribute to the denominator.
- Each occurrence contributes once per player. A correction replaces the prior outcome for that occurrence. Retain historical records across new schedules.
- The next-event warning uses the latest eligible resolved occurrence for that event type. An attended or excused outcome clears the warning. Pending and unused substitutes do not replace a resolved outcome.

## Attendance recording

- Record no-shows and excused absences, mark participating substitutes, and confirm pending combatants for the current occurrence. Preserve recorded outcomes. Unresolved legacy call-ups stay outside completion and reliability. Show a green Attendance complete indicator after all combatants have a result.
- The excused state uses a blue shield-check, explicit label, subtle blue fill and accent, the original full-colour avatar and light haptic feedback where supported.
- Individual attendance actions update row appearance and counts immediately. Serialize dependent operations, retain existing scoped revision checks, surface recoverable errors and reconcile against saved records without replacing the full roster on each tap.

## Release verification

Compare the running app to this contract at 428 CSS pixels. Capture the prior and updated profile and planner, and measure click-to-visible status under the same save delay. Verify both event types and preserve the existing role, scheduling and roster workflows. Authenticated preview checks use a dedicated workspace on the existing Supabase project and an independent browser context.
