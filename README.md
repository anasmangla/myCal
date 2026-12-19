# myCal

## Monthly desktop tools · 211–240

* Workspace compares three dates, saves a private weekly alternative, checks expected events and previews organizer requests. Try “Move Family Night to July 16 at 6 PM in Main hall”. Match each instruction to an exact event title. Review the scope before applying a change. Right-click an entry to pin a private comment. Room closures use setup and cleanup times.
* Choose Compact or Roomy for the desktop toolbar. More tools holds overflow actions. Hold Alt+R, Alt+T or Alt+A for rooms, times or groups. Use the event editor to add audiences, set pending details and record weekly exceptions.
* In All sessions, set phases, mark individual dates, swap agendas and add arrival and pickup windows. Timing, groups & makeups links session times and shared audiences. Apply sessions, then save the event. Check the dated itinerary for public instructions.
* Styles controls pattern ink, meanings and the printer test strip. Print the ruler at actual size. Save spacing with a favorite. Select a legend sample to find affected entries.
* Export → Page layout & itineraries supports separate page breaks and type sizes, a busy-date agenda, a next-month footer and a bookmarked PDF of saved months. Preview paired files to compare visible times, venues and cancellations. The checks use the rendered entries and verify PDF images against the preview. Inspect any clipping before sharing. Review downloads are watermarked and bypass Files.

## Monthly desktop tools · 181–210

* Right-click an event and type an action. Escape clears the search. The event count on a busy day opens a list. Drag the Day divider or use Dock left. Use the arrows beside Replies to revisit an editor or proof.
* Ctrl-click events to edit a selection. Rows → Edit cells accepts rectangular pastes and drag-fill. Review the mapping before applying. Dropping an event offers a date swap within the month. Replies tracks private confirmation dates.
* Ctrl-click dates to make one program with gaps. Under All sessions, use Link schedules for recurring hours and room exceptions. Ctrl-click sessions in Timeline to move or copy a block. Add milestones there and choose steady banner rows and grouped hours in printed details.
* Styles includes a logo sampler, co-host edge, symbol spacing and a separate black ink pattern. Overlap colors & legend lets you lock existing colors, apply checked suggestions and group labels.
* Export → Page layout & itineraries opens a separate preview for one or two calendar pages, a public notice, protected wording and optional linked itineraries. Download from this preview to keep those settings. Choose PNG for separate image pages in a ZIP. Check weeks remembers reviewed rows by audience and output format. Caption copies up to three reminders to the clipboard. Sharing remains manual.

## Prepare the next month on desktop

* Select a date number to pin Day. Reorder the daily events with arrows or a grip. Rows links the table to the calendar. Resume reopens the last saved review for that month.
* Planning tools → Revised organizer list accepts tab-separated ID, YYYY-MM-DD, start, title and venue. Keep the source name and row IDs stable. Choose Add or Update and review fields before applying. Exclusions and Deleted events are also in Planning tools.
* Right-click an event to copy selected details, keep private alternative dates, split a program or export an audience itinerary. In All sessions, choose Timeline or Weeks A / B. Set the audience on each parallel track and choose Everyone on shared sessions.
* Styles includes solid, tint and outline versions, small and wide samples, individual resets and a preview of similar colors. Game prominence can be set on the draft or overridden on a proof.
* Export → Monthly delivery & review compares Letter and A4, moves details into numbered notes, checks printed words and previews the weekly images. The word check looks for expected public fields and visible ink at each word position. Confirm flagged items visually.
* Save a delivery checklist by audience and format. Build & compare checks the last marked file for each selection. Review the previews before downloading the ZIP. After distribution, use Files to record only the copies actually sent.

## Desktop editing and distribution

