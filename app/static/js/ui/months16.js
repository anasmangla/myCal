import { month16, label16 } from '../features/output16.js';
import { currentMonths } from '../storage/indexeddb.js';
import { catalog, readFile } from '../storage/library.js';
import { readPreference } from '../storage/cloud.js';
import { prepareSports } from '../features/sports.js';
import { windowFor } from './output-tools.js';
import { changedRelease } from './files.js';
import { booklet } from './book15.js';
import { downloadBlob } from './community.js';
import { lookText16 } from './editions16.js';
import { esc } from './planner.js';
async function bind16(parts, draft) {
  const { PDFDocument, PDFName, PDFHexString, rgb, degrees } = await import(
    'https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/+esm'
  );
  const pdf = await PDFDocument.create(),
    ctx = pdf.context,
    root = ctx.nextRef(),
    refs = parts.map(() => ctx.nextRef());
  for (const [i, item] of parts.entries()) {
    const src = await PDFDocument.load(await item.blob.arrayBuffer()),
      pages = await pdf.copyPages(src, src.getPageIndices()),
      original = src.getPages();
    for (const [j, page] of pages.entries()) {
      pdf.addPage(page);
      const links = page.node.Annots(),
        old = original[j].node.Annots();
      for (let k = 0; k < (links?.size() || 0); k++) {
        const dest = old.lookup(k).lookup(PDFName.of('Dest'));
        if (!dest?.get) continue;
        const index = original.findIndex((pg) => pg.ref === dest.get(0));
        if (index >= 0) links.lookup(k).set(PDFName.of('Dest'), ctx.obj([pages[index].ref, 'Fit']));
      }
      if (draft)
        page.drawText('DRAFT · ' + label16(item.month), {
          x: page.getWidth() * 0.15,
          y: page.getHeight() * 0.39,
          size: page.getWidth() * 0.064,
          color: rgb(0.53, 0.08, 0.19),
          opacity: 0.23,
          rotate: degrees(19),
        });
    }
    ctx.assign(
      refs[i],
      ctx.obj({
        Title: PDFHexString.fromText(label16(item.month)),
        Parent: root,
        ...(i ? { Prev: refs[i - 1] } : {}),
        ...(refs[i + 1] ? { Next: refs[i + 1] } : {}),
        Dest: [pages[0].ref, 'Fit'],
      }),
    );
  }
  ctx.assign(root, ctx.obj({ Type: 'Outlines', First: refs[0], Last: refs.at(-1), Count: refs.length }));
  pdf.catalog.set(PDFName.of('Outlines'), root);
  pdf.catalog.set(PDFName.of('PageMode'), PDFName.of('UseOutlines'));
  const data = await pdf.save(),
    loaded = await PDFDocument.load(data);
  if (!loaded.catalog.get(PDFName.of('Outlines')) || loaded.getPageCount() !== pdf.getPageCount())
    throw Error('Could not verify the combined PDF.');
  return new Blob([data], { type: 'application/pdf' });
}
export function months16(state, api, p, opts, current, render) {
  const first = p.copy.month,
    range = Array.from({ length: 12 }, (_, k) => month16(first, k)),
    dialog = windowFor(
      'Bind consecutive months · ' + p.filter,
      `<div class="book16"><div class="row16"><b>${label16(first)}</b> through <select id="through16">${range.map((m, i) => `<option value="${i}" ${i === 1 ? 'selected' : ''}>${label16(m)}</option>`).join('')}</select><label><input type="checkbox" id="review16" ${current.draft ? 'checked' : ''}> Watermarked review</label></div>
 <p>Uses the latest matching PDF for approved months when available. Otherwise uses each saved page layout. Draft months require a review copy. Open and save any missing months first.</p><div id="index16"></div><button id="bind16" disabled class="primary">Download bookmarked PDF</button><div id="log16" role="status"></div></div>`,
    );
  const q = (id) => dialog.querySelector('#' + id),
    log = q('log16'),
    index = q('index16'),
    go = q('bind16'),
    end = q('through16'),
    review = q('review16');
  let id = 0;
  async function check() {
    const token = ++id;
    go.disabled = true;
    log.textContent = 'Checking saved months…';
    try {
      const docs = await currentMonths();
      docs.set(first, state.doc);
      const records = [];
      for (const month of range.slice(0, +end.value + 1)) {
        const doc = docs.get(month),
          approved = !!doc?.settings.approved && !doc?.workingOn;
        const record = { month, doc, approved, revision: JSON.stringify(doc) };
        if (approved) {
          const files = await catalog(month);
          for (const item of files) {
            const snap = item.copies?.find((x) => x.filter === p.filter);
            if (!snap || item.copies.length !== 1 || (await changedRelease({ doc }, api, { copies: [snap] })))
              continue;
            record.snap ??= snap;
            if (item.file.endsWith('.pdf')) {
              record.file = item;
              break;
            }
          }
        }
        records.push(record);
      }
      if (!dialog.open || token !== id) return;
      index.innerHTML = records
        .map(
          (x) =>
            `<div class="row16"><b>${label16(x.month)}</b> ${!x.doc ? 'Missing' : x.approved ? 'Approved' : 'Draft'} · ${x.file ? esc(x.file.file) : x.snap ? 'Archived settings' : 'Saved layout'}</div>`,
        )
        .join('');
      go.disabled = records.some((x) => !x.doc || (!review.checked && !x.approved));
      log.textContent = go.disabled
        ? 'Resolve missing months or choose review for drafts.'
        : 'Ready to assemble.';
      go.onclick = async () => {
        go.disabled = end.disabled = review.disabled = true;
        try {
          for (const record of records) {
            const { month, doc, snap, file } = record;
            if (!dialog.open) return;
            log.textContent = 'Preparing ' + label16(month) + '…';
            if (file) {
              record.blob = await readFile(month, file);
              continue;
            }
            const saved = JSON.parse(readPreference('pages15-' + month + '-' + p.filter + '-config', '{}'));
            const settings =
              snap?.settings ||
              (month === first
                ? opts
                : saved.output16 || { ...opts, notes14: {}, wraps: {}, heights: [], compact: {} });
            const config = snap?.settings?.pages15 || (month === first ? current : saved);
            const copy = api.publicCopy(doc, false, settings.images);
            copy.proofLeagues = snap?.proofLeagues || settings.leagues || [];
            copy.gameLook = settings.gameLook;
            copy.compact = settings.compact;
            copy.showUrdu = settings.bilingual;
            copy.proofPaper = settings.paper;
            await prepareSports(month, copy.proofLeagues);
            const days = [...api.snapshot(copy, p.filter).querySelectorAll('.day-cell')].map(
              (n) => n.dataset.date,
            );
            const proof = { copy, filter: p.filter };
            const look = await lookText16(api, proof, config.future);
            const result = await render(
              { doc },
              api,
              proof,
              settings,
              { extra: [], fit: {}, ...config, kind: 'pdf', draft: false },
              days,
              look,
              () => dialog.open,
            );
            if (result.issues.size) throw Error(label16(month) + ' · ' + [...result.issues].join(' / '));
            if (
              result.notes.size &&
              !confirm(label16(month) + ' · ' + [...result.notes].join(' / ') + '\nContinue?')
            )
              throw Error('Review the page layout before binding.');
            record.blob = await booklet(result.grid, result.extra, settings.paper);
          }
          const blob = await bind16(records, review.checked),
            now = await currentMonths();
          now.set(first, state.doc);
          if (records.some((x) => JSON.stringify(now.get(x.month)) !== x.revision))
            throw Error('A calendar changed. Reopen the binder.');
          if (!dialog.open) return;
          downloadBlob(
            blob,
            (review.checked ? 'DRAFT-' : '') + 'myCal-' + first + '-to-' + records.at(-1).month + '.pdf',
          );
          log.textContent = 'Downloaded ' + records.length + ' bookmarked months.';
        } catch (err) {
          log.textContent = err.message;
        } finally {
          go.disabled = end.disabled = review.disabled = false;
        }
      };
    } catch (err) {
      log.textContent = err.message;
    }
  }
  end.onchange = review.onchange = check;
  check();
}
