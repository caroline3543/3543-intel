# Castle Battle Joiner Finder

[Approved mobile reference](approved.webp). Preserve its dark card layout, selector, three troop controls, Norah control, match count, avatar rows and copy control. The availability filter, row action and secondary reset are the requested additions.

The live 82c0159 release presents Castle Battle as a disabled placeholder. The roster records troop tiers in the three named troop fields and lists joiner heroes with a skill level. The finder uses confirmed Helios tier labels and the existing skill-5 joiner criterion. The organiser's Events selection is the first-use fallback because there is no personal alliance on the organiser session. If that is unset, the first populated priority alliance is used.

The current Events implementation has no Castle Battle scheduling or occurrence identifier. A shared manual session creates occurrence boundaries. Start new battle is a secondary action under Battle availability and preserves the previous battle. The first session starts with Unknown availability.

Castle availability is stored in workspace settings by occurrence and player ID. Writes are authenticated and applied to the latest workspace revision with compare-and-swap. The browser sends and receives a small availability operation and uses the existing workspace revision sync for other devices. The current architecture fetches a workspace snapshot only when its revision changes. No database migration or production data edit is needed for preview.
