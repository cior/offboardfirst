# offboardfirst

Build a client handoff checklist and a ready-to-edit message in one offline page or from the command line. Choose a website, web app or retainer to get a different set of transfer, billing and support tasks.

The output is an editable project summary and checklist. It is not a legal contract or legal advice. The tool does not inspect accounts, change access or verify any of the tasks for you.

## Start with the offline page

Use Node.js 20 or newer and npm. From a terminal, run

```sh
git clone https://github.com/cior/offboardfirst.git
cd offboardfirst
npm ci
npm run build
node dist/cli.js ui --out offboardfirst.html
```

Open `offboardfirst.html` in a browser. Once generated, the HTML file works by itself, including on a machine without Node.js. No web server is needed.

**Try an example handoff** opens a fictional website project in a separate tab. All 12 checks are confirmed, yet the design team still owes the client a logo today. Clear **Open items** under **Repository & asset transfer**. The last open section closes and its deadline disappears from the calendar preview. Your original tab stays unchanged. Reloading the example tab starts the example again.

To start your own handoff in the original tab, follow these steps.

1. Choose the project type and enter the client and agency names. Optionally add a project name, agreed support terms and contact.
2. Review the 12 checks with the client. Confirm the client has independent access before the agency leaves.
3. Choose **Add follow-up** under any section to record an owner, a due date and open items. For example, the project lead might still need to confirm a plugin renewal date. Adding a follow-up leaves the checkboxes unchanged.
4. Open **Review Markdown** before copying or downloading the handoff. The Markdown includes all follow-ups, even when collapsed. Blank fields stay open for confirmation. **Copy message** copies only the client message.

Changing the project type keeps project details and the separate meeting agenda. It clears checks, follow-ups and the meeting recap. **Reset all** clears all of them, including the details and agenda.

Before either action clears work, the page asks for confirmation. The prompt counts confirmed checks and sections with follow-ups, including collapsed sections. Choose **Cancel** to keep working. Save a draft to keep your checklist and details, and copy the recap or agenda separately.

The page uses no remote assets, analytics, cookies or browser storage. It does not autosave. Reset clears the form and checklist. The browser or operating system may keep clipboard history and downloaded files. Keep secrets and recovery codes out of the form.

## Print a checklist for the client

Enter the client and agency names, then choose **Download printable handout**. Open `project-handoff.html` and use your browser’s Print command to print it or save a PDF. Check the print preview and turn off browser headers and footers if they show a local file path.

The handout is a static snapshot that works offline. It includes the project details, support terms, contact, all 12 checks and every follow-up, even when filtered by owner. Review names and notes before sharing. It leaves out the cover message, draft controls and meeting agenda.

An open item keeps its section open even after all its checks are confirmed. Missing owners and dates in open sections appear as **To confirm**.

To make the same handout from a saved draft, use a new output filename.

```sh
node dist/cli.js handout --draft offboardfirst-draft.json --out handoff.html
```

## Continue a handoff later

Under **Project details**, expand **Save or open a draft** and choose **Save draft**. You can save before entering names. The downloaded `offboardfirst-draft.json` contains all project details, checked tasks and follow-ups in plain text, including sections hidden by an owner filter. Keep it private. Use **Review Markdown** to check the client handoff before sharing it.

Look for **Unsaved changes** beside the draft controls after editing the project type, details, checks or follow-ups. The page compares your work with the last draft you opened or exported, starting with a blank handoff. Undo those edits and the label disappears. Exporting Markdown or a handout leaves the label in place.

Expand **Review unsaved changes** to see which checks changed, which fields you edited and where deadlines moved. For example, if you filter open work to Design, the review still shows a billing deadline you moved from Friday to Monday. It includes task wording and dates but leaves out names and note text. After a project type change, it shows confirmation counts for each type because individual tasks can differ.

While the label is visible, the page asks your browser to warn you before you close, reload or navigate away. Browsers can skip the warning. **Save draft** clears the label and review when the download starts, even if you cancel it. Check that the file arrived before leaving. The meeting recap and agenda are separate from the draft and don't trigger this warning.

Choose **Open draft…** and select the JSON file. Check the client, project, type and confirmed count. Under **Full replacement**, the preview flags checks and sections that would reopen and fields that would be cleared. Expand **Review all changes** to see which sections would close or reopen, even if the confirmed count stays the same. The list shows individual tasks, old and new due dates and changed fields without repeating names or notes.

The comparison covers all sections, even when filtered. If the project type changes, the preview compares details and follow-ups only, because the tasks can differ. Choose **Replace current work** to load the whole checklist or **Cancel** to keep working. Reopening a draft resets the owner filter to **All sections**. Editing the page while reviewing a draft cancels the replacement.

Drafts must fit within 1 MiB and match the checklist wording in the page. If the checklist changes, open the draft with the original offline page. Keep that HTML file alongside the draft.

### Add checks and follow-ups from a teammate’s draft

Suppose you confirmed the file transfer and recorded a billing owner. A teammate confirmed billing in a separate copy and added a renewal date. You can take their check and date while keeping your owner.

