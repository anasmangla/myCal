import { taggedEdition } from './tagged.js';
import { series } from '../features/planning.js';
import { el, esc, panel, close } from './planner.js';
import { shortDate, makeSchedule } from '../features/schedule.js';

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
    '.event-chip,.weekband,.day-number,.cell-note-preview,.cancelTag,.stamp,.legend span,.urdu',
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
export async function captureSheet(node, scale = 3, gray = false) {
  // Render at letter size regardless of the screen width or preview zoom.
  const holder = document.createElement('div');
  holder.style.cssText =
    'position:fixed;left:-12000px;top:0;width:1056px;height:816px;background:white;pointer-events:none';
  const sheet = node.cloneNode(true);
  sheet.style.cssText +=
    ';width:1056px;height:816px;max-width:none;margin:0;box-shadow:none;transform:none;zoom:1';
  for (const img of sheet.querySelectorAll('img')) img.loading = 'eager';
  holder.append(sheet);
  document.body.append(holder);
  try {
    const { default: html2canvas } = await import('https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/+esm');
    await document.fonts.ready;
    await Promise.all([...sheet.querySelectorAll('img')].map((img) => img.decode()));
    const clipped = [...sheet.querySelectorAll('.day-cell')]
      .filter(
        (c) =>
          c.scrollHeight > c.clientHeight + 3 ||
          [...c.querySelectorAll('.event-chip,.cell-note-preview,.cell-image-strip')].some(
            (e) => e.scrollHeight > e.clientHeight + 2,
          ),
      )
      .map((c) => c.dataset.date);
    for (const band of sheet.querySelectorAll('.weekband')) {
      if (band.scrollWidth > band.clientWidth + 2 || band.scrollHeight > band.clientHeight + 3) {
        const day = band.dataset.key?.split('@').pop();
        if (/^\d{4}-\d\d-\d\d$/.test(day)) clipped.push(day);
      }
    }
    const checks = proofChecks(sheet);
    let canvas = await html2canvas(sheet, {
      backgroundColor: '#fff',
      scale,
      useCORS: true,
      logging: false,
      windowWidth: 1300,
      windowHeight: 1000,
    });
    if (gray) {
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
    return { blob, clipped, ...checks };
  } finally {
    holder.remove();
  }
}
async function pdfFromImage(blob) {
  const { PDFDocument } = await import('https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/+esm');
  const file = await PDFDocument.create();
  const image = await file.embedPng(await blob.arrayBuffer());
  const page = file.addPage([792, 612]);
  page.drawImage(image, { x: 0, y: 0, width: 792, height: 612 });
  return new Blob([await file.save()], { type: 'application/pdf' });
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
export function communityPreview(state, api, publicCopy) {
  const { doc, filter } = state;
  const date = doc.month;
  const images = Object.values(doc.cells).some(
    (c) =>
      c.visibility !== 'private' &&
      c.attachments?.some((id) => doc.attachments[id]?.visibility !== 'private'),
  );
  const rows = makeSchedule(publicCopy(doc, false, false), filter);
  const events = Object.values(rows).flat();
  const count = (items) => new Set(items.map((x) => x.seriesKey)).size;
  const pending = count(events.filter((x) => x.when === 'Time to be announced'));
  const tentative = count(events.filter((x) => x.isTentative || x.review));
  panel(
    'Community copy',
    `<div class="releaseBar">
      <div><strong>${esc(doc.title)}</strong><small>${count(events)} events · ${esc(filter === 'All' ? 'All audiences' : filter)} · Eastern time</small></div>
      <button class="primary" id="downloadPDF" disabled><i class="bi bi-file-earmark-pdf"></i> Download PDF</button>
      <button id="downloadPNG" disabled><i class="bi bi-image"></i> Download PNG</button>
      <button id="taggedPDF" title="Calendar grid plus a tagged, selectable agenda" disabled><i class="bi bi-universal-access"></i> Tagged PDF</button>
      <button id="printCopy"><i class="bi bi-printer"></i> Print options</button>
    </div>
    <div class="releaseLine"><span><i class="bi bi-shield-check"></i> Private items excluded</span>
      ${images ? '<label><input type="checkbox" id="copyImages"> Include public images</label>' : ''}
      <button id="reviewCopy">${pending ? pending + ' times TBA · ' : ''}${tentative ? tentative + ' to check · ' : ''}Review events</button>
      <button id="zoomCopy" disabled><i class="bi bi-zoom-in"></i> Enlarge</button></div>
    <div class="releaseLine editionLine"><strong>${esc(api.edition())}</strong>
    <label><input type="checkbox" id="bilingual"> English + Urdu</label>
    <label><input type="checkbox" id="mono"> Grayscale</label>
    <button id="printLabels">Print titles & Urdu</button>
    <button id="editionDiff">Changes</button><button id="markShared" disabled title="Download first, then record this edition after distribution">Mark shared</button></div>
    <div id="exportIssue" role="alert" hidden></div>
    <div id="filePreview"><img alt="Community calendar preview" id="outgoingImage" hidden></div>
    <div id="fileStatus" role="status">Preparing the community copy…</div>`,
    true,
  );
  const frame = el('filePreview'),
    img = el('outgoingImage'),
    status = el('fileStatus'),
    dialog = el('plannerDialog'),
    issue = el('exportIssue');
  const pdf = el('downloadPDF'),
    png = el('downloadPNG'),
    zoom = el('zoomCopy'),
    opt = el('copyImages');
  const tag = el('taggedPDF'),
    mark = el('markShared'),
    urdu = el('bilingual'),
    gray = el('mono');
  let exported = false,
    copy;
  el('printLabels').onclick = api.tools.translations;
  el('editionDiff').onclick = api.differences;
  mark.onclick = async () => {
    busy(true);
    try {
      if (await api.shared({ bilingual: urdu.checked, gray: gray.checked, images: !!opt?.checked })) {
        close();
        api.notice('Shared edition recorded');
        return;
      }
    } catch (e) {
      status.textContent = 'Check the save status. ' + e.message;
    }
    busy(false);
  };
  let serial = 0,
    objectURL,
    blob;
  const busy = (flag) => {
    mark.disabled = flag || !exported;
    urdu.disabled = gray.disabled = tag.disabled = flag;
    pdf.disabled = flag;
    png.disabled = flag;
    zoom.disabled = flag;
    if (opt) opt.disabled = flag;
  };
  const release = () => {
    if (objectURL) URL.revokeObjectURL(objectURL);
    objectURL = null;
  };
  // A previous panel may have queued a close event on this shared dialog.
  // Cancel only the preview that actually closed or was replaced.
  const dispose = () => {
    if (dialog.open && frame.isConnected) return;
    dialog.removeEventListener('close', dispose);
    serial++;
    release();
  };
  dialog.addEventListener('close', dispose);
  const refresh = async () => {
    const job = ++serial;
    exported = false;
    issue.textContent = '';
    busy(true);
    issue.hidden = true;
    img.hidden = true;
    release();
    status.textContent = 'Preparing the community copy…';
    try {
      const clean = publicCopy(doc, false, !!opt?.checked);
      copy = clean;
      clean.showUrdu = urdu.checked;
      if (urdu.checked) {
        const missing = series(makeSchedule(clean, filter)).filter((it) => !it.event.info?.urdu);
        if (missing.length) {
          issue.textContent =
            'Missing approved Urdu for ' +
            missing.length +
            (missing.length === 1 ? ' event · ' : ' events, including ') +
            missing
              .slice(0, 3)
              .map((it) => it.event.title)
              .join(' · ') +
            '.';
          issue.hidden = false;
          urdu.disabled = false;
          status.textContent =
            'Choose Print titles & Urdu to add translations or clear English + Urdu for an English copy.';
          return;
        }
      }
      const longNotes = Object.entries(clean.cells)
        .filter(([day, c]) => (c.plainText || '').length > (day.startsWith(date) ? 80 : 180))
        .map(([day]) => day);
      const result = await captureSheet(api.snapshot(clean), 3, gray.checked);
      if (job !== serial || !frame.isConnected) return;
      const warnings = [...new Set([...longNotes, ...result.clipped])].filter(Boolean);
      if (warnings.length) {
        issue.textContent =
          'Check ' +
          warnings.map(shortDate).join(', ') +
          '. Text may be shortened or crowded. Shorten the entry or choose large print in Print options.';
        issue.hidden = false;
      }
      if (result.low.length) {
        issue.hidden = false;
        issue.textContent +=
          ' Check label contrast · ' +
          result.low.slice(0, 4).join(' / ') +
          (result.low.length > 4 ? ' and ' + (result.low.length - 4) + ' more.' : '.');
      }
      blob = result.blob;
      objectURL = URL.createObjectURL(blob);
      img.src = objectURL;
      await img.decode();
      if (job !== serial) return;
      img.hidden = false;
      busy(false);
      status.textContent =
        'One landscape page · ' +
        img.naturalWidth +
        ' × ' +
        img.naturalHeight +
        ' pixels · Send the file to share this exact copy.';
    } catch (e) {
      console.error(e);
      urdu.disabled = gray.disabled = false;
      if (opt) opt.disabled = false;
      status.textContent = 'Preview unavailable. Try Print options to save a PDF, or retry without images.';
    }
  };
  urdu.onchange = gray.onchange = refresh;
  if (opt) opt.onchange = refresh;
  zoom.onclick = () => {
    const big = frame.classList.toggle('zoom');
    zoom.innerHTML = big
      ? '<i class="bi bi-zoom-out"></i> Fit page'
      : '<i class="bi bi-zoom-in"></i> Enlarge';
  };
  el('printCopy').onclick = () => {
    const withImages = !!opt?.checked;
    close();
    el('printBtn').click();
    if (withImages) el('images')?.click();
  };
  el('reviewCopy').onclick = () => {
    close();
    el('reviewBtn').click();
  };
  png.onclick = () => {
    downloadBlob(blob, api.edition() + '.png');
    exported = true;
    mark.disabled = false;
    status.textContent = 'PNG prepared · ' + date;
  };
  tag.onclick = pdf.onclick = async (ev) => {
    const tagged = ev.currentTarget === tag;
    busy(true);
    status.textContent = 'Preparing your PDF…';
    try {
      const file = tagged ? await taggedEdition(blob, copy, filter, api.layout()) : await pdfFromImage(blob);
      if (frame.isConnected && dialog.open) {
        downloadBlob(file, api.edition() + (tagged ? '-tagged' : '') + '.pdf');
        exported = true;
        status.textContent = tagged
          ? 'Tagged PDF prepared · Grid and selectable agenda'
          : 'PDF prepared · ' + date + ' · US Letter, landscape';
      }
    } catch {
      status.textContent = 'Could not create the file. Use Print options and choose Save as PDF.';
    } finally {
      busy(false);
    }
  };
  refresh();
}
