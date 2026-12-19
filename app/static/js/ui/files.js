import { today } from '../features/schedule.js';
import { parts, ledgerFor, updateLedger, markParts, showLedger } from './distribution.js';
import { numberKeys } from '../features/program.js';
import { esc, panel, el, close } from './planner.js';
import { catalog, readFile, storeFile } from '../storage/library.js';
import { downloadBlob } from './community.js';
import { makeSchedule, shortDate } from '../features/schedule.js';
import { publicList, ordered } from '../features/planning.js';
import { hosted } from '../storage/cloud.js';
import { bindExport } from './export-desk.js';
const hash = async (data) =>
  Array.from(
    new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(data)))),
  )
    .map((n) => n.toString(16).padStart(2, '0'))
    .join('');
export async function releaseSnapshot(doc, filter, settings, brand) {
  const rows = publicList(doc, filter),
    days = {};
  const schedule = makeSchedule(doc, filter),
    references = numberKeys(schedule, doc.settings.shared?.references?.[filter]);
  for (const it of ordered(schedule)) {
    const e = it.event;
    (days[it.occurrenceDate] ??= []).push([
      it.seriesKey,
      it.displayText,
      it.gridText,
      it.urdu,
      it.when,
      e.title,
      e.location,
      it.cancelled,
      e.color,
      ...(it.paint ? [it.paint] : []),
      e.audience,
      ...(it.program ? [it.program, it.keyNumber, it.detail] : []),...(it.milestone15?[it.milestone15]:[]),...[it.phase16,it.accent16,it.windows16,it.event.info?.also16?.length?it.event.info.also16:null].filter(Boolean),
    ]);
  }
  for (const [day, c] of Object.entries(doc.cells)) {
    const attachments = c.attachments?.map((id) => doc.attachments[id]);
    (days[day] ??= []).push([c.plainText, c.richTextHtml, c.backgroundColor, c.textColor, attachments]);
  }
  const dates = Object.fromEntries(
    await Promise.all(Object.entries(days).map(async ([d, v]) => [d, await hash(v)])),
  );
  const { removed14,frozenRules,shared, reviews, acceptedChecks, presentation, hiddenMeta, ...style } = doc.settings;
  const { format, batch, filter: audience, ...visual } = settings;
  const layout = await hash([doc.title, style, brand, visual, hiddenMeta?.holidays, hiddenMeta?.islamic]);
  return { references, filter, rows, dates, layout, proofLeagues: doc.proofLeagues, settings };
}
export async function changedRelease(state, api, file) {
  const changed = new Set();
  let appearance = false;
  for (const original of file.copies) {
    const doc = api.publicCopy(state.doc, false, original.settings.images);
    doc.gameLook=original.settings.gameLook;doc.compact = original.settings.compact;
    doc.proofLeagues = original.proofLeagues;
    doc.showUrdu = original.settings.bilingual;
    const current = await releaseSnapshot(doc, original.filter, original.settings, api.layout());
    for (const day of new Set([...Object.keys(original.dates), ...Object.keys(current.dates)])) {
      if (original.dates[day] !== current.dates[day]) changed.add(day);
    }
    if (original.layout !== current.layout) appearance = true;
  }
  return [
    changed.size ? 'Changed dates · ' + [...changed].sort().map(shortDate).join(', ') : '',
    appearance ? 'Layout or calendar settings changed' : '',
  ]
    .filter(Boolean)
    .join(' · ');
}
export function bindFiles(state, api) {
  bindExport(state, api);
  const marked = (file) =>
    state.doc.settings.shared?.fileId === file.id ||
    state.doc.settings.shared?.previousFiles?.includes(file.id);
  api.saveRelease = async (blob, file, copies, name) => {
    const month = state.doc.month;
    const meta = await storeFile(month, blob, { file, copies, name });
    downloadBlob(blob, file);
    return meta;
  };
  api.markFile = async (file, subset, day = today()) => {
    if (!subset && marked(file)) {
      alert('Already recorded as shared.');
      return false;
    }
    const old = state.doc.settings.shared;
    const selections = subset || parts(file),
      copies = [...new Set(selections.map((s) => s.copy))];
    const ledger = ledgerFor(old, await catalog(state.doc.month));
    const changes = await changedRelease(state, api, { copies });
    if (
      (changes || file.name !== api.edition()) &&
      !confirm(
        (changes || 'A newer edition has already been recorded.') +
          '\nRecord the older file exactly as sent? Choose Cancel to create a fresh copy.',
      )
    )
      return false;
    const { filter, rows, proofLeagues, settings } = copies[0];
    const previousFiles = [
      ...new Set([...(old?.previousFiles || []), old?.fileId].filter((id) => id && id !== file.id)),
    ];
    return api.shared({
      name: file.name,
      fileId: file.id,
      previousFiles,
      rows,
      filter,
      proofLeagues,
      ...settings,
      distribution: updateLedger(ledger, file, selections, day),
      references: {
        ...old?.references,
        ...Object.fromEntries(
          copies.map((c) => [c.filter, c.references || old?.references?.[c.filter] || {}]),
        ),
      },
      audiences: copies.map((c) => c.filter),
    });
  };
  api.openArchive = async () => {
    const month = state.doc.month;
    panel(
      'Files · ' + month,
      `<p>Private monthly archive · ${hosted ? 'Bluehost' : 'This browser'}. Reopen an exact download or record the copy you sent. Use Record separately when you only sent part of a package.</p><div id="distribution13"></div><div id="fileRows">Loading…</div><p role="alert" id="fileError"></p>`,
      true,
    );
    const box = el('fileRows');
    try {
      const files = await catalog(month);
      if (!box.isConnected) return;
      const ledger = ledgerFor(state.doc.settings.shared, files);
      showLedger(el('distribution13'), ledger, files, (f) => changedRelease(state, api, f), api).catch(
        (e) => {
          if (box.isConnected) el('fileError').textContent = e.message;
        },
      );
      box.innerHTML =
        files
          .map(
            (f, i) =>
              `<div class="studioLine savedFile"><div><strong>${esc(f.file)}</strong><small>${esc(new Date(f.created).toLocaleString('en-US', { timeZone: 'America/New_York', dateStyle: 'medium', timeStyle: 'short' }))} Eastern · ${esc(f.copies.map((c) => c.filter).join(', '))} · ${Math.ceil(f.size / 1024)} KB</small><small class="fileWarning" id="stale${i}"></small></div><div class="panelActions"><button id="fetch${i}">Download</button><button id="refresh${i}">Regenerate</button><button id="parts${i}">Record separately</button>${marked(f) ? (parts(f).every((x) => ledger[x.key]?.fileId === f.id) ? '<b>Shared</b>' : '<b>Recorded</b>') : `<button id="record${i}">Mark shared</button>`}</div></div>`,
          )
          .join('') || '<p class="studioEmpty">No downloads yet. Choose Export to create a copy.</p>';
      const handler = (id, fn) => {
        if (el(id))
          el(id).onclick = async (e) => {
            const b = e.currentTarget;
            b.disabled = true;
            try {
              await fn();
            } catch (err) {
              if (el('fileError')) el('fileError').textContent = err.message;
            } finally {
              b.disabled = false;
            }
          };
      };
      for (const [i, f] of files.entries()) {
        handler('parts' + i, () => markParts(f, ledger, api));
        handler('fetch' + i, async () => downloadBlob(await readFile(month, f), f.file));
        handler('record' + i, async () => {
          if (await api.markFile(f)) {
            close();
            api.notice('Recorded the archived copy as shared');
          }
        });
        handler('refresh' + i, () =>
          api.exportDesk({
            ...f.copies[0].settings,
            filter: f.copies[0].filter,
            batch: f.copies.slice(1).map((c) => c.filter),
          }),
        );
        if (!marked(f))
          changedRelease(state, api, f)
            .then((message) => {
              if (box.isConnected) el('stale' + i).textContent = message || 'Matches this month';
            })
            .catch(() => {});
      }
    } catch (err) {
      box.textContent = err.message;
    }
  };
  el('fileArchive').onclick = api.openArchive;
  api.warnOld = async (month, proof) => {
    try {
      const latest = (await catalog(month)).find((f) => !marked(f));
      if (!latest || !proof.isConnected || month !== state.doc.month) return;
      const msg = await changedRelease(state, api, latest);
      if (msg && proof.isConnected) {
        proof.textContent = msg + '. Make a fresh copy or open Files to record an older download.';
        proof.hidden = false;
      }
    } catch {
      if (proof.isConnected) {
        proof.textContent = 'Archive unavailable. Check your connection before downloading.';
        proof.hidden = false;
      }
    }
  };
}