1. With your work open, choose **Open draft…** and select their file. Verify that it belongs to the same project.
2. Expand **Add confirmations** and select the billing check. This list shows only tasks checked in their draft and still unchecked in yours.
3. Expand **Fill blank follow-ups (private)** and select the renewal date. This preview shows the actual values, including names and notes. Review it privately.
4. Check the counts on the **Add** button and choose it to apply your selection. Save a new draft to keep the result.

You can use either list on its own. Each appears only when it has something to offer. Nothing starts selected. These two lists preserve your existing checks, project details and filled fields. An active meeting recap records the changes. Clear your selection to enable full replacement again.

The follow-up list offers an owner, due date or open items only where your corresponding field is blank. Spaces alone count as blank. Adding open items reopens a completed section without unchecking any tasks. Imported owners and notes appear in the full handoff and printable handout. If the combined draft would exceed 1 MiB, choose fewer fields and try again.

Both drafts need the same project type, client, project name and agency. Client and project names are required. Both agency fields can be blank. Names are case-sensitive and ignore spaces at either end. Matching names alone cannot verify that the files belong together.

### Take a revised deadline without replacing the whole draft

If a teammate moved a renewal from Friday to Monday, open their draft and expand **Compare filled follow-ups (private)**. Each pair shows **Current** above **Selected draft**. Review it privately because it shows actual names and notes, even for sections hidden by the owner filter.

The comparison appears for matching projects when both drafts have a different nonblank owner, due date or open item in the same section. It ignores spaces at either end. Adding checks or filling blanks keeps your version of each pair.

Under the billing due date, check **Replace with selected draft** and choose **Apply 1 replacement**. Your deadline moves to Monday. Your billing owner and open items stay as you entered them. Save a new draft to keep the change.

You can also select owners and open items, and combine replacements with confirmations and blank fields. Each replacement overwrites the entire field. Check the counts on **Apply** before continuing. Closing the private comparison clears replacement choices and keeps any additions selected.

To edit by hand, choose **Go to current field**. Editing the checklist closes the review and discards the selection. **Replace current work** still loads the entire selected draft.

### Undo a teammate’s updates

Under **Save or open a draft**, expand **Undo last draft selection**. Review which checks would reopen, which fields would change and which dates would return. The preview leaves out names and notes. Choose **Restore previous entries** to undo the selection together. For example, you can take back Monday’s renewal date and keep a support contact you added afterward.

Only the latest selection is available. Changing any entry in that selection clears the entire undo option to protect newer edits. Replacing the whole draft, switching project type, resetting or closing the page also clears it. Saving keeps undo available on the page. Save again after restoring to keep the changes in a new file.

### Export a saved draft to Markdown

Use the terminal to recreate **Download Markdown** without reopening the page or retyping client details.

```sh
node dist/cli.js bundle --draft offboardfirst-draft.json --out handoff.md
```

The draft needs client and agency names. A blank project name defaults to the project type. The export keeps every checkmark, all follow-ups and the client message, including work hidden by an owner filter when you saved the draft.

Review the file before sharing it. It contains names, contact details and notes, so this command requires a new output file and prints only the write confirmation. To change any details, edit the draft in the offline page and save it again. You can't mix `--draft` with `--preset` or project details.

## Find unfinished work

The progress bar counts checkboxes. If you confirm all 12 checks but still have a logo to send, the summary below the bar will show **1 open section with open items**.

Expand the summary to see which sections still need an owner or due date. Choose a section to jump to its first missing field. If both are filled in, the page focuses the open items field or the first unchecked task. The summary always covers the whole project, even when you filter the list for copying.

## Share progress without names or notes

Open **Share status without names or notes** below the checklist, review the preview and choose **Copy status update**. This works before you enter client details. The update covers the whole project, even if you filter open work by owner.

The update shows the number of confirmed checks and lists open sections by due date, with undated sections last. It uses your device's local date to flag overdue work and work due today. A section can still show **Open items** after all its checks are confirmed.

For example, a team can see that a transfer needs an owner without seeing the note about the missing file.

```text
Handoff status · 2028-02-29
11 of 12 checks confirmed
- Overdue (2028-02-28) · Repository & asset transfer · Open items · Needs owner
- Due today · Post-launch support & warranty · 1 unchecked
```

The update includes section titles and dates. It leaves out project details, owner names, task wording and note text. To send the actual tasks and notes, use **Review and copy open work**.

### Check a saved draft from the terminal

Run `status` on the JSON file from **Save draft** to print the same update without reopening the page. To see which deadlines will be overdue on a meeting date, add `--as-of YYYY-MM-DD`.

```sh
node dist/cli.js status --draft offboardfirst-draft.json
node dist/cli.js status --draft offboardfirst-draft.json --as-of 2028-02-29 --out status.txt
```

The reporting date defaults to your local day. It changes how deadlines are labeled. Checks and open items always reflect the saved snapshot. The command leaves the draft untouched and rejects files that fail the page's size or checklist checks.

