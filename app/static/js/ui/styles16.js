import { el, esc, panel, close } from './planner.js';
import { styleKey } from '../features/style15.js';
import { patterns, programFor } from '../features/program.js';
import { shortDate } from '../features/schedule.js';
import { swatch, styleOf } from './swatch.js';
import { downloadBlob } from './community.js';
export function legend16(state, api) {
  const grid = el('calendarSheet'),
    items = Object.values(state.rows).flat();
  for (const n of grid.querySelectorAll('.styleLegend [data-match16]')) {
    const list = items.filter(
      (x) => styleKey(styleOf(x)) === n.dataset.match16 && (x.paint?.name || x.event.info?.program?.styled),
    );
    const ids = new Set(list.map((x) => x.seriesKey)),
      keys = new Set(list.map((x) => x.occurrenceKey));
    const matches = [...grid.querySelectorAll('[data-key],[data-series]')].filter(
      (x) => keys.has(x.dataset.key) || ids.has(x.dataset.series),
    );
    const mark = (active) => matches.forEach((b) => b.classList.toggle('trace16', active));
    n.tabIndex = 0;
    n.setAttribute('role', 'button');
    n.title = 'Show matching events';
    n.onmouseenter = n.onfocus = () => mark(true);
    n.onmouseleave = n.onblur = () => mark(false);
    n.onkeydown = (ev) => {
      if (ev.key === 'Enter' || ev.key === ' ') {
        ev.preventDefault();
        n.click();
      }
    };
    n.onclick = () => {
      mark(false);
      const records = [...ids].map((k) => list.filter((x) => x.seriesKey === k));
      panel(
        'Legend · ' + n.textContent,
        records
          .map(
            (row, i) =>
              `<div class="row16"><div class="fill16"><b>${esc(row[0].event.title)}</b><small>${row.map((x) => shortDate(x.occurrenceDate)).join(', ')}</small></div><button data-reset16="${i}">Remove style</button></div>`,
          )
          .join(''),
      );
      document.querySelectorAll('[data-reset16]').forEach(
        (b) =>
          (b.onclick = () => {
            if (!api.editable()) return;
            const it = records[+b.dataset.reset16][0];
            if (!confirm('Remove this legend style from all dates of ' + it.event.title + '?')) return;
            const patch = { paint: { name: '', color: '#405267', pattern: 'solid', treatment: 'tint' } };
            if (it.program) patch.program = { ...programFor(it.event), styled: false, pattern: 'solid' };
            api.desk.eventInfo(it, patch);
            close();
            api.save('event-style');
          }),
      );
    };
  }
}
export function patternLabels16(state, api) {
  const prefs = state.doc.settings.meanings16 || {};
  panel(
    'Pattern meanings · ' + state.doc.month,
    `<p>Describe changes for this month. Only patterns in use appear in the printed key.</p><div class="row16">${patterns
      .slice(1)
      .map((k) => `<label>${k}<input data-meaning16="${k}" maxlength="40" value="${esc(prefs[k])}"></label>`)
      .join('')}</div><button class="primary" id="meaningsSave16">Save meanings</button>`,
  );
  el('meaningsSave16').onclick = () => {
    if (!api.editable()) return;
    state.doc.settings.meanings16 = Object.fromEntries(
      [...document.querySelectorAll('[data-meaning16]')]
        .filter((n) => n.value.trim())
        .map((n) => [n.dataset.meaning16, n.value.trim()]),
    );
    close();
    api.save('event-style');
  };
}
export async function samples16(state, read) {
  const root = document.createElement('div'),
    button = el('samples16');
  button.disabled = true;
  try {
    const [{ default: render }, { PDFDocument }] = await Promise.all([
      import('https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/+esm'),
      import('https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/+esm'),
    ]);
    const doc = await PDFDocument.create();
    const samples = new Map();
    for (const it of Object.values(state.rows).flat()) {
      if (!it.paint && !it.program) continue;
      const p = styleOf(it);
      samples.set(styleKey(p), [it.event.title, p]);
    }
    const list = [['Current preview', read()], ...samples.values()];
    root.style.cssText =
      'position:fixed;left:-14000px;top:0;width:688px;background:white;font:14px system-ui;color:#102039';
    document.body.append(root);
    for (let j = 0; j < list.length; j += 12) {
      root.innerHTML =
        '<b>Pattern proof · Print at actual size (100%)</b><div style="box-sizing:border-box;width:96px;border:1px solid #000;border-bottom-width:3px;text-align:center;margin:12px 0">1 inch</div>';
      for (const [name, p] of list.slice(j, j + 12)) {
        const line = document.createElement('div');
        line.style.cssText = 'display:flex;align-items:center;gap:14px;margin-bottom:10px';
        const bar = document.createElement('div');
        bar.style.cssText =
          'position:relative;width:410px;overflow:hidden;white-space:nowrap;padding:9px 12px;border-radius:5px;font-weight:600';
        bar.textContent = name;
        swatch(bar, p);
        line.append(bar, [p.pattern, (p.size || 12) + ' px', 'spacing ' + (p.spacing || 12)].join(' · '));
        root.append(line);
      }
      const canvas = await render(root, { scale: 3, backgroundColor: '#fff', logging: false });
      const page = doc.addPage([612, 792]),
        img = await doc.embedPng(canvas.toDataURL());
      page.drawImage(img, {
        x: 48,
        y: 748 - canvas.height / 4,
        width: canvas.width / 4,
        height: canvas.height / 4,
      });
    }
    downloadBlob(
      new Blob([await doc.save()], { type: 'application/pdf' }),
      'myCal-pattern-proof-' + state.doc.month + '.pdf',
    );
  } catch (err) {
    alert(err.message);
  } finally {
    button.disabled = false;
    root.remove();
  }
}
