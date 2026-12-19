import { itineraryRows } from './itinerary14.js';
import { currentMonths } from '../storage/indexeddb.js';
import { esc } from './planner.js';
import { encode } from './verification.js';
import { addLinks } from './print-geometry.js';
import { shortDate } from '../features/schedule.js';
export async function appendix(state, api, p, programs, start, paper, mono) {
  if (!programs.length) return [];
  const [{ default: render }, months] = await Promise.all([
    import('https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/+esm'),
    currentMonths(),
  ]);
  const root = document.createElement('div'),
    all = [];
  root.style.cssText = 'position:fixed;top:0;left:-10000px;width:800px;pointer-events:none';
  document.body.append(root);
  try {
    await document.fonts.ready;
    for (const it of programs) {
      const rows = itineraryRows(state, api, it, months, p.filter),
        e = it.event;
      if (!rows.some((r) => r[2] !== 'Planned break' || r[1]))
        throw Error('No public sessions for ' + e.title);
      function page() {
        const n = document.createElement('article');
        n.className = 'handout14';
        if (paper === 'A4') n.style.height = '1082px';
        n.innerHTML = `<small>PROGRAM ITINERARY · ${esc(p.filter)} · Buffalo time</small><h2>${esc(e.title)}</h2><p>${e.startDate} – ${e.endDate}</p><footer></footer>`;
        root.append(n);
        all.push({ key: it.seriesKey, n });
        return n;
      }
      let n = page();
      for (const [day, time, title, where, off] of rows) {
        const row = document.createElement('div');
        row.innerHTML = `<b>${esc(shortDate(day))}</b><span>${esc(time)}</span><span>${off ? '<strong>Cancelled · </strong>' : ''}${esc(title)}<small>${esc([where, e.info?.room].filter(Boolean).join(' · '))}</small></span>`;
        row.dataset.day=day;n.append(row);
        if (n.scrollHeight > n.clientHeight) {
          n = page();
          n.append(row);
        }
        if (n.scrollHeight > n.clientHeight || n.scrollWidth > n.clientWidth)
          throw Error('Shorten the session on ' + day);
      }
    }
    const pages = [];
    for (const [i, { n, key }] of all.entries()) {
      n.querySelector('footer').textContent =
        '← Return to calendar      ·      ' + (start + i + 1) + ' / ' + (start + all.length);
      if (mono) n.querySelectorAll('*').forEach((b) => (b.style.color = '#171717'));
      const c = await render(n, { scale: 2, backgroundColor: '#fff', logging: false });
      pages.push({ blob: await encode(c),key,lines16:[...n.querySelectorAll('[data-day]')].map(r=>({day:r.dataset.day,text:r.innerText})) });
    }
    return pages;
  } finally {
    root.remove();
  }
}
export async function booklet(grid, extra, paper) {
  const { PDFDocument, PDFString } = await import('https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/+esm');
  const doc = await PDFDocument.create(),
    dims = paper === 'A4' ? [841.89, 595.28] : [792, 612],
    pages = [];
  for (const { blob, links, key } of [...grid, ...extra]) {
    const page = doc.addPage(key ? [...dims].reverse() : dims);
    const image = await doc.embedPng(await blob.arrayBuffer());
    page.drawImage(image, { x: 0, y: 0, ...page.getSize() });
    pages.push(page);
    if (links?.length) addLinks(doc, page, links, PDFString);
  }
  function link(i, j, { x, y, w, h }) {
    const page = pages[i],
      { width, height } = page.getSize();
    const ref = doc.context.obj({
      Type: 'Annot',
      Subtype: 'Link',
      Rect: [x * width, (1 - y - h) * height, (x + w) * width, (1 - y) * height],
      Border: [0, 0, 0],
      Dest: [pages[j].ref, 'Fit'],
    });
    page.node.addAnnot(doc.context.register(ref));
  }
  for (const [i, g] of grid.entries())
    for (const box of g.areas15) {
      const j = extra.findIndex((t) => t.key === box.key);
      if (j >= 0) link(i, grid.length + j, box);
    }
  for (const [i, a] of extra.entries()) {
    const back = grid.findIndex((g) => g.areas15.some((t) => t.key === a.key));
    link(grid.length + i, Math.max(0, back), { x: 0.39, y: 0.927, w: 0.6, h: 0.07 });
  }
  const bytes = await doc.save();
  if ((await PDFDocument.load(bytes)).getPageCount() !== pages.length)
    throw Error('Page count changed during export.');
  return new Blob([bytes], { type: 'application/pdf' });
}