### Plan a meeting across projects

In the offline page, open **Plan a meeting across saved drafts** below **Client handoff**. Choose a meeting date and use **Choose drafts…** to select the latest JSON file for each project. You can mix websites, web apps and retainers. The agenda uses only the selected files and leaves your current checklist untouched.

Expand **Show filenames (private)** to match each draft number to its file. The browser determines the file order. Close that list before sharing your screen. **Copy agenda** copies only the report, even with the list open. Change the meeting date to see which deadlines will be overdue without reloading the files.

If projects live in separate folders, choose the first folder’s files, then use **Add drafts…** for the next folder. New drafts join the end of the list, even if their deadlines come first. Your filters, unchecked drafts and existing calendar event IDs stay in place. If any added file fails validation, the whole addition is skipped and you keep your previous agenda.

When one project changes, open **Show filenames (private)** and choose **Refresh…** beside its file. Select the revised JSON draft. The agenda keeps your filters, draft numbers and checkboxes. If the selected owner has no work left, the view stays filtered to that owner. Remaining calendar events keep their IDs even when a section closes or moves. Previously imported events still need manual review.

**Refresh…** appears only for drafts with client and project names. The revised file must match those names, the agency and the project type. Check which version is newer yourself. A mismatch or unreadable file leaves the agenda unchanged.

After a refresh, expand **Draft 2 refresh** (using the number of the draft you refreshed) above the undo button. The review covers the whole draft, even if you unchecked it or filtered to one owner. For example, if a teammate confirms one billing check and reopens another, you’ll see both changes even though the total stayed the same.

The review lists closed and reopened sections. For sections that stayed open, it shows check changes, owner changes, deadline moves and whether open items were added or cleared. It skips edits to the wording of a note. Only the latest successful refresh has a review. It stays out of all agenda exports.

Picked an older file by mistake? Under **Show filenames (private)**, choose **Undo refresh of Draft 2** to bring back that draft’s previous filename and open work. Your current filters, checkboxes and any drafts added since the refresh stay in place. If you downloaded a calendar, the comparison updates against that download. Undo leaves saved files and imported events alone.

You can undo only the last successful refresh. Replacing or clearing the list, resetting the page or closing it clears undo.

**Replace drafts…** starts a fresh list. An invalid replacement clears the report. The page keeps project matching details in memory to flag possible duplicates across folders. **Clear agenda** removes the report and filenames, resets the meeting date to today and restores **All open sections**. **Reset all** also clears the agenda.

For the same report in the terminal, give each file its own `--draft` flag.

```sh
node dist/cli.js agenda --draft site.json --draft app.json --as-of 2028-02-29
```

```text
Handoff agenda · 2028-02-29
2 drafts · 3 open sections · 1 overdue · 1 due today · 1 undated
- Draft 2 · Overdue (2028-02-28) · Repository & asset transfer · 1 unchecked · Needs owner
- Draft 1 · Due today · Post-launch support & warranty · Open items
- Draft 1 · Needs date · DNS, hosting & billing ownership · 1 unchecked · Needs owner
```

Draft numbers follow the order of the files on the command line. Here, **Draft 2** is `app.json` even though its deadline comes first. The agenda omits filenames, names, notes and task wording. It counts sections with unchecked tasks or open items. Ties follow input order, with undated work last.

Omit `--as-of` to use your local day. Add `--out agenda.txt` to save a new file. An invalid draft or the same file listed twice stops the entire report. Separate copies count separately.

If you select two snapshots of one project, the same deadline can appear twice. Look for a warning such as “Drafts 1 and 3 may belong to the same project.” Expand **Show filenames (private)** and uncheck the older draft. Check it again to put it back. The other drafts keep their original numbers and calendar event IDs.

The agenda, CSV, calendar and warning update together. For example, if only drafts 1 and 3 have work due Friday, unchecking draft 1 removes Friday from **Dates shared across drafts**. Uncheck every draft and all exports pause until you include one again. Replacing the list starts with all drafts included.

In the CLI, leave out the older file’s `--draft` argument. The warning goes to standard error and stays out of agenda exports.

The check uses the same matching rules as **Add confirmations**. It requires a client and project name and compares the project type, client, project and agency. It checks included drafts before applying the agenda filter. Matching names can also belong to distinct projects, so the tool never drops a draft automatically.

### Sort open sections in a spreadsheet

Choose **Download agenda CSV** to save `handoff-agenda.csv`. For example, filter the **Needs owner** column to **Yes** and sort by **Unchecked** to find unassigned sections with the most checks left. A row with zero unchecked tasks still needs attention when **Open items** says **Yes**.

```sh
node dist/cli.js agenda --draft site.json --draft app.json --as-of 2028-02-29 --format csv --out agenda.csv
```

The CSV keeps the agenda’s draft numbers, filters and deadline order. Each matching section gets one row. **Timing** is relative to the meeting date. Undated sections have a blank due date. **Overlap** contains a group number only in **Same owner and date across drafts**. The file omits names, filenames, notes and task wording.

