import { shortDate, makeSchedule } from '../features/schedule.js';
import { ordered } from '../features/planning.js';
import { month16, label16, confirmed16 } from '../features/output16.js';
import { currentMonths } from '../storage/indexeddb.js';
import { prepareSports } from '../features/sports.js';
import { esc } from './planner.js';
import { canvasOf } from './output-tools.js';
import { encode, verifyFile } from './verification.js';
import { fitBands } from './program-view.js';
export function format16(sheet, opts) {
  if (opts.pt16 >= 6 && opts.pt16 <= 15)
    for (const n of sheet.querySelectorAll('.event-chip,.programBand,.sessionPiece,.keyItem'))
      n.style.setProperty('font-size', opts.pt16 + 'pt', 'important');
  if (opts.next16) {
    const footer = document.createElement('div');
    footer.className = 'next16';
    footer.textContent = opts.next16;
    sheet.querySelector('.month-grid').after(footer);
  }
}
export function enlarge16(sheet, opts) {
  const day = opts.inset16;
  if (!day || !/^\d{4}-\d\d-\d\d$/.test(day)) return '';
  const grid = sheet.querySelector('.month-grid'),
    cells = [...grid.querySelectorAll('.day-cell')],
    home = cells.find((c) => c.dataset.date === day);
  if (!home) return '';
  const entries = [...home.querySelectorAll('.event-chip')],
    keys = entries.map((n) => n.dataset.key);
  for (const row of opts.insetRows16 || []) {
    if (keys.includes(row.occurrenceKey) || !row.program || row.session?.hidden) continue;
    const chip = document.createElement('div');
    chip.className = 'event-chip insetAgenda16';
    chip.dataset.key = row.occurrenceKey;
    chip.textContent = [row.cancelled ? 'Cancelled' : '', row.event.title, row.printDetail ?? row.detail]
      .filter(Boolean)
      .join(' · ');
    entries.push(chip);
    keys.push(row.occurrenceKey);
  }
  if (!entries.length) throw Error('Choose a date with a visible public entry for the inset.');
  const box = document.createElement('div');
  box.className = 'inset16';
  const tag = document.createElement('strong');
  tag.textContent = 'A · ' + shortDate(day);
  box.append(tag);
  const ref = document.createElement('b');
  ref.className = 'marker16';
  ref.textContent = 'A · See agenda';
  home.querySelector('.event-list').append(ref);
  for (const n of entries) {
    if (n.classList.contains('programDay') && opts.names16?.[n.dataset.key]) {
      const label = document.createElement('strong');
      label.textContent = opts.names16[n.dataset.key] + ' · ';
      n.prepend(label);
    }
    n.dataset.from = day;
    n.style.setProperty('font-size', Math.max(10, (+opts.pt16 || 8) + 1) + 'pt', 'important');
    box.append(n);
  }
  const verify = () => {
    const actual = [...sheet.querySelectorAll('.event-chip')].map((n) => n.dataset.key);
    if (keys.some((k) => actual.filter((s) => s === k).length !== 1))
      throw Error('An inset entry was lost or repeated.');
    fitBands(grid, !!opts.heights?.length);
  };
  const runs = [];
  let run;
  for (const [i, c] of cells.entries()) {
    if (i % 7 === 0) run = null;
    if (
      c.dataset.inMonth !== 'false' ||
      c.dataset.occupied ||
      c.querySelector('img,.cell-note-preview:not(:empty)') ||
      opts.protected16?.includes(c.dataset.date)
    ) {
      run = null;
      continue;
    }
    if (!run) {
      run = { i, n: 0 };
      runs.push(run);
    }
    run.n++;
  }
  grid.append(box);
  if (!opts.footer16)
    for (const { i, n } of runs.sort((a, b) => b.n - a.n)) {
      const row = 1 + Math.floor(i / 7);
      box.style.gridArea = `${row} / ${(i % 7) + 1} / ${row + 1} / span ${n}`;
      if (n >= 2 && box.scrollHeight + 5 < cells[i].clientHeight && box.scrollWidth <= box.clientWidth + 1) {
        cells.slice(i, i + n).forEach((c) => (c.dataset.occupied = 'agenda'));
        verify();
        return 'Agenda A · ' + keys.length + (keys.length === 1 ? ' entry' : ' entries') + ' in spare boxes';
      }
    }
  box.style.gridArea = '';
  box.classList.add('below16');
  grid.after(box);
  verify();
  return 'Agenda A · ' + keys.length + (keys.length === 1 ? ' entry' : ' entries') + ' below the grid';
}
export async function look16(api, p) {
  const m = month16(p.copy.month, 1),
    doc = (await currentMonths()).get(m);
  if (!doc) return [];
  const copy = api.publicCopy(doc, false, false);
  copy.proofLeagues = p.copy.proofLeagues || [];
  await prepareSports(m, copy.proofLeagues);
  return ordered(makeSchedule(copy, p.filter))
    .filter(confirmed16)
    .map((x) => ({ key: x.occurrenceKey, title: shortDate(x.occurrenceDate) + ' · ' + x.event.title }));
}
export async function lookText16(api, p, selected) {
  if (!selected?.length) return '';
  const all = await look16(api, p),
    matches = all.filter((v) => selected.includes(v.key));
  if (matches.length !== selected.length || matches.length > 3)
    throw Error(
      'A look-ahead date changed or is no longer visible. Reopen the layout and select up to three dates.',
    );
  return (
    'Coming in ' +
    label16(month16(p.copy.month, 1)) +
    '     •     ' +
    matches.map((x) => x.title).join('     •     ')
  );
}
export function setup16(q, p, rows, config, stops, days, suggested, api) {
  const extra = q('#extras16'),
    opt = (v, t, sel) => `<option value="${v}" ${sel ? 'selected' : ''}>${esc(t)}</option>`;
  const sizes = (v) =>
    [0, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15].map((n) => opt(n, n ? n + ' pt' : 'Auto', v === n)).join('');
  extra.innerHTML = `<div class="tools14"><label>Event type size<select id="pt16">${sizes(config.pt)}</select></label><label>Busy date<select id="busy16">${opt('', 'No inset')}${Object.keys(
    rows,
  )
    .sort()
    .filter((d) => rows[d].length)
    .map((d) => opt(d, shortDate(d) + ' · ' + rows[d].length, d === config.inset))
    .join(
      '',
    )}</select></label><label><input id="below16" type="checkbox" ${config.below ? 'checked' : ''}> Agenda below grid</label></div>
 <div id="pngOptions16"><label>PNG pages<select id="break16">${opt(0, 'One image', config.break16 === 0)}${stops.map((i) => opt(i, 'Split after ' + shortDate(days[i - 1]), (config.break16 ?? suggested) === i)).join('')}</select></label> <label>PNG size<select id="pngSize16">${sizes(config.pngSize)}</select></label></div>
 <details><summary>Look ahead · ${label16(month16(p.copy.month, 1))}</summary><div id="future16">Loading confirmed dates…</div></details>
 <label><input type="checkbox" id="draft16"> Review copy · watermark every page and skip Files</label>
 <button id="months16">Bind consecutive months…</button>`;
  const box = q('#future16');
  let loaded = false;
  look16(api, p)
    .then((list) => {
      loaded = true;
      box.innerHTML =
        list
          .map(
            (x) =>
              `<label><input type="checkbox" data-future16 value="${esc(x.key)}" ${config.future?.includes(x.key) ? 'checked' : ''}> ${esc(x.title)}</label>`,
          )
          .join('') || 'No confirmed public dates in the saved next month.';
      if (config.future?.some((k) => !list.some((x) => x.key === k)))
        box.prepend('A previous selection is no longer available. Review these dates.');
      box.oninput = (ev) => {
        if (box.querySelectorAll(':checked').length > 3) {
          ev.target.checked = false;
          alert('Choose up to three dates.');
        }
      };
    })
    .catch((err) => (box.textContent = 'Could not check the next month. ' + err.message));
  return () => ({
    pt: +q('#pt16').value,
    inset: q('#busy16').value,
    below: q('#below16').checked,
    break16: +q('#break16').value,
    pngSize: +q('#pngSize16').value,
    draft: q('#draft16').checked,
    future: loaded ? [...box.querySelectorAll(':checked')].map((n) => n.value) : config.future || [],
  });
}
export async function draft16(shot, m) {
  const c = await canvasOf(shot.blob),
    ctx = c.getContext('2d');
  ctx.translate(c.width / 2, c.height / 2);
  ctx.rotate(-Math.PI / 8);
  ctx.font = 'bold ' + Math.round(c.width / 14) + 'px Arial';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(122,23,48,.21)';
  ctx.fillText('DRAFT · ' + label16(m), 0, 0, c.width * 0.9);
  shot.blob = await encode(c);
}
export async function verifyPair16(pdf, book, images) {
  const { PDFDocument } = await import('https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/+esm');
  const doc = await PDFDocument.load(await pdf.arrayBuffer());
  for (const [i, page] of [...book.grid, ...book.extra].entries())
    await verifyFile(pdf, 'pdf', page.blob, i, doc);
  for (const page of images.grid) await verifyFile(page.blob, 'png', page.blob);
}