* Use Ctrl-click for selection tools and right-click for Select similar. F4 repeats a field after a preview. Edits restores a field. Two months supports drag, review, move and duplicate.
* Open All sessions on a program to paste tab-separated rows, repeat on weekdays or weekends, or move or copy one session. Times use Buffalo local time. Check Ends next day for an overnight session. Select Highlights or use Day count, titles & printed details to adjust banners and the date strip.
* Styles opens palette sets, symbols, linked favorites and pattern controls. Approved months stay locked.
* Export includes optional low-ink PDF output, approved public map links, custom line breaks, a pixel-size preview, missing-date review and a monthly plus weekly PNG package. Files → Record separately tracks which audience received each format. Recording a copy sends nothing.
* Sports are optional. For local schedule identification the calendar includes 56 px team marks from the ESPN [NHL](https://site.api.espn.com/apis/site/v2/sports/hockey/nhl/teams?limit=50) and [NFL](https://site.api.espn.com/apis/site/v2/sports/football/nfl/teams?limit=50) directories. Logos belong to their respective owners. The export panel can switch off team logos independently.

## Publishing the desktop calendar

[Anasonix](https://anasonix.com/myCal/) serves the password-protected desktop edition. GitHub Pages serves a separate browser-local calendar and the public subscription. The Flask app is a separate legacy entry point.

For **Bluehost**, run `npm ci`, `npm test`, `npm run build` and `python scripts/package_host.py`. Extract `dist/myCal-Bluehost.zip` in the domain's document root. The ZIP contains the public `myCal/` folder only. The build keeps a small stable entry page and loads the latest interface, CSS and schedules in one bundle. PDF and image libraries load on demand. The service worker covers calendar page navigations under `/myCal/` only. It uses the network without saving calendar data or caching responses. The directory's Apache file requests no caching for the entry point, worker, bundle and subscription. The browser address stays the same between releases.

**Monthly workflow** — Choose Plan next month or Review events. Edit a row, duplicate a date or hide several selections together. Right-click on a day to add events, paste or annotate it. The Community copy preview downloads a US Letter or A4 PDF or a PNG from the same image. It excludes private events and private notes. Public images require opt-in. Use Print options for selectable text or large-print details. Drag a calendar event to another date and choose Cancel, Move or Duplicate. Dragging starts with a single date and offers a whole-series option when the range fits. Wait for Saved on Bluehost before closing the browser. The site saves each edit after you commit it and checks for other computers' changes while the editor is idle. On a month conflict, choose **Review → Compare edits** to reconcile individual fields. You can also download a copy of pending changes before opening the newer calendar. Only a deliberate update of the published source changes the shared subscription.

### Desktop tools 91–120

* Drag across unoccupied parts of dates to start a program. Hover over an event and press **F2** for its main title and hours. Press **Ctrl+K** to find commands. Alt-click a layer to isolate it temporarily. Closing a changed form offers a private draft for that month.
* Under **Multi-day layout & days**, set daily or continuous hours. Add sessions, copy a day, mark breaks, or cancel individual sessions. When a date changes, review where existing sessions will land. Ctrl-click separate entries with the same audience to group them. Right-click the combined event to restore its originals.
* In **Styles**, save favorites, apply a month rule or double-click the paintbrush to repeat it. Escape stops painting. Check for similar styles, reorder overlapping programs or assign a shared heading. Click a printed reference in the editor to jump between its banner and key.
* Use **Create correction** on an approved month. Return to the approved original at any time. Choose **Review correction** to compare and approve the saved draft. An affected approved month has its own draft and review.
* Open **Export → Proof tools & corrections** for PNG size limits, spare-cell placement, an alternative numbered layout, entry verification and linked-month packages. Each linked page needs approval. **Mark shared** records the edition after distribution, including the reference numbers for each audience. Comparing a shared page or making a correction graphic requires a marked file for that audience. Archive downloads and corrections are never sent automatically.

### Edit, check and export

Click the month name for the year overview. Click an event for the side editor or a blank day to enter a quick draft such as `6 pm Family night @Mahdi`. Ctrl-click or Shift-click for a group edit. **Review events → Edit cells** lets you type into the event table. For a multi-day event, review both dates and the inclusive day count before saving. When moving a range, check whether one occurrence or the entire event is selected. A weekly series also offers changes from a chosen date forward.

Open **Check** to review visibility, layout warnings and possible duplicate events. You can correct an item and continue down the queue. Accepted exceptions return for review when their details change.

In **Export**, choose an audience, format, paper and margins. Inspect small type and spacing, then click an event on the proof to correct it. Save recurring settings as a preset. Review each additional audience before downloading. You can package both PDF and PNG in one ZIP. The first audience supplies the primary comparison when you mark a package as shared.

**Files** holds previously downloaded exports and flags changed dates. On Bluehost this archive lives in the private owner directory, with a 64 MB limit per file. The standalone edition keeps its archive in this browser. The JSON month backup excludes archived files. Downloading or copying an image does not send it to anyone.

### Multi-day events

Set different start and end dates for a non-recurring event. For an existing event, click or right-click the banner and choose **Multi-day layout & days**. Use **One banner** for an observance, **Daily schedule** for separate times, activities and venues, or **Numbered key** to print the program below the grid. The key numbers follow the visible events on each calendar. A color template supplies a pattern that you can change independently.

Open **Day details & cancellations** to set a session’s time and venue. Blank values use the event defaults. Cancelled days stay visible. A private session hides that day’s details on the community copy while the event title and dates remain public. To hide the entire program, set the event visibility to Private. National presentation changes apply to the open month.

Drag the small handle at either end of a banner to resize it within the open month. Review the dates and click **Apply dates**, or cancel. Days that stay in the range keep their details. Use the editor’s date fields to extend across months. Drag the body of the banner to move or duplicate it. Moving the whole program keeps each session on the same relative day.

### Desktop planning and release tools

Use **Planning tools** for templates, the venue book, carry-forward, pasting, selecting multiple dates, weekday rules, undated events and right-click favorites. After selecting events in **Review events**, choose **Edit selected** to preview a bulk change. Drag toward the right edge to choose a date in the following month. In the event editor you can link a local preparation event to a main event and keep private references.

Use **Check** for missing information, possible duplicates, undated items, booking conflicts and travel gaps. The one-hour duration for an event without an end time is an estimate. Choose **National revisions** to compare linked overrides with the built-in data or import an updated national JSON file. Use the events array format in `app/static/data/usa-jamaat-calendar-2027.json` with stable IDs. The review only changes events that you accept. Select **Approve** to lock a month. An approved month still accepts a sharing record.

Use **Split proof** or the second window for a live proof. Save the header, short titles and approved Urdu translations in **Planning tools**. **Community copy** supports English, bilingual and grayscale previews with clipping and contrast warnings. **Tagged PDF** follows the visual grid with a chronological agenda. Distribute the downloaded file yourself and then choose **Mark shared**. This creates the comparison record, advances the next file number and clears the current undo history. **Changes** compares public events with that edition and supplies an editable correction note. The calendar never sends the note or file.

### Owner access on Bluehost

The public ZIP includes no account credentials. PHP runs at `/myCal/sync.php` on https://anasonix.com. A protected directory named `.mycal-vault` sits three levels above the PHP directory, outside the document root. On a fresh installation create that directory with owner-only access and put a SHA-256 hex digest of a randomly generated one-time setup code in `activation.sha256`. Keep the actual setup code offline. Never deploy this directory into the site or add it to version control. Normal upgrades update only the public ZIP and preserve the private directory.

On the original computer enter the setup code, choose a username and password and opt to copy previous local months. A successful activation consumes the setup code. Only initial provisioning can accept a four-digit PIN. Use a unique passphrase of at least 15 characters for stronger protection. Signing in requires both the username and password. Failed attempts are limited per source and per account. Use Account for password changes, sign-out or reviewing older local copies. Password changes revoke existing sessions on other computers. Choose **Account → Recovery kit**, confirm with the current password and store the eight one-time codes privately. A replacement kit invalidates the earlier set. **Forgot password?** accepts the owner name, one unused code and a new password. Recovery signs out older sessions. Sessions last up to 12 hours. The server keeps ten versions per month. Back up the private directory independently and keep backup JSON off the public web. A save request is limited to 12 MB and host limits may be lower. Private calendar data travels over HTTPS and is stored in files accessible to the hosting account. No password or saved month is part of the public subscription.

Run `python tests/test_hosted.py` with PHP CLI installed to test authenticated persistence against an isolated temporary directory. The built-in PHP test server is limited to loopback and needs an explicit MYCAL_TEST_DIR.

For manual transfers between the Pages and Anasonix sites, use **Settings → Back up all months** in the original browser, then **Settings → Import backup** at the new address. Review the months before restoring. The JSON contains private data. Keep it off the public server. It includes the latest version of each month. A manual JSON transfer excludes older versions and device preferences.

All times use America/New_York. Team switches start off. Enabling one requests its season schedule from ESPN. The browser keeps a local cache and uses `data/buffalo-games.js` as a fallback. Games without a confirmed date and time stay in the schedule notice. The public feed includes the 2027 national schedule and 2026 Buffalo classes plus no-class notices. Only national classes appear in 2027. Personal entries, sports and National Amila meetings are excluded.

The Anasonix site uses the GitHub Pages copy of `calendar.ics` for subscriptions so calendar clients can refresh without a Cloudflare browser challenge. Publish the same feed on both hosts. When updating the schedule, keep event IDs stable, update the revision in `scripts/publish-calendar.mjs`, then regenerate and check the subscription file before deployment.

```sh
node --experimental-default-type=module scripts/publish-calendar.mjs
node --experimental-default-type=module scripts/publish-calendar.mjs --check
node --experimental-default-type=module --test tests/planner.mjs
```

myCal is a local-first monthly planner. The Flask app remains in this repository, and the static GitHub Pages app (`index.html`) is now upgraded with a modular ES-module architecture for richer month documents, notes, colors, image attachments, and sharing flows.

## Static app architecture (shipping target)

```text
app/static/js/
  static-app.js
  core/
    app-init.js
    state.js
    schema.js
    migration.js
    constants.js
  storage/
    local-meta.js
    indexeddb.js
    persistence.js
  models/
    document-model.js
    event-model.js
    cell-model.js
    attachment-model.js
  features/
    events.js
    cell-editor.js
    cell-colors.js
    attachments.js
    import-export.js
    share.js
    print-export.js
    search.js
  ui/
    calendar-renderer.js
    toolbar.js
    sidepanel.js
    menus.js
    modals.js
    toasts.js
  utils/
    colors.js
    dates.js
    dom.js
    files.js
    text.js
    accessibility.js
```

## Storage model

- **IndexedDB**
  - `documents`: full month snapshots
  - `attachments`: image payloads
  - `autosaves`: bounded history for recovery
- **localStorage**
  - active month/meta flags
  - migration completion and legacy backups
  - lightweight title overrides

## Schema + migration

- Current schema: `mycal.document.v1`
- See `docs/mycal-schema.md`.
- Backward migration from legacy `mycal.static.state.v1`:
  - events preserved
  - date background styles mapped to per-cell color
  - holiday/islamic toggles and hidden metadata preserved
  - one-time backup key created before migration

## Import/export

- Export JSON: `mycal-YYYY-MM.json`
- Import JSON with schema validation and safe failure behavior
- Existing image export and print/PDF remain
- Share helpers: copy summary, WhatsApp link, email body

## Known limits (current phase)

- Rich text editor is intentionally deferred; phase-1 cell notes are plain text.
- ICS export is not yet enabled in UI (planned phase-2).
- Holiday list in static renderer currently includes major federal fixed-date holidays only.
- Image resizing/compression is basic; large images can increase export size.

## Run Flask app (unchanged)

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python run.py
```

Then open http://127.0.0.1:5000/.

## Docs

- `docs/mycal-schema.md`
- `docs/migration-notes.md`
- `docs/qa-checklist.md`
- `docs/interaction-improvements.md`