If no sections match, you get just the column headings. Downloading a CSV leaves the last calendar comparison unchanged. Omit `--out` to print CSV to the terminal.

### Focus the meeting on deadlines or missing assignments

Under **Include in agenda exports**, choose which open sections to discuss. The copied agenda shows the filter and how many sections match. Draft numbers stay the same across views.

| Offline page | CLI flag | Sections shown |
| --- | --- | --- |
| All open sections | `--focus all` (default) | Every open section |
| Due by meeting date | `--focus due` | Overdue or due on the meeting date |
| Due from meeting date through… | `--focus range --through YYYY-MM-DD` | Deadlines from the meeting date through the chosen end date, including both days |
| Missing owner or date | `--focus gaps` | Missing either field or both, including future deadlines without owners |
| All checks confirmed, items still open | `--focus items-only` | Sections where every box is checked and **Open items** still has text |
| Drafts with one open section | `--focus last-section` | The sole open section in each qualifying draft, counting all owners |
| Dates shared across drafts | `--focus shared` | All open sections due on a day when at least two drafts have work due |
| Same owner and date across drafts | `--focus overlaps` | Open sections assigned to the same owner on the same day in at least two drafts |

For example, in the agenda above, the deadline view shows the first two sections. The missing owner or date view shows the first and last sections.

```sh
node dist/cli.js agenda --draft site.json --draft app.json --focus due --as-of 2028-02-29
node dist/cli.js agenda --draft site.json --draft app.json --focus gaps
```

Save the example handoff with the logo still due. Load that draft into the agenda and choose **All checks confirmed, items still open**. You’ll see **Repository & asset transfer** even though the progress bar shows 12 of 12. The filter checks each section separately. If you uncheck a transfer task and load the updated draft, that section drops out of this view. The agenda includes undated items, while the calendar includes only dated ones. Both omit the note itself.

```sh
node dist/cli.js agenda --draft offboardfirst-draft.json --focus items-only
```

Choose **Drafts with one open section** to find handoffs close to completion. A website waiting on two file transfers in the same section qualifies. If billing also has an open item, the website drops out even when you filter by the transfer owner. Undated sections count toward the total and appear in the agenda. Only dated results appear in the calendar.

```sh
node dist/cli.js agenda --draft site.json --draft app.json --focus last-section
```

To spot busy handoff days, choose **Dates shared across drafts**. If two website sections and one app section are due Friday, all three appear. If the app section closes, Friday drops out. The filter checks all dates, including past and future deadlines. Choose one file per project because two snapshots of the same project count as two drafts.

```sh
node dist/cli.js agenda --draft site.json --draft app.json --focus shared
node dist/cli.js calendar --draft site.json --draft app.json --focus shared --out shared-dates.ics
```

### Plan one team’s handoffs across projects

After choosing drafts, expand **Filter by owner (private)**. Pick an owner to see their open sections across projects, or **Unassigned** to find work that still needs an owner. Close the filter and filename list before sharing your screen. The agenda says **Selected owner** or **Unassigned** and shows how many open sections matched. All agenda exports omit the name.

Leave **Owner across drafts** on **All sections** to compare teams in the private table. For example, if Design has two overdue sections in one draft and an undated section in another, its row shows 2 drafts, 3 sections, 2 overdue and 1 undated. Each section counts once, even if several checks remain. **Due today** means the meeting date.

The table follows the current agenda filters and disappears when no sections match. Work without an owner has its own **Unassigned** row. Use **Due by meeting date** with **Unassigned** to find deadlines that need someone to take them on today. The table stays out of the copied agenda, CSV and calendar.

```sh
node dist/cli.js agenda --draft site.json --draft app.json --unassigned --focus due
node dist/cli.js calendar --draft site.json --draft app.json --owner "Design team" --focus range --as-of 2028-02-28 --through 2028-03-03 --out team.ics
```

Names are case-sensitive and ignore spaces at either end. **Dates shared across drafts** requires matching work in at least two included drafts for the selected owner. The list keeps owners from excluded drafts so you can include those drafts again. Replacing the list resets the owner filter. Use the offline page to keep names out of shell history.

### Review one section across projects

For a renewal meeting, set **Section across drafts** to **DNS, hosting & billing ownership**. Choose **Due by meeting date** to see outstanding billing deadlines through that day. The copied agenda, CSV and calendar use the same selection. The calendar skips undated work.

```sh
node dist/cli.js agenda --draft site.json --draft app.json --section billing --focus due --as-of 2028-02-29
node dist/cli.js calendar --draft site.json --draft app.json --section billing --out billing.ics
```

Use `--section transfer`, `billing`, `access` or `support` with either command. Omit the flag for all sections. You can combine it with an owner filter.

Shared dates and overlaps require matches within the selected section. For example, a file transfer in one draft and a billing deadline in another won’t count as a shared billing date. **Drafts with one open section** still counts every open section in each draft before applying your filters.

### Plan one week of handoffs

