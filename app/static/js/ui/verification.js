import {showSession} from '../features/program-tools.js';
import { fitBands } from './program-view.js';
import { makeSchedule, shortDate } from '../features/schedule.js';

export function placeKey(sheet, options) {
  const key = sheet.querySelector('.programKey'),
    grid = sheet.querySelector('.month-grid');
  if (!options.corner || !key||key.querySelector('.footnote14')) return;
  const cells = [...grid.querySelectorAll('.day-cell')];
  const runs = [];
  let block;
  for (const [i, c] of cells.entries()) {
    if (i % 7 === 0) block = null;
    if (
      c.dataset.inMonth !== 'false' ||
      c.dataset.occupied ||
      c.querySelector('img,.cell-note-preview:not(:empty)')
    ) {
      block = null;
      continue;
    }
    if (!block) {
      block = { i, n: 0 };
      runs.push(block);
    }
    block.n++;
  }
  if (!runs.length) return;
  grid.append(key);
  key.classList.add('inCorner');
  fitBands(grid, !!options.heights?.length);
  for (const { i, n } of runs.sort((a, b) => b.n - a.n)) {
    const row = 1 + Math.floor(i / 7);
    key.style.gridArea = `${row} / ${(i % 7) + 1} / ${row + 1} / span ${n}`;
    if (key.scrollHeight + 10 < cells[i].clientHeight && key.scrollWidth <= key.clientWidth + 1) return;
  }
  key.style.gridArea = '';
  key.classList.remove('inCorner');
  grid.after(key);
  fitBands(grid, !!options.heights?.length);
}
export function inventory(sheet) {
  const visible = (n) => n.offsetWidth && n.offsetHeight;
  const get = (sel) => [...sheet.querySelectorAll(sel)].filter(visible);
  return {
    bands: get('.programBand,.observance13').map((n) => ({
      ...n.dataset,
      h: n.offsetHeight,
      cancelled: !!n.querySelector('.cancelTag'),
      number: n.querySelector('.jumpRef')?.textContent.trim(),
    })),
    singles: get('.event-chip').map((n) => ({ key: n.dataset.key, text: n.innerText })),
    keys: get('.keyRow').map((n) => ({
      ref: n.dataset.ref,
      number: n.querySelector('.keyNumber')?.textContent,
      key: n.querySelector('.keyTitle')?.dataset.key,
      text: n.innerText,
    })),
    corner: !!sheet.querySelector('.inCorner'),
    height: sheet.querySelector('.programKey')?.offsetHeight || 0,
    weekSpace: [...sheet.querySelectorAll('.day-cell')].reduce((a, n, i) => {
      const j = Math.floor(i / 7);
      a[j] = Math.max(a[j] || 0, parseFloat(n.style.getPropertyValue('--barGap')) || 0);
      return a;
    }, []),
  };
}
export function verify(copy, filter, result) {
  const inv = result.inventory,
    issues = new Set(),
    rows = makeSchedule(copy, filter),
    all = Object.values(rows).flat();
  for (const it of all) {
    const { occurrenceDate: day, seriesKey: id, occurrenceKey: key, keyNumber: ref } = it;
    const bar = inv.bands.find((b) => b.series === id && b.from <= day && b.to >= day);
    const chip = inv.singles.find((x) => x.key === key);
    const record =
      ref &&
      inv.keys.find(
        (x) =>
          +x.ref === ref &&
          +x.number === ref &&
          all.some((t) => t.occurrenceKey === x.key && t.seriesKey === id),
      );
    const label = shortDate(day) + ' · ' + it.event.title;
    if (it.program ? !bar : !chip)
      issues.add((it.program ? 'Missing banner · ' : 'Missing entry · ') + label);
    if (ref && (!record || bar?.number !== '#' + ref)) issues.add('Check #' + ref + ' · ' + it.event.title);
    if (
      it.program && showSession(it) &&
      it.detail &&
      !it.session.hidden &&
      !it.event.info?.cancelled &&
      !chip
    )
      issues.add('Missing schedule · ' + label);
    if (
      (it.cancelled || it.sessions?.some((s) => s.cancelled)) &&
      !(bar?.cancelled || /Cancelled/i.test(chip?.text) || (record && /Cancelled/i.test(record.text)))
    )
      issues.add('Check cancellation · ' + label);
  }
  for (const row of inv.keys)
    if (!inv.bands.some((b) => b.ref === row.ref)) issues.add('Unmatched key #' + row.ref);
  return [...issues];
}
export const encode = (canvas) =>
  new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(Error('Image encoding failed.'))), 'image/png'),
  );
