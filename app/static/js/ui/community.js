import { el, esc, panel, close } from './planner.js';
import { shortDate, makeSchedule } from '../features/schedule.js';

export async function captureSheet(node, scale = 3) {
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
    const canvas = await html2canvas(sheet, {
      backgroundColor: '#fff',
      scale,
      useCORS: true,
      logging: false,
      windowWidth: 1300,
      windowHeight: 1000,
    });
    const blob = await new Promise((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(Error('Export failed'))), 'image/png'),
    );
    return { blob, clipped };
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
      c.visibility !== 'private' && c.attachments?.some((id) => doc.attachments[id]?.visibility !== 'private'),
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
      <button id="printCopy"><i class="bi bi-printer"></i> Print options</button>
    </div>
    <div class="releaseLine"><span><i class="bi bi-shield-check"></i> Private items excluded</span>
      ${images ? '<label><input type="checkbox" id="copyImages"> Include public images</label>' : ''}
      <button id="reviewCopy">${pending ? pending + ' times TBA · ' : ''}${tentative ? tentative + ' to check · ' : ''}Review events</button>
      <button id="zoomCopy" disabled><i class="bi bi-zoom-in"></i> Enlarge</button></div>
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
  let serial = 0,
    objectURL,
    blob;
  const busy = (flag) => {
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
    busy(true);
    issue.hidden = true;
    img.hidden = true;
    release();
    status.textContent = 'Preparing the community copy…';
    try {
      const clean = publicCopy(doc, false, !!opt?.checked);
      const longNotes = Object.entries(clean.cells)
        .filter(([day, c]) => (c.plainText || '').length > (day.startsWith(date) ? 80 : 180))
        .map(([day]) => day);
      const result = await captureSheet(api.snapshot(clean));
      if (job !== serial || !frame.isConnected) return;
      const warnings = [...new Set([...longNotes, ...result.clipped])].filter(Boolean);
      if (warnings.length) {
        issue.textContent =
          'Check ' +
          warnings.map(shortDate).join(', ') +
          '. Text may be shortened or crowded. Shorten the entry or choose large print in Print options.';
        issue.hidden = false;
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
      if (opt) opt.disabled = false;
      status.textContent = 'Preview unavailable. Try Print options to save a PDF, or retry without images.';
    }
  };
  if (opt) opt.onchange = refresh;
  zoom.onclick = () => {
    const big = frame.classList.toggle('zoom');
    zoom.innerHTML = big ? '<i class="bi bi-zoom-out"></i> Fit page' : '<i class="bi bi-zoom-in"></i> Enlarge';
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
    downloadBlob(blob, 'myCal-' + date + '.png');
    status.textContent = 'PNG prepared · ' + date;
  };
  pdf.onclick = async () => {
    busy(true);
    status.textContent = 'Preparing your PDF…';
    try {
      const file = await pdfFromImage(blob);
      if (frame.isConnected && dialog.open) {
        downloadBlob(file, 'myCal-' + date + '.pdf');
        status.textContent = 'PDF prepared · ' + date + ' · US Letter, landscape';
      }
    } catch {
      status.textContent = 'Could not create the file. Use Print options and choose Save as PDF.';
    } finally {
      busy(false);
    }
  };
  refresh();
}