Set **Meeting date** to Monday, choose **Due from meeting date through…** and set **Through (inclusive)** to Friday. The agenda and calendar show only open sections due that workweek. Earlier overdue work and sections without dates stay out of all three exports. Use the same date twice to plan a single day.

```sh
node dist/cli.js agenda --draft site.json --draft app.json --focus range --as-of 2028-02-28 --through 2028-03-03
node dist/cli.js calendar --draft site.json --draft app.json --focus range --as-of 2028-02-28 --through 2028-03-03 --out week.ics
```

The start date defaults to today. The end date is required and must be on or after the start date. If nothing matches, the agenda says so and no calendar file is created.

### Spot competing deadlines for one team

Suppose Design owes files for two projects on Friday and Billing has a renewal that day. Choose **Same owner and date across drafts** to see just the two Design sections. If Billing also has a Friday deadline in another draft, the agenda shows two groups, **Overlap 1** and **Overlap 2**.

Owner names are case-sensitive and ignore spaces at either end. Blank owners, missing dates and completed sections never match. Two sections in one draft need a match in another included draft. Use one draft per project to avoid counting an older copy.

Overlap numbers group each owner and date within the current agenda. Sharing the agenda reveals which sections share an owner, but leaves out names and notes. The calendar keeps the matching events with their usual draft numbers and section titles.

```sh
node dist/cli.js agenda --draft site.json --draft app.json --focus overlaps
node dist/cli.js calendar --draft site.json --draft app.json --focus overlaps --out overlaps.ics
```

### Capture changes during a meeting

Open **Track changes during a meeting** below the checklist and choose **Start tracking** before you edit. The page keeps a starting copy in memory and updates the recap as you work. Undo an edit and it drops out of the recap. Saving a draft keeps the same starting point.

Choose **Copy changes** to share the recap. It covers every owner, even when you filter open work. It includes standard task wording and old and new dates. For names, notes and other free text, it shows only which fields were added, changed or cleared.

The recap counts checks and sections separately. A section closes when all its checks are confirmed and **Open items** is blank. If someone adds a missing file to **Open items** after all 12 checks are confirmed, the recap marks that section **Reopened** without revealing the filename. The **Sections** line appears only when a section closes or reopens.

**Stop and clear recap** keeps your edits and discards the starting copy. Changing project type, replacing your work with a draft, resetting or closing the page also clears the recap. To compare across sessions, save a draft at each end of the meeting.

### Catch up from an earlier draft

If you forgot to start tracking before a meeting, you can still get a recap from a draft you saved earlier.

1. Keep your latest work on the page, including any unsaved edits. If you have two files, open the **newer** one first and choose **Replace current work** on a fresh page.
2. Choose **Open draft…** and select the **earlier** file. Check that it belongs to the same project.
3. Choose **Track changes since this draft**. Review the recap and choose **Copy changes**.

For example, if a deadline moved from Friday to Monday, the recap shows Friday → Monday. The separate **Full replacement** preview shows the reverse because it describes what loading the earlier file would do.

