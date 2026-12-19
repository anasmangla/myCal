import { flushed } from '../storage/persistence.js';
import { waitForServer } from '../storage/cloud.js';
import { currentMonths } from '../storage/indexeddb.js';
import { catalog, storeFile } from '../storage/library.js';
import { makeSchedule } from '../features/schedule.js';
import { series } from '../features/planning.js';
import { prepareSports } from '../features/sports.js';
import { bundle } from '../features/package.js';
import { captureSheet, downloadBlob, pdfFromImage } from './community.js';
import { el, esc } from './planner.js';
import { scaled, verify, verifyFile } from './verification.js';
import { releaseSnapshot } from './files.js';

const key = (x) => x.key.split('~')[0];
const linked = (d, ids) => {
  const old = (d.settings.shared?.rows || []).some((r) => ids.has(key(r)));
  if (old) return true;
  return series(makeSchedule({ ...d, proofLeagues: [] })).some((i) =>
    ids.has(i.event.info?.origin || i.seriesKey),
  );
};
export async function related(state, api, opts, proof, windowFor, canvasOf) {
  await flushed();
  await waitForServer();
  const d = state.doc,
    docs = await currentMonths(),
    ids = new Set([...(d.settings.shared?.rows || []), ...proof.snap.rows].map(key));
  for (const i of series(makeSchedule(d))) if (i.program) ids.add(i.event.info?.origin || i.seriesKey);
  const matches = [d];
  for (const [m, other] of docs) {
    if (m === d.month) continue;
    if (
      linked(other, ids) ||
      (other.correction && linked(other.correction, ids)) ||
      other.events.some((e) => e.startDate.slice(0, 7) <= d.month && e.endDate.slice(0, 7) >= d.month)
    )
      matches.push(other);
  }
  const queue = [];
  for (const [i, doc] of matches.entries()) {
    const shared = doc.settings.shared;
    const file = shared?.fileId && (await catalog(doc.month)).find((f) => f.id === shared.fileId);
    const copies = file?.copies || [];
    if (!i || !copies.length || !copies.some((c) => c.filter === proof.filter))
      queue.push({
        doc,
        filter: proof.filter,
        options: { ...opts, heights: i ? [] : opts.heights, compact: i ? {} : opts.compact },
      });
    for (const c of copies)
      if (i || c.filter !== proof.filter)
        queue.push({
          doc,
          filter: c.filter,
          options: { ...opts, ...c.settings, leagues: c.proofLeagues || [], compact: c.settings.compact },
        });
  }
  const dialog = windowFor(
    'Review linked months',
    `<p>Each checked page needs approval. The ZIP includes a PDF and PNG for each page. Copies are also saved to each month’s Files. Mark them shared after distribution.</p>
 <div id="linkedList">${queue.map(({ doc, filter }) => `<label class="sortBand"><input type="checkbox" ${doc.workingOn || doc.correction ? 'disabled' : 'checked'}> ${esc(doc.title)} · ${esc(filter)} · ${esc(doc.settings.shared?.name || 'No shared edition')} ${doc.workingOn || doc.correction ? ' · Approve pending correction first' : ''}</label>`).join('')}</div>
 <div class="compareButtons"><strong id="relatedStatus">${matches.length === 1 ? 'No other saved month shares a program.' : matches.length + ' calendar months'}</strong><button id="reviewNext" class="primary">Review selected pages</button></div><div id="relatedPage"></div>`,
  );
  const next = el('reviewNext'),
    status = el('relatedStatus'),
    page = el('relatedPage'),
    picks = [...dialog.querySelectorAll('#linkedList input')];
  let selected,
    index = -1;
  const files = new Map();
  next.onclick = async () => {
    next.disabled = true;
    try {
      if (!selected) {
        const choices = queue.filter((_, i) => picks[i].checked);
        if (!choices.length) return;
        selected = choices;
        for (const c of picks) c.disabled = true;
      }
      if (index >= 0 && index < selected.length) {
        const item = selected[index];
        item.approved = true;
      }
      if (index + 1 < selected.length) {
        const item = selected[index + 1],
          { doc, filter, options: o } = item;
        status.textContent = 'Preparing ' + doc.title + ' · ' + filter + '…';
        await prepareSports(doc.month, o.leagues || []);
        const copy = api.publicCopy(doc, false, o.images);
        Object.assign(copy, {
          proofLeagues: o.leagues,
          showUrdu: o.bilingual,
          proofPaper: o.paper,
          compact: o.compact,
        });
        if (o.bilingual && series(makeSchedule(copy, filter)).some((i) => !i.event.info?.urdu))
          throw Error('Approve the missing translations for ' + doc.title + ' first.');
        const result = await captureSheet(api.snapshot(copy, filter), 3, o.gray, o);
        if (!dialog.open) return;
        const issues = verify(copy, filter, result);
        if (issues.length) throw Error(issues.join(' / '));
        const resized = await scaled(result, o.cap);
        const image = await canvasOf(resized.blob);
        image.style.cssText = 'width:100%;max-height:65vh;object-fit:contain';
        page.replaceChildren(image);
        const pdfPage=o.lowInk?await captureSheet(api.snapshot(copy,filter),3,o.gray,{...o,inkPage:true}):result;
        item.full = pdfPage.blob;item.links=pdfPage.links;
        item.png = resized.blob;
        item.snap = await releaseSnapshot(
          copy,
          filter,
          { ...o, format: 'pair', filter, batch: [] },
          api.layout(),
        );
        index++;
        status.textContent =
          doc.title +
          ' · ' +
          filter +
          ' · ' +
          (index + 1) +
          ' of ' +
          selected.length +
          (result.clipped.length ? ' · Check fit ' + result.clipped.join(', ') : '') +
          ' ' +
          resized.warning;
        next.textContent = index + 1 === selected.length ? 'Approve & prepare ZIP' : 'Approve & next';
        return;
      }
      status.textContent = 'Checking and archiving approved pages…';
      const latest = await currentMonths();
      for (const item of selected) {
        if (!item.approved || latest.get(item.doc.month)?.updatedAt !== item.doc.updatedAt)
          throw Error('This month changed. Review the pages again.');
      }
      if (!files.size)
        for (const [i, item] of selected.entries()) {
          const { doc, full, png, options: o } = item,
            month = doc.month;
          const name =
            'Buffalo-' + month + '-r' + String((doc.settings.shared?.number || 0) + 1).padStart(2, '0');
          const pdf = await pdfFromImage(full, o.paper,item.links);
          await verifyFile(pdf, 'pdf', full);
          await verifyFile(png, 'png', png);
          const prefix = name + '-' + (i + 1) + '-' + item.filter.replace(/[^a-zA-Z0-9]+/g, '-');
          const pack = files.get(month) || { name, parts: [], copies: [] };
          pack.parts.push({ name: prefix + '.pdf', blob: pdf }, { name: prefix + '.png', blob: png });
          pack.copies.push(item.snap);
          files.set(month, pack);
        }
      for (const [month, pack] of files)
        if (!pack.saved) {
          await storeFile(month, await bundle(pack.parts), {
            file: pack.name + '.zip',
            name: pack.name,
            copies: pack.copies,
          });
          pack.saved = true;
        }
      downloadBlob(
        await bundle([...files.values()].flatMap((p) => p.parts)),
        'Buffalo-' + d.month + '-linked.zip',
      );
      dialog.close();
    } catch (e) {
      status.textContent = e.message;
      files.clear();
    } finally {
      next.disabled = false;
    }
  };
}
