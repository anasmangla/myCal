import {format16,enlarge16} from './editions16.js';
import {placeNotice,navAreas} from './pages15.js';
import {wordBoxes} from './proof14.js';
import {lowInk} from './palettes.js';
import {preparePrint,mapRects,addLinks} from './print-geometry.js';
import {inventory,placeKey} from './verification.js';
import {fitBands} from './program-view.js';
function proofChecks(sheet) {
  const rects = {},
    low = new Set(),
    bounds = sheet.getBoundingClientRect();
  const pct = (v, n) => (v * 100) / n + '%';
  for (const cell of sheet.querySelectorAll('.day-cell')) {
    const box = cell.getBoundingClientRect();
    rects[cell.dataset.date] = {
      left: pct(box.left - bounds.left, bounds.width),
      top: pct(box.top - bounds.top, bounds.height),
      width: pct(box.width, bounds.width),
      height: pct(box.height, bounds.height),
    };
  }
  const parse = (s) => (s.match(/[0-9.]+/g) || []).map(Number);
  const blend = (c, b) => b.map((v, i) => v + ((c[i] ?? v) - v) * (c[3] ?? 1));
  const lum = (color) =>
    color.reduce((sum, v, i) => {
      v /= 255;
      return sum + [0.2126, 0.7152, 0.0722][i] * (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    }, 0);
  for (const label of sheet.querySelectorAll(
    '.event-chip,.weekband,.observance13,.keyTitle,.keyItem,.day-number,.cell-note-preview,.cancelTag,.stamp,.legend span,.urdu',
  )) {
    if (!label.textContent.trim()) continue;
    let bg = [255, 255, 255],
      layers = [];
    for (let n = label; n && n !== sheet.parentElement; n = n.parentElement)
      layers.push(parse(getComputedStyle(n).backgroundColor));
    for (const layer of layers.reverse()) bg = blend(layer, bg);
    const style = getComputedStyle(label),
      a = lum(bg),
      b = lum(blend(parse(style.color), bg));
    if ((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) < 4.5)
      low.add(label.textContent.trim().slice(0, 44));
  }
  return { rects, low: [...low] };
}
function sheetHolder(node, options) {
  const width = options.paper === 'A4' ? 1123 : 1056,
    height = options.weekDays?(options.weekHeight||475):options.paper === 'A4' ? 794 : 816;
  // Render at letter size regardless of the screen width or preview zoom.
  const holder = document.createElement('div');
  holder.style.cssText =
    'position:fixed;left:-12000px;top:0;width:1056px;height:816px;background:white;pointer-events:none';
  const sheet = node.cloneNode(true);
  sheet.style.cssText +=
    ';width:1056px;height:816px;max-width:none;margin:0;box-shadow:none;transform:none;zoom:1';
  for (const img of sheet.querySelectorAll('img')) img.loading = 'eager';
  sheet.style.width = width + 'px';
  sheet.style.height = height + 'px';
  holder.style.width = width + 'px';
  holder.style.height = height + 'px';
  const grid = sheet.querySelector('.month-grid');
  grid.classList.remove('focusWeek');preparePrint(sheet,options);format16(sheet,options);if(options.inkPage)lowInk(sheet);
  if (options.heights?.length === grid.querySelectorAll('.day-cell').length / 7)
    grid.style.gridTemplateRows = options.heights.map((n) => 'minmax(0,' + n + 'fr)').join(' ');
  holder.append(sheet);
  document.body.append(holder);
  fitBands(grid, !!options.heights?.length);
  return { holder, sheet };
}
function layoutMetrics(sheet, options) {
  const clipped = new Set(),
    lowText = [],
    outside = [],
    targets = [],
    weeks = [],
    bounds = sheet.getBoundingClientRect();
  const position = (n) => {
    const r = n.getBoundingClientRect();
    return {
      x: (100 * (r.left - bounds.left)) / bounds.width,
      y: (100 * (r.top - bounds.top)) / bounds.height,
      w: (100 * r.width) / bounds.width,
      h: (100 * r.height) / bounds.height,
    };
  };
  const limit = Number(options.limit || 7),
    margin = (Number(options.margin || 0) * 96) / 25.4;
  let min = Infinity;
  const cells = [...sheet.querySelectorAll('.day-cell')];
  for (const [i, c] of cells.entries()) {
    if (i % 7 === 0) weeks.push(position(c));
    if (
      c.scrollHeight > c.clientHeight + 3 ||
      c.querySelector('.event-list')?.scrollHeight > c.querySelector('.event-list')?.clientHeight + 3
    )
      clipped.add(c.dataset.date);
  }
  for (const n of sheet.querySelectorAll(
    '.event-chip,.weekband,.observance13,.keyTitle,.keyItem,.footnote14,.cell-note-preview,.sheet-logo,.calendar-title-editor h2,.branchName,.branchContact,.legend,.stamp,.cell-image-strip',
  )) {
    const b = n.getBoundingClientRect();
    if (!b.width || !b.height) continue;
    const day = n.closest('.day-cell')?.dataset.date || n.dataset.from;
    const label = (n.innerText || n.alt || 'Image').trim().slice(0, 56);
    const rect = position(n),
      key = n.dataset.key;
    if (key) {
      const pt = parseFloat(getComputedStyle(n).fontSize) * 0.75;
      min = Math.min(pt, min);
      if (pt + 0.01 < limit) lowText.push({ label, day, pt });
      targets.push({ ...rect, key, day, label,fullText:n.innerText||'', tiny: pt + 0.01 < limit });
    }
    if(day&&b.bottom>bounds.bottom+1)clipped.add(day);
    if(n.classList.contains('programBand')&&day){
      const cell=cells.find(c=>c.dataset.date===day);
      if(cell&&b.bottom>cell.getBoundingClientRect().bottom+1)clipped.add(day);
    }
    if (day && (n.scrollHeight > n.clientHeight + 3 || n.scrollWidth > n.clientWidth + 3)) clipped.add(day);
    if (
      margin &&
      (b.left < bounds.left + margin ||
        b.right > bounds.right - margin ||
        b.top < bounds.top + margin ||
        b.bottom > bounds.bottom - margin)
    )
      outside.push({ ...rect, label });
  }
  return {
    links:mapRects(sheet,options),clipped: [...clipped].filter(Boolean),
    lowText,
    outside,
    targets,
    weeks,
    min: Number.isFinite(min) ? min : 0,
  };
}
export function measureProof(node) {
  const { holder, sheet } = sheetHolder(node, {});
  try {
    return layoutMetrics(sheet, {});
  } finally {
    holder.remove();
  }
}
export async function captureSheet(node, scale = 3, gray = false, options = {}) {
  const { holder, sheet } = sheetHolder(node, {...options,gray});
  try {
    const { default: html2canvas } = await import('https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/+esm');
    await document.fonts.ready;
    await Promise.all([...sheet.querySelectorAll('img')].map((img) => img.decode()));
    fitBands(sheet.querySelector('.month-grid'),!!options.heights?.length);
    const placement15=[enlarge16(sheet,options),placeNotice(sheet,options)].filter(Boolean).join(' · ');
    placeKey(sheet,options);
    if(sheet.querySelector(':scope > :is(.below16,.footer15,.next16)')){
      const rows=[...sheet.children].filter(n=>getComputedStyle(n).display!=='none'&&!['absolute','fixed'].includes(getComputedStyle(n).position));
      sheet.style.setProperty('grid-template-rows',rows.map(n=>n.matches('.month-grid')?'minmax(0,1fr)':n.matches('.sheet-header')?'61px':n.matches('.weekday-row')?'29px':n.matches('.legend')?'25px':'auto').join(' '),'important');
      fitBands(sheet.querySelector('.month-grid'),!!options.heights?.length)
    }
    const checks = {placement15,areas15:navAreas(sheet), inventory:inventory(sheet),...proofChecks(sheet), ...layoutMetrics(sheet, options) };
    if(options.wordCheck14){
     checks.words=wordBoxes(sheet);
     for(const n of sheet.querySelectorAll('.event-chip,.weekband,.keyTitle,.keyItem,.footnote14,.observance13'))
      for(const t of [n,...n.querySelectorAll('*')]){t.style.setProperty('color','transparent','important');t.style.setProperty('text-shadow','none','important')}
    }
    let canvas = await html2canvas(sheet, {
      backgroundColor: '#fff',
      scale,
      useCORS: true,
      logging: false,
      windowWidth: 1300,
      windowHeight: 1000,
    });
    if (gray||options.inkPage) {
      const mono = document.createElement('canvas');
      mono.width = canvas.width;
      mono.height = canvas.height;
      const ctx = mono.getContext('2d');
      ctx.filter = 'grayscale(1)';
      ctx.drawImage(canvas, 0, 0);
      canvas = mono;
    }
    const blob = await new Promise((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(Error('Export failed'))), 'image/png'),
    );
    return { blob, ...checks };
  } finally {
    holder.remove();
  }
}
export async function pdfFromImage(blob, paper,links=[]) {
  const { PDFDocument, PDFString } = await import('https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/+esm');
  const file = await PDFDocument.create();
  const image = await file.embedPng(await blob.arrayBuffer());
  const [width, height] = paper === 'A4' ? [841.89, 595.28] : [792, 612];
  const page = file.addPage([width, height]);
  page.drawImage(image, { x: 0, y: 0, width, height });
  addLinks(file,page,links,PDFString);return new Blob([await file.save()], { type: 'application/pdf' });
}
export function downloadBlob(blob, name) {
  const a = document.createElement('a');
  const url = URL.createObjectURL(blob);
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 45000);
}
export function communityPreview(state, api) {
  api.exportDesk();
}
