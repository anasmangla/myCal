import {addLinks} from './print-geometry.js';
import { longDate, makeSchedule } from '../features/schedule.js';
import { publicList } from '../features/planning.js';

// A visual first page followed by structured, date-ordered text.
export async function taggedEdition(blob, doc, filter, layout,links=[]) {
  const lib = await import('https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/+esm');
  const { PDFDocument, PDFName, PDFNumber, PDFHexString, PDFOperator, StandardFonts, rgb } = lib;
  const pdf = await PDFDocument.create(),
    ctx = pdf.context;
  const name = (s) => PDFName.of(s),
    str = (s) => PDFHexString.fromText(s),
    op = (n, ...args) => PDFOperator.of(n, args);
  const regular = await pdf.embedFont(StandardFonts.Helvetica),
    bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  pdf.setTitle(doc.title);
  pdf.setLanguage('en-US');
  const root = ctx.obj({ Type: 'StructTreeRoot' }),
    rootRef = ctx.register(root),
    elements = [],
    parents = [];
  pdf.catalog.set(name('StructTreeRoot'), rootRef);
  pdf.catalog.set(name('MarkInfo'), ctx.obj({ Marked: true }));
  pdf.catalog.set(name('ViewerPreferences'), ctx.obj({ DisplayDocTitle: true }));
  let page, refs, y;
  function newPage(size = [612, 792]) {
    page = pdf.addPage(size);
    const index = parents.length / 2;
    page.node.set(name('StructParents'), PDFNumber.of(index));
    page.node.set(name('Tabs'), name('S'));
    refs = [];
    parents.push(index, refs);
    y = 742;
  }
  function begin(tag, text, rtl = false) {
    const id = refs.length,
      properties = { MCID: id },
      tree = { Type: 'StructElem', S: tag, P: rootRef, Pg: page.ref, K: id };
    if (tag === 'Figure') tree.Alt = str(text);
    else if (rtl) tree.Lang = str('ur-PK');
    if (tag !== 'Figure') properties.ActualText = str(text);
    const ref = ctx.register(ctx.obj(tree));
    elements.push(ref);
    refs.push(ref);
    page.pushOperators(op('BDC', name(tag), ctx.obj(properties)));
  }
  const end = () => page.pushOperators(op('EMC'));
  const [width,height]=doc.proofPaper==='A4'?[841.89,595.28]:[792,612];
  newPage([width,height]);
  const image = await pdf.embedPng(await blob.arrayBuffer());
  begin('Figure', doc.title + '. Monthly grid. The complete event list follows in date order.');
  page.drawImage(image, { x: 0, y: 0, width, height });addLinks(pdf,page,links,lib.PDFString);
  end();
  newPage();
  const ink = rgb(0.08, 0.18, 0.26),
    accent = rgb(0.02, 0.34, 0.31);
  const letters = new Set(regular.getCharacterSet());
  const plain = (s) => Array.from(s, (c) => (letters.has(c.codePointAt(0)) ? c : '?')).join('');
  async function paragraph(text, tag = 'P', size = 12, rtl = false) {
    text = String(text || '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!text) return;
    const face = tag === 'P' ? regular : bold;
    const canvas = document.createElement('canvas'),
      g = canvas.getContext('2d');
    const configure = () => {
      g.font = '' + size * 3 + 'px "Segoe UI", sans-serif';
      g.direction = rtl ? 'rtl' : 'ltr';
      g.textAlign = rtl ? 'right' : 'left';
      g.fillStyle = '#142f41';
    };
    configure();
    const width = (s) =>
      rtl || plain(s) !== s ? g.measureText(s).width / 3 : face.widthOfTextAtSize(s, size);
    const lines = [];
    let row = '';
    for (const word of text.split(' ')) {
      if (row && width(row + ' ' + word) > 510) {
        lines.push(row);
        row = '';
      }
      if (row) row += ' ';
      for (const ch of word) {
        if (row && width(row + ch) > 510) {
          lines.push(row);
          row = '';
        }
        row += ch;
      }
    }
    if (row) lines.push(row);
    if (tag === 'H2') {
      if (y < 112) newPage();
      y -= 8;
    }
    for (const line of lines) {
      const leading = rtl ? size + 14 : size + 5;
      if (y < 45 + leading) newPage();
      begin(tag, line, rtl);
      if (plain(line) === line && !rtl)
        page.drawText(line, { x: 50, y, font: face, size, color: tag === 'P' ? ink : accent });
      else {
        // Keep script shaping from the browser, plus selectable Unicode in ActualText.
        canvas.width = 1536;
        canvas.height = leading * 3;
        configure();
        g.fillText(line, rtl ? 1530 : 0, size * 3 + 3, 1530);
        const img = await pdf.embedPng(canvas.toDataURL());
        page.drawText(plain(line), {
          x: 50,
          y,
          font: face,
          size: Math.min(size, 505 / Math.max(1, face.widthOfTextAtSize(plain(line), 1))),
          opacity: 0,
        });
        page.drawImage(img, { x: 50, y: y + size + 1 - leading, width: 512, height: leading });
      }
      end();
      y -= leading;
    }
    y -= 4;
  }
  await paragraph(doc.title, 'H1', 21);
  await paragraph(
    [layout.name, filter === 'All' ? 'All audiences' : filter, 'Buffalo · Eastern time', layout.contact]
      .filter(Boolean)
      .join(' · '),
  );
  const events = publicList(doc, filter);
  const labels = new Map(
    Object.values(makeSchedule(doc, filter))
      .flat()
      .map((it) => [it.event.info?.origin || it.seriesKey, it.urdu]),
  );
  const days = [
    ...new Set([
      ...events.map((r) => r.day),
      ...Object.keys(doc.cells).filter((d) => doc.cells[d].plainText?.trim()),
    ]),
  ].sort();
  for (const day of days) {
    await paragraph(longDate(day), 'H2', 15);
    for (const r of events.filter((r) => r.day === day)) {
      await paragraph([r.cancelled ? 'Cancelled' : '', r.when, r.title, r.place].filter(Boolean).join(' · '));
      if (doc.showUrdu && labels.get(r.key.split('~')[0])) await paragraph(labels.get(r.key.split('~')[0]), 'P', 14, true);
    }
    await paragraph(doc.cells[day]?.plainText);
  }
  root.set(name('K'), ctx.obj(elements));
  root.set(name('ParentTree'), ctx.register(ctx.obj({ Nums: parents })));
  root.set(name('ParentTreeNextKey'), PDFNumber.of(parents.length / 2));
  return new Blob([await pdf.save()], { type: 'application/pdf' });
}
