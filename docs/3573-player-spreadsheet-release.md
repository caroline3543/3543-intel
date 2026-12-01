# State 3573 player database release

## Preview

The Workspace preview uses the existing attendance QA workspace. Its spreadsheet action can check a Google connection when configured, and its sync endpoint runs without writes. The shared player workbook is private and seeded from the production roster. Its edits remain in the proposal columns until a write-enabled sync runs.

## Runtime connection

Use a dedicated Google Cloud service account with the Google Sheets API enabled. Share only the dedicated workbook with that account as an Editor and add it as an editor of its protected ranges. Restrict all other workbook access to approved organisers who can see officer notes. A protected range limits edits and does not restrict visibility.

In Vercel, set `PLAYER_SHEET_ID`, `PLAYER_SHEET_SERVICE_EMAIL` and `PLAYER_SHEET_PRIVATE_KEY` as server-side variables for the desired environment. Set `CRON_SECRET` in production to authorise the daily sync, and set `PLAYER_SHEET_WRITES=enabled` only after release approval and migration verification. The server uses the existing workspace bridge and does not need a Supabase service-role key in Vercel.

## Database release sequence

1. Apply the four 3573 migrations for the workspace operation lease, verified username capture, failed membership retry and spreadsheet projection.
2. Deploy the updated workspace bridge and membership worker from this branch to the existing Supabase project.
3. Verify that the worker continues its existing schedule and the workspace returns its verified revision.
4. Verify Google access with the private workbook, run a controlled sync, and check the result in the app and spreadsheet.
5. Confirm the hosted preview with the organiser before promoting the site.

## Synchronisation and outage behaviour

Sheets keeps the last confirmed player values next to editable proposal columns. Organisers use the row's edit code to confirm which version they edited. A blank proposal preserves the current value. `[CLEAR]` explicitly clears the value or turns off a teamwork rating. The app uses permanent IDs, validates proposals, and skips rows with duplicate IDs or stale edit codes. The sheet status column identifies rows that need review. A workspace revision check protects app edits that occur mid-sync.

The manual Workspace action and the daily scheduled run read the sheet and project changed cells in batches. The existing player lookup cadence stays the same. Google access is configured independently of Supabase. During a database outage, a fresh device can view the last confirmed player list from Sheets, and organisers can continue to enter proposals in the workbook. The app does not edit the workbook in fallback mode.

## Estimated resource cost

A regular sync uses two lease calls and one compact player projection read. Accepting proposals adds one revision-checked field patch. Sheets receives one batched read and one final status write, plus one batched write per 350 changed ranges. The initial workbook is already seeded. Unchanged player ranges do not get rewritten. An outage view uses one batched Players-tab read on entering fallback, and there's no additional Whiteout Stats usage from the spreadsheet integration.

Spreadsheet change history retains the most recent field changes committed from the workbook, up to 500 changes or 250 KB. Recent edit receipts are capped at 5,000. Existing workspace revision and player histories are maintained by the application.
