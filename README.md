# myCal

## Publishing the static planner

GitHub Pages serves the repository's static planner. The Flask app is a separate legacy entry point.

For **Bluehost**, run `npm ci`, `npm test`, `npm run build` and `python scripts/package_host.py`. Extract `dist/myCal-Bluehost.zip` in the domain's document root. The ZIP contains the public `myCal/` folder only. The build keeps a small stable entry page and loads the latest interface, CSS and schedules in one bundle. PDF and image libraries load on demand. The service worker covers calendar page navigations under `/myCal/` only. It uses the network without saving calendar data or caching responses. The directory's Apache file requests no caching for the entry point, worker, bundle and subscription. The browser address stays the same between releases.

**Monthly workflow** — Choose Plan next month or Review events. Edit a row, duplicate a date or hide several selections together. Right-click on a day to add events, paste or annotate it. The Community copy preview downloads a US Letter PDF or a PNG from the same image. It excludes private events and private notes. Public images require opt-in. Use Print options for selectable text or large-print details. Edits stay in this browser. Only a deliberate update of the published source changes the shared subscription.

Use **Export → Back up all months** in the original browser, then **Settings → Import backup** at the new address. Review the months before restoring. The JSON contains private data. Keep it off the public server. It includes the latest version of each month. Older recovery versions and device preferences stay in the original browser.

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
