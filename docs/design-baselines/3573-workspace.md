# State 3573 Workspace reference index

| Approved reference | Covers |
| --- | --- |
| [Workspace upper panel](https://chatgpt.com/library?file_id=libfile_fb0b5d819e1c81919c663907728baff5&account_id=personal) | Gold refresh, independent statuses, contextual backup warning |
| [Workspace lower panel](https://chatgpt.com/library?file_id=libfile_4b97b9a8eea081919f0e24ca936c488a&account_id=personal) | Expanded sharing, transfer history, secondary actions, sign out |

## Integration record

Production `746a8c6` included the Workspace redesign `55f70e3` and follow-up `6089f2d`. The spreadsheet branch tip `3fa380c` is also an ancestor. Comparing `6089f2d` with production shows that portable sharing added a component to the existing layout. No checked commit replaced the earlier layout with the later approved refresh-first composition. This repair implements the approved composition on the actual production ancestry and keeps the transfer and backup workflows.

Service sublabels wrap below their labels on narrow screens. Results and progress appear only after the corresponding user action. This preserves the reference's hierarchy while allowing the panel to display measured progress and actual service states.

## Release checks

- Fetch the live deployment SHA and confirm `git merge-base --is-ancestor <live-sha> <candidate-sha>`. A failing check requires reviewing and carrying forward intended live functionality before promoting.
- Run the repository suite, roster-site build, Workspace browser acceptance, and portable-leadership browser acceptance. The Workspace fixture checks component order, gold primary colour, touch target and overflow, independent service rows, an in-flight result, targeted retry, and device recovery.
- Compare fresh mobile and tablet captures with the linked references. Record intentional changes in this index and obtain approval before treating them as the baseline. Generated acceptance captures are evidence and never replace the approved references by themselves.
- Confirm the preview's Git SHA matches the tested tree. Production rollback is the previous production Vercel deployment. This repair requires no migration and adds only a separate browser-tab refresh history key.

Whiteout Stats transport and provider quota protections are inherited. A shared-storage outage can return a temporary roster when the lookup succeeds. A wider outage that also blocks the production lookup endpoint can still prevent new retrieval.
