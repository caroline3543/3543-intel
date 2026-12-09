# Castle Battle Joiner Finder

[Approved mobile reference](approved.webp). Preserve its dark card layout, selector, three troop controls, Norah control, match count, avatar rows and copy control. The availability filter, row action and secondary reset are the requested additions.

The live 82c0159 release presents Castle Battle as a disabled placeholder. The roster records troop tiers in the three named troop fields and lists joiner heroes with a skill level. The finder uses confirmed Helios tier labels and the existing skill-5 joiner criterion. The organiser's Events selection is the first-use fallback because there is no personal alliance on the organiser session. If that is unset, the first populated priority alliance is used.

The current Events implementation has no Castle Battle scheduling or occurrence identifier. A shared manual session creates occurrence boundaries. Start new battle is a secondary action under Battle availability and preserves the previous battle. The first session starts with Unknown availability.

Castle availability is stored in workspace settings by occurrence and player ID. Writes are authenticated and applied to the latest workspace revision with compare-and-swap. The browser sends and receives a small availability operation and uses the existing workspace revision sync for other devices. The current architecture fetches a workspace snapshot only when its revision changes. No database migration or production data edit is needed for preview.

## Visual and browser evidence

- [Approved reference next to the rendered finder](reference-comparison.webp)
- [390px finder](mobile-finder.webp)
- [Available, Unknown and Unavailable together](mobile-availability.webp)
- [428px new battle](mobile-new-battle.webp)

Inspected Chromium captures at 320, 390 and 428 CSS pixels. The existing header, Back to Events and bottom navigation frame the finder. The row controls need a second line to preserve reliable touch targets at 320px. Avatars use the profile component, which presents initials when an avatar is missing. A fixed bottom bar can appear partway down a full-page screenshot.

The automated browser test covers filtering, copy, persistence, concurrent viewer refresh, failed-save recovery, Undo and occurrence rollover. With a save deliberately paused, the availability UI changed while the server revision stayed unchanged. Local test tap-to-DOM samples were 4.6 ms and 2.3 ms in headless Chromium.