The recap keeps updating as you edit. Starting it leaves the checklist, owner filter and unsaved changes in place. The same [project matching rules](#add-checks-and-follow-ups-from-a-teammates-draft) apply as when adding confirmations. Changing the client, project name or agency pauses the comparison until they match again. If a recap is already running, copy and stop it first.

### Compare two saved drafts from the terminal

Save a draft before the meeting and another afterward. Give the earlier file to `--before` and the later file to `--after`. Check that both belong to the same project. The command checks the project type and checklist wording, but it can't verify the client's identity or the order of the files.

```sh
node dist/cli.js compare --before monday.json --after friday.json
```

Even if the total stays at 11 of 12, you can see which check reopened and which one took its place.

```text
Handoff changes
Checks · 1 newly confirmed · 1 reopened
Sections · 1 closed · 1 reopened

Repository & asset transfer · Reopened
- Reopened · Hand over the CMS, theme source, licensed media and a current site export.

DNS, hosting & billing ownership · Closed
- Confirmed · Confirm renewal dates, payment ownership and where invoices and service alerts go.
- Changed owner
- Due date · 2028-02-29 → 2028-03-01
```

The command prints the same recap as **Copy changes**. Review it before sharing. Add `--out changes.txt` to save a new file.

## Share just the open work

Choose **Review and copy open work** below the checklist to prepare a plain-text update for a ticket or email. You can do this before entering client and agency names. Review the list, then choose **Copy open work**. It includes unchecked tasks and open items by section, along with any owners and dates you entered. It omits the project details form and client message.

To send a team just its tasks, enter the same **Owner** under **Add follow-up** in each of its sections. Under **Include sections by owner**, choose that team and review the preview. Names are case-sensitive and ignore spaces at either end. Each match includes the entire section's open work, including any notes. Choose **Unassigned sections** to find work that still needs an owner or **All sections** to see everything again.

If you rename or remove the last entry for the selected owner, choose a new filter before copying. The owner and deadline filters apply to the open work preview, copy and printable list. The full client handoff, printable handout and calendar still cover the whole project.

For example, if all three transfer checks are confirmed but a designer still owes a logo, enter `Send final logo` under **Open items**. The task stays on the list until you clear that field. An owner or date alone won't keep a completed section on the list. The full Markdown still includes those details.

### Copy only work that came up in a meeting

Suppose the team reopened one file transfer check and added a request for a logo. You want both in a ticket without repeating the five tasks that were already open.

1. Choose **Start tracking** before the meeting or [use an earlier draft](#catch-up-from-an-earlier-draft) afterward.
2. Under **Review and copy open work**, check **Limit open work to changes since the recap began**.
3. Review the list and choose **Copy open work** before stopping the recap.

The list includes checks that went from confirmed to unchecked and the full current text of each new or revised **Open items** field. It skips unchanged notes, cleared notes and changes limited to owners or dates. Owner and deadline filters use the current values. Choose **Omit owners and notes from open work** to replace each included note with a reminder.

If tracking stops or pauses, copying stays disabled until you start or resume a recap or uncheck the filter.

For a Markdown ticket from two saved files, pass the latest draft to `--draft` and the earlier one to `--since`. Both files must [match the same project](#add-checks-and-follow-ups-from-a-teammates-draft). Check the file order yourself.

```sh
node dist/cli.js work --draft after.json --since before.json --format markdown --out follow-up.md
```

### Hand over outstanding tasks to a new owner

Suppose Design takes over file transfers from Production during a meeting. The logo request is unchanged, so it stays out of the default recap filter. Select **Also include all open work where the owner changed**, then choose Design under **Include sections by owner**. The list now includes the logo request and every unchecked transfer task. Other Design sections still show only reopened checks and new or revised open items.

Adding or clearing an owner counts too. Choose **Unassigned sections** to find work that lost its owner. Names are case-sensitive and ignore spaces at either end. Review unchanged notes before sharing or choose **Omit owners and notes from open work**.

```sh
node dist/cli.js work --draft after.json --since before.json --include-reassigned --owner Design --out design.txt
```

### Send a team just the work due by Friday

Under **Review and copy open work**, choose the team. Set **Filter by deadline** to **Due on or before…** and pick Friday. The list includes earlier deadlines and Friday itself. It leaves out later and undated work. Clearing the date pauses copying until you choose another date or filter.

Choose **No due date** to find work that still needs scheduling. Pair it with **Unassigned sections** to find tasks missing both an owner and a deadline. Choose **All dates, including undated** to remove the deadline filter.

The terminal accepts the same filters. For example, make a Markdown ticket for Design through Friday and a separate list of unassigned work with no deadline.

```sh
node dist/cli.js work --draft handoff.json --owner "Design team" --due-by 2028-03-03 --format markdown --out friday.md
node dist/cli.js work --draft handoff.json --unassigned --undated --out to-schedule.txt
```

### Make a ticket for one week

To leave earlier deadlines out of this week’s ticket, choose **Due between two dates…** under **Filter by deadline**. Set **Due from** to Monday and **Due by** to Friday. Both days count. For a single day, enter the same date twice. Copying and printing pause if either date is missing or the end comes first.

Choose **Due on or after…** to include later weeks too. Both filters skip undated work and leave the full handoff and calendar unchanged.

```sh
node dist/cli.js work --draft handoff.json --owner Design --due-from 2028-02-28 --due-by 2028-03-03 --format markdown --out week.md
node dist/cli.js work --draft handoff.json --due-from 2028-03-04 --out later.txt
```

### Print one team’s open work

Under **Review and copy open work**, choose a team and any deadline or meeting filters. Review the preview and choose **Download printable list**. Open `open-work.html` and print it or save it as a PDF. Each remaining task and follow-up has a box to tick on paper. **Copy format** affects only the clipboard.

The list leaves out project details and completed checks. Owners and notes appear by default. Select **Omit owners and notes from open work** to keep the deadlines and replace each note with a reminder. The separate **Download printable handout** always includes the full project.

For a printable list of Design’s tasks due by Friday, run

```sh
node dist/cli.js work --draft handoff.json --owner Design --due-by 2028-03-03 --format html --out design.html
```

### Paste a checklist into a ticket

Under **Review and copy open work**, choose the team, set **Copy format** to **Markdown task list** and review the preview. Choose **Copy open work** and paste into a ticket that supports Markdown checkboxes. Each unchecked task gets a checkbox. The **Open items** field adds one more checkbox for that section, even when all its standard tasks are complete.

```md
### Repository & asset transfer

**Owner:** Design team · **Due:** 2028-02-29

- [ ] Follow-up: Send final logo
```

Owners and notes are included by default, so check who can see the ticket. The ticket and the offline page don't sync. Choose **Plain text** to switch back.

### Share tasks without owners or notes

If a ticket is visible to a wider team, select **Omit owners and notes from open work** before copying. You can still filter by owner. Both copy formats keep the selected sections, unchecked tasks and due dates. Each section with open items gets a reminder in place of the note, even when all its standard tasks are complete.

For example, the transfer above becomes

```md
### Repository & asset transfer

**Due:** 2028-02-29

- [ ] Follow-up: Review open items privately
```

Review the preview before sharing. The owner selector still shows names on screen. This choice stays on when you open another draft in the same page until you uncheck it or choose **Reset all**. Saved drafts, printable handouts and the full Markdown handoff still contain owners and notes.

### Export open work from a saved draft

Use `work` to prepare a ticket for one team or find tasks that still need an owner. You can export before entering client or agency names.

```sh
node dist/cli.js work --draft handoff.json --owner "Design team" --format markdown --out design.md
node dist/cli.js work --draft handoff.json --unassigned --out unassigned.txt
```

The first command saves a Markdown checklist for **Design team**. The second saves plain text for sections without an owner. Owner names are case-sensitive and ignore spaces at either end. Without either filter, the file includes all open work, regardless of the filter used when saving the draft.

Add `--omit-owners-and-notes` to share the tasks and dates with a reminder in place of each note. For a shorter summary with counts instead of task wording, use `status`.

```sh
node dist/cli.js work --draft handoff.json --format markdown --omit-owners-and-notes --out shared.md
```

Review the file before sharing. Use a new output filename. If nothing matches, the command exits with code 2 and writes nothing.

## Put due dates on your calendar

Set a **Due date** under **Add follow-up**, then open **Move or export due dates** below the checklist. Review the dates and choose **Download calendar (.ics)**. Import `handoff-dates.ics` into your calendar app.

Each dated section with an unchecked task or an open item gets one all-day event. The preview lists events in date order. Event titles use the checklist section, so you can add a project label after import if needed. Client and agency names, project details, owners and notes stay out of the file.

The export is a snapshot. Change or remove imported events in your calendar app and set any alerts there. Importing again may create duplicates.

### Update an imported calendar after a meeting

Save a draft when you download the calendar. If deadlines change later, [track changes since that draft](#catch-up-from-an-earlier-draft) and choose **Calendar changes only** under **Recap to copy**. If you started tracking just before the edits, you can use that recap instead.

Suppose you sent the last missing logo and moved a renewal by a day. Even if the transfer date is still filled in, the list shows both edits to make in your calendar.

```text
Handoff calendar changes
- Remove · 2028-02-29 · Handoff: Repository & asset transfer
- Move · 2028-02-29 → 2028-03-01 · Handoff: DNS, hosting & billing ownership
```

Use **Copy changes** to keep the list. It compares the full single-project calendar in both snapshots. Reopening a dated section adds its event back. Names, notes and individual tasks stay out of the list. Check each event in your calendar app and update it manually. Offboardfirst has no access to imported events.

For two saved drafts, use the [same project matching rules](#add-checks-and-follow-ups-from-a-teammates-draft) and put the draft from the original export first.

```sh
node dist/cli.js compare --before exported.json --after current.json --calendar-changes
```

### Move deadlines when a handoff slips

Under **Move or export due dates**, choose **Move open due dates together**. All open deadlines start selected, even if you filtered the open work list by owner. Uncheck any dates that must stay fixed. Pick a new date for the earliest selected deadline, review the changes and choose **Apply new dates** or **Cancel**. Save a draft to keep the changes.

For example, suppose both the file transfer and a billing renewal are due Friday. Uncheck billing and move the transfer to Monday. The renewal stays on Friday. A selected support deadline on the following Tuesday moves to Friday. By default, the page counts calendar days, including weekends. You can also move dates earlier.

If the renewal is already due Monday and you leave it fixed, moving the transfer to Monday shows **New dates overlap fixed deadlines**. The preview lists each affected fixed section once. **Same owner** means the fixed section and at least one section moving to that day have the same nonblank owner. Names are case-sensitive and ignore spaces at either end. The warning omits names and notes. Choose a different date or apply the move if the overlap works for your team.

Choose **Count weekdays only (Monday–Friday)** to keep the same number of working days between deadlines. In the example above, moving the transfer from Friday to Monday shifts support from Tuesday to Wednesday. Uncheck any Saturday or Sunday deadlines to leave them fixed and choose a weekday for the new date. Each new move starts in calendar days.

If the office will be closed on Wednesday, enter that date under **Days off for this move**. Support now lands on Thursday. Enter dates as `YYYY-MM-DD`, separated by commas or new lines. The page skips listed days in both the original and proposed schedules. It ignores duplicates and weekends. Holidays count as working days unless you list them.

Uncheck deadlines that already fall on a day off and pick a working day for the new deadline. Applying or canceling clears the list. Saved drafts include the resulting deadlines and omit the list of days off.

If your selection changes the earliest date, pick the new date again. Each move starts with all open deadlines selected. Completed sections and blank dates stay as they were. A section with an open item still counts as open even if all its checks are confirmed.

The calendar download includes every open deadline, including those you left in place. Apply the move before downloading to get the new dates. Saved files, the meeting agenda and previously imported calendar events stay unchanged.

### Undo a deadline move

Under **Move or export due dates**, open **Undo last deadline move**. Review the dates and choose **Restore previous dates**. This restores just the deadlines you moved, even if you finished a section afterward. Your checks, owners, notes and edits to other dates stay in place.

Only the latest move is available. Changing any date in the preview by hand clears the whole undo option so you can't overwrite a newer deadline. Saving a draft keeps undo available on the page. Replacing the draft, switching project type, resetting or closing the page clears it. Save again if you want a file with the restored dates.

### Combine deadlines from saved drafts

Under **Plan a meeting across saved drafts**, choose the latest draft for each project. Review the agenda and choose **Download agenda calendar (.ics)**. The file includes one all-day event for each dated section in the current view. Changing the meeting date changes which events qualify in **Due by meeting date**. Your current checklist stays separate.

Event titles use the agenda's draft numbers, such as `Draft 2: Repository & asset transfer`. Check **Show filenames (private)** to match numbers to projects. Filenames, client details, owners, notes and task wording stay out of the calendar.

After downloading, refresh a draft or change a filter and open **Changes since last calendar download (private)**. **Moved** shows both dates for the same draft and section. **Entered view** and **Left view** show events that appear in only one version. For example, unchecking Draft 2 moves its events out of view even if the work is still open. Check your filters before editing an imported calendar.

Choose **Restore last calendar filters** to compare the latest drafts using the same meeting date, date range, focus, section, owner and draft selection as the last download. For example, if you switched from Design to Billing and refreshed a draft, restoring the filters shows Design’s revised deadlines. Drafts added since the download stay loaded and unchecked. You can restore the filters even if you unchecked every draft. This leaves your draft revisions and imported calendar untouched.

The comparison stays out of all agenda exports. Each agenda calendar download request saves a new set of filters and starts a new comparison, even if you cancel the download. Clearing or replacing the draft list or reloading the page forgets both.

To create the same kind of calendar from the command line, pass the drafts in the same order as your agenda.

```sh
node dist/cli.js calendar --draft site.json --draft app.json --out deadlines.ics
node dist/cli.js calendar --draft site.json --draft app.json --focus due --as-of 2028-02-29 --out due.ics
```

The calendar command uses `--as-of` as the cutoff for `--focus due` or the first day for `--focus range`. Both default to today. With `--focus gaps`, only dated sections missing an owner become events. Use the text agenda to see undated work.

The command requires a new output file. If a draft is invalid, a file is repeated or no matching section has a due date, it writes nothing. Each command run or replacement of the full agenda creates fresh event IDs. Import the snapshot only once to avoid duplicates.

## Command line

The examples use the local build. Optionally run `npm link` to use `offboardfirst` in place of `node dist/cli.js`. There is no npm release required.

```sh
node dist/cli.js audit

node dist/cli.js bundle --preset website \
  --client "Acme Bakery" --agency "Northwind Studio" \
  --project "Website redesign" --out handoff.md

node dist/cli.js message --client "Acme Bakery" \
  --agency "Northwind Studio" --project "Website redesign" \
  --warranty "30 days of bug fixes" --contact "Support desk"
```

| Command | Output |
| --- | --- |
| `audit` | Five day-one checks to print or paste into a ticket |
| `status --draft FILE` | Check counts and open sections by deadline, without names or notes |
| `work --draft FILE --out FILE` | Open tasks and follow-ups as plain text, Markdown or printable HTML, optionally filtered by owner and deadline |
| `agenda --draft FILE [--draft FILE ...] [--format text\|csv]` | Open sections across projects in deadline order, labeled by draft number |
| `calendar --draft FILE [--draft FILE ...] --out FILE` | One calendar of due dates across saved drafts, labeled by draft number |
| `compare --before FILE --after FILE` | Changes to checks and fields, or add `--calendar-changes` for events to remove, move or add |
| `handout --draft FILE --out FILE` | Printable HTML checklist with project details and follow-ups |
| `bundle --draft FILE --out FILE` | Full Markdown handoff from saved checks, follow-ups and project details |
| `bundle --preset TYPE` | Fresh Markdown checklist, editable support summary and client message |
| `message` | Plain text to review and send yourself |
| `ui --out FILE` | One self-contained HTML builder with no client data |

For a fresh bundle, use `--preset website`, `--preset webapp` or `--preset retainer`, plus `--client` and `--agency`. The optional `--project` defaults to the project type. The `message` command requires `--project`, `--client` and `--agency`. Both accept `--warranty` and `--contact`. Omitted terms stay open for confirmation.

Fresh bundles go to stdout unless you give `--out FILE`. Handouts and draft bundles always require `--out FILE`. File exports refuse to overwrite existing files. Use `--help` for syntax. Invalid input or a failed write exits with code 2. Shells can retain command history, so use the offline page if you prefer to keep names off the command line.

## Development

```sh
npm run lint
npm run build
npm test
npm pack --dry-run
```

The CLI and page use the same TypeScript templates. Tests use Node's test runner and jsdom. The runtime has no package dependencies and makes no network requests. Installing development dependencies requires npm registry access or a populated cache.

MIT · See [LICENSE](LICENSE).
