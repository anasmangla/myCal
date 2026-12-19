import {hosted} from '../storage/cloud.js';
import { panel, el, esc, close } from './planner.js';
import { currentMonths, historyFor, importMonths } from '../storage/indexeddb.js';
import { downloadText } from '../utils/dom.js';
import { flushed } from '../storage/persistence.js';
import { exportDocumentJson, parseImportJson } from '../features/import-export.js';
import { weekdayWarning } from '../features/schedule.js';
import { makeEmptyDocument } from '../core/schema.js';
import { normalizeEvent } from '../models/event-model.js';
import { retireLocalClasses } from '../data/tahir-academy-2026-2027.js';
import { flash } from './toasts.js';

const stats = (doc) =>
  `${doc.events.length} events · ${Object.values(doc.cells).filter((c) => c.plainText).length} notes · ${Object.keys(doc.attachments || {}).length} images`;
const identity = (e) => [e.startDate, e.endDate, e.title.trim().toLowerCase(), e.startTime || ''].join('|');
const uniqueKey = (e) => String(e.id);
const validDate = (day) =>
  /^\d{4}-\d\d-\d\d$/.test(day) && new Date(day + 'T00:00Z').toISOString().startsWith(day);
function sanitize(doc) {
  if (!/^[1-9]\d{3}-(0[1-9]|1[012])$/.test(doc.month)) throw Error('Invalid month');
  const base = makeEmptyDocument({
    month: doc.month,
    docId: crypto.randomUUID(),
    title: doc.title || doc.month,
  });
  doc.settings = {
    ...base.settings,
    ...doc.settings,
    hiddenMeta: { ...base.settings.hiddenMeta, ...doc.settings?.hiddenMeta },
  };
  retireLocalClasses(doc);
  doc.attachments ||= {};
  doc.events = doc.events.map((e) => {
    if (
      typeof e.title !== 'string' ||
      !e.title.trim() ||
      !validDate(e.startDate) ||
      !validDate(e.endDate) ||
      e.startDate > e.endDate ||
      e.startDate.slice(0, 7) > doc.month ||
      e.endDate.slice(0, 7) < doc.month ||
      Date.parse(e.endDate) - Date.parse(e.startDate) > 3660 * 86400000
    )
      throw Error('Check event title and dates for ' + e.title);
    for (const val of [e.startTime, e.endTime])
      if (val && !/^([01]\d|2[0-3]):[0-5]\d$/.test(val)) throw Error('Check time for ' + e.title);
    return { ...normalizeEvent({ ...e, id: String(e.id || crypto.randomUUID()) }), weekdayText: e.weekdayText };
  });
  for (const [key, c] of Object.entries(doc.cells)) {
    if (
      !validDate(key) ||
      !c ||
      (c.plainText && typeof c.plainText !== 'string') ||
      (c.attachments && !Array.isArray(c.attachments))
    )
      throw Error('Invalid cell');
    c.attachments ||= [];
  }
  for (const a of Object.values(doc.attachments))
    if (!/^data:image\/(png|jpeg|webp|gif);base64,/i.test(a.thumbnailDataUrl)) throw Error('Invalid image');
  return doc;
}
function preview(doc) {
  return `<p>${esc(doc.title)} · ${stats(doc)}</p><div class="snapshot">${doc.events.map((e) => `<div>${esc(e.startDate)} · ${esc(e.title)} ${esc(e.location)}</div>`).join('')}
    ${Object.entries(doc.cells)
      .filter(([, c]) => c.plainText)
      .map(([d, c]) => `<div>${esc(d)} · ${esc(c.plainText)}</div>`)
      .join('')}
    ${Object.values(doc.attachments || {})
      .map((a) => `<img width="58" alt="Saved image" src="${esc(a.thumbnailDataUrl)}">`)
      .join('')}</div>`;
}
function combine(old, doc) {
  const result = structuredClone(old);
  const seen = new Set(result.events.map(identity)),
    ids = new Set(result.events.map(uniqueKey));
  for (const e of doc.events) {
    if (ids.has(uniqueKey(e)) || seen.has(identity(e))) continue;
    result.events.push(e);
    seen.add(identity(e));
    ids.add(uniqueKey(e));
  }
  for (const [key, cell] of Object.entries(doc.cells)) {
    const existing = result.cells[key];
    if (!existing) result.cells[key] = cell;
    else {
      existing.plainText = [...new Set([existing.plainText, cell.plainText].filter(Boolean))].join('\n');
      existing.attachments = [...new Set([...(existing.attachments || []), ...cell.attachments])];
      if (cell.visibility === 'private') existing.visibility = 'private';
    }
  }
  result.attachments = { ...doc.attachments, ...result.attachments };
  result.unscheduled.push(...doc.unscheduled.filter((e) => !result.unscheduled.some((x) => x.id === e.id)));
  return result;
}
export function bindRecovery(state, api) {
  const format = 'mycal.months.v1';
  el('exportAllBtn').onclick = async () => {
    try {
      await flushed();
      const documents = [...(await currentMonths()).values()].sort((a, b) => a.month.localeCompare(b.month));
      documents.forEach(retireLocalClasses);
      downloadText('mycal-all-months.json', JSON.stringify({ format, active: state.doc.month, documents }));
    } catch {
      flash('Could not back up your months. Check that your changes are saved.', 'danger');
    }
  };
  async function reviewArchive(archive) {
    if (!Array.isArray(archive.documents) || !archive.documents.length) throw Error('Empty backup');
    const docs = archive.documents.map((doc) => sanitize(parseImportJson(JSON.stringify(doc))));
    const months = new Set(docs.map((doc) => doc.month));
    if (months.size !== docs.length) throw Error('Duplicate months in this backup');
    const issues = docs.flatMap((doc) => doc.events.map(weekdayWarning).filter(Boolean));
    if (issues.length) throw Error(issues.join(' / '));
    await flushed();
    const existing = await currentMonths();
    const conflicts = docs.filter((doc) => existing.has(doc.month)).map((doc) => doc.month);
    panel(
      'Review all months',
      `<p>${docs.length} saved months · Includes private entries and images. ${hosted?'Restoring sends these months to your private calendar on Bluehost.':'This file stays on your device.'}</p>
      <div class="snapshot">${docs.map((doc) => `<div><strong>${esc(doc.month)}</strong> · ${stats(doc)}</div>`).join('')}</div>
      <p>${conflicts.length ? 'Replaces saved versions for ' + esc(conflicts.join(', ')) + '. You can recover each previous version in Settings.' : 'All months are new.'} Other months stay unchanged.</p>
      <div class="panelActions"><button class="primary" id="confirmAll">Restore all months</button><button id="cancelImport">Cancel</button></div>`,
    );
    el('cancelImport').onclick = close;
    el('confirmAll').onclick = async (ev) => {
      const button = ev.currentTarget;
      button.disabled = true;
      try {
        await flushed();
        await importMonths(docs);
        close();
        await api.go(months.has(archive.active) ? archive.active : docs[0].month);
        flash('Restored ' + docs.length + ' months.');
      } catch {
        button.disabled = false;
        flash('Import failed. Check your available storage.', 'danger');
      }
    };
  }
  api.reviewArchive=reviewArchive;
  el('historyBtn').onclick = async () => {
    await flushed();
    let docs;
    try{docs=await historyFor(state.doc.month)}catch(e){flash(e.message,'danger');return}
    panel(
      'Recovery · ' + state.doc.month,
      `<p>Select a saved version to preview it. Your current version stays in history.</p>
      ${docs.map((r) => `<button class="version"><strong>${esc(new Date(r.updatedAt).toLocaleString('en-US', { timeZone: 'America/New_York', timeZoneName: 'short' }))}</strong><small>${esc(r.reason)} · ${stats(r.snapshot)}</small></button>`).join('')}`,
    );
    document.querySelectorAll('.version').forEach(
      (b, i) =>
        (b.onclick = () => {
          const doc = docs[i].snapshot;
          retireLocalClasses(doc);
          panel(
            'Preview saved version',
            preview(doc) +
              '<p>Linked ranges will update in each affected month.</p><button class="primary" id="restoreCopy">Restore as a copy</button>',
          );
          el('restoreCopy').onclick = () => api.replace(doc, 'recovery');
        }),
    );
  };
  el('clearStorageBtn').onclick = () => {
    const doc = state.doc;
    panel(
      'Reset ' + doc.month + '?',
      `<p>${stats(doc)}</p><p>This clears this month’s personal entries, notes, images, hidden items and appearance. Public schedules and ranges shared with other months stay. Save a full backup first.</p>
      <div class="panelActions"><button id="backupFirst">Download backup</button><button id="cancelReset">Cancel</button><button class="text-danger" id="confirmReset">Reset ${esc(doc.month)}</button></div>`,
    );
    el('backupFirst').onclick = () => exportDocumentJson(doc);
    el('cancelReset').onclick = close;
    el('confirmReset').onclick = () => {
      const next = api.empty(doc.month);
      next.events = doc.events.filter((e) => e.startDate.slice(0, 7) !== e.endDate.slice(0, 7));
      api.seed(next);
      api.replace(next, 'reset');
    };
  };
  el('importBtn').onclick = () => el('importJsonInput').click();
  el('importJsonInput').onchange = async (ev) => {
    const input = ev.target;
    try {
      const file = input.files[0];
      if (!file) return;
      const raw = await file.text();
      const archive = JSON.parse(raw);
      if (archive.format === format) {
        await reviewArchive(archive);
        return;
      }
      const incoming = sanitize(parseImportJson(raw));
      await flushed();
      const target = (await currentMonths()).get(incoming.month) || api.empty(incoming.month);
      const seen = new Set(target.events.map(identity)),
        ids = new Set(target.events.map(uniqueKey));
      const repeats = incoming.events.filter((e) => {
        const hit = seen.has(identity(e)) || ids.has(uniqueKey(e));
        seen.add(identity(e));
        ids.add(uniqueKey(e));
        return hit;
      });
      const issues = incoming.events.map(weekdayWarning).filter(Boolean);
      panel(
        'Review import',
        `<p>Open month · ${esc(state.doc.month)} · ${stats(state.doc)}</p>
        <p>Destination · ${esc(incoming.month)} · ${stats(target)}</p>
        <h3>Incoming backup</h3>${preview(incoming)}
        <p>${repeats.length} duplicate(s)${repeats.length ? ' · ' + esc(repeats.map((e) => e.title).join(', ')) : ''}</p>
        ${issues.length ? `<p class="notice">${esc(issues.join(' / '))}</p><label><input id="acceptDates" type="checkbox"> Use numeric dates and correct weekdays</label>` : ''}
        <p>Merge keeps existing duplicates. Replace uses the incoming month. Changes to shared ranges carry across months. Both keep a recovery copy.</p>
        <div class="panelActions"><button class="primary" id="merge">Merge</button><button id="replace">Replace</button><button id="cancelImport">Cancel</button></div>`,
      );
      el('cancelImport').onclick = close;
      for (const op of ['merge', 'replace']) {
        const button = el(op);
        button.disabled = !!issues.length;
        el('acceptDates')?.addEventListener('change', (e) => (button.disabled = !e.target.checked));
        button.onclick = () => {
          for (const e of incoming.events) if (weekdayWarning(e)) delete e.weekdayText;
          incoming.events = incoming.events.filter(
            (e, i, a) => a.findIndex((other) => identity(other) === identity(e) || other.id === e.id) === i,
          );
          api.replace(op === 'merge' ? combine(target, incoming) : incoming, op);
        };
      }
    } catch (err) {
      flash('Could not import backup. ' + err.message, 'danger');
    } finally {
      input.value = '';
    }
  };
}