export async function scaled(result, cap) {
  const limit = (Number(cap) || 0) * 1000000;
  let blob = result.blob;
  const image = await createImageBitmap(blob),
    canvas = document.createElement('canvas');
  let width = image.width,
    height = image.height;
  if (limit && blob.size > limit) {
    for (let i = 0; i < 10 && blob.size > limit; i++) {
      width = Math.max(500, Math.floor(width * Math.min(0.94, Math.sqrt(limit / blob.size) * 0.95)));
      height = Math.round((width * image.height) / image.width);
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(image, 0, 0, width, height);
      blob = await encode(canvas);
      if (width === 500) break;
    }
  }
  const px = (result.min * 4 * width) / image.width;
  image.close();
  return {
    blob,
    summary:
      width +
      ' × ' +
      height +
      ' px · ' +
      (blob.size / 1e6).toFixed(2) +
      ' MB' +
      (px ? ' · smallest event text ' + px.toFixed(1) + ' px' : ''),
    warning:
      limit && blob.size > limit
        ? 'Target not reached. Choose a larger limit.'
        : px > 0 && px < 11
          ? 'Text may be hard to read. Choose a larger image.'
          : '',
  };
}
export async function pdfImage(blob,index=0,opened) {
  const { PDFDocument, PDFName } = await import('https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/+esm');
  const pdf = opened||await PDFDocument.load(await blob.arrayBuffer()),
    page = pdf.getPages()[index];
  const images = page.node.Resources().lookup(PDFName.of('XObject'));
  const img = images.lookup(images.keys()[0]);
  const number = (k) => img.dict.lookup(PDFName.of(k)).asNumber();
  const w = number('Width'),
    h = number('Height');
  if (!w || !h || w * h > 24000000) throw Error('Unexpected PDF image size.');
  const buffer = await new Response(
    new Blob([img.getContents()]).stream().pipeThrough(new DecompressionStream('deflate')),
  ).arrayBuffer();
  const bytes = new Uint8Array(buffer);
  if (bytes.length !== w * h * 3) throw Error('This page does not contain a standard calendar image.');
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d'),
    data = ctx.createImageData(w, h);
  for (let i = 0, j = 0; i < bytes.length; i += 3, j += 4) {
    data.data[j] = bytes[i];
    data.data[j + 1] = bytes[i + 1];
    data.data[j + 2] = bytes[i + 2];
    data.data[j + 3] = 255;
  }
  ctx.putImageData(data, 0, 0);
  return canvas;
}
export async function verifyFile(blob, kind, original,index=0,opened) {
  const proof = await createImageBitmap(original);
  try {
    if (kind === 'png') {
      const img = await createImageBitmap(blob);
      const valid = img.width === proof.width && img.height === proof.height;
      img.close();
      if (!valid) throw Error('PNG dimensions changed.');
    } else {
      const sheet = await pdfImage(blob,index,opened);
      if (sheet.width !== proof.width || sheet.height !== proof.height)
        throw Error('Unexpected PDF page dimensions.');
      const a = sheet.getContext('2d'),
        rgb = a.getImageData(0, 0, sheet.width, sheet.height).data;
      a.drawImage(proof, 0, 0);
      const ref = a.getImageData(0, 0, sheet.width, sheet.height).data;
      for (let i = 0; i < rgb.length; i++)
        if (rgb[i] !== ref[i]) throw Error('PDF differs from the verified proof. Export again.');
    }
  } finally {
    proof.close();
  }
}
