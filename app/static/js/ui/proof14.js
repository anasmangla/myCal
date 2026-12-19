import { showSession } from '../features/program-tools.js';
import { esc, el } from './planner.js';
import { canvasOf, windowFor } from './output-tools.js';
import { captureSheet, pdfFromImage } from './community.js';
import { makeSchedule, shortDate, labelFor } from '../features/schedule.js';
import { ordered } from '../features/planning.js';
import { gameLabel } from '../features/team-marks.js';
export function chooseNote(it, rect, opts, change) {
  const key = it.occurrenceKey,
    notes = (opts.notes14 ??= {});
  const values = [
    ...new Set(
      [
        it.location,
        it.event.location,
        ...(it.sessions || []).flatMap((x) => [x.location, x.activity]),
      ].filter((x) => x && x !== it.event.title && x !== it.short && rect.fullText.includes(x)),
    ),
  ];
  const d = windowFor(
    'Move a printed detail to a numbered note',
    `<p>${shortDate(it.occurrenceDate)} · ${esc(it.event.title)}</p>${values.map((s, i) => `<div class="line14">${esc(s)}<button data-move14="${i}">Move to note</button></div>`).join('') || '<p>Choose a printed venue or session instruction. Titles and times stay on the grid.</p>'}${notes[key] ? '<button id="restoreNote14">Return detail to grid</button>' : ''}`,
  );
  const apply = (t) => {
    if (t) notes[key] = { day: it.occurrenceDate, text: t };
    else delete notes[key];
    d.close();
    change();
  };
  for (const b of d.querySelectorAll('[data-move14]')) b.onclick = () => apply(values[+b.dataset.move14]);
  if (el('restoreNote14')) el('restoreNote14').onclick = () => apply('');
}
export async function comparePaper(p, api, opts, change) {
  const other = opts.paper === 'Letter' ? 'A4' : 'Letter',
    copy = { ...p.copy, proofPaper: other };
  const d = windowFor(
    'Compare paper sizes · ' + p.filter,
    `<div class="tools14"><label>Zoom both <input type="range" id="zoom14" min="100" max="340" step="20" value="100"></label><button id="switch14" disabled>Use ${other}</button></div><section class="compare14">Preparing both sizes…</section>`,
  );
  const r = await captureSheet(api.snapshot(copy, p.filter), 3, opts.gray, {
    ...opts,
    paper: other,
    inkPage: opts.lowInk,
  });
  if (!d.open) return;
  const grid = d.querySelector('section');
  grid.replaceChildren();
  const views = [];
  for (const [name, shot] of [
    [opts.paper, p.pdfPage],
    [other, r],
  ]) {
    const crowd = [...new Set([...shot.clipped, ...shot.lowText.map((t) => t.day)].filter(Boolean))];
    const div = document.createElement('article');
    div.innerHTML = `<b>${name} · 1 page · Smallest text ${shot.min.toFixed(1)} pt</b><p>${crowd.length ? 'Check ' + crowd.map(shortDate).join(', ') : 'No crowded dates detected'} · ${shot.clipped.length} clipped</p><div></div>`;
    const v = div.querySelector('div');
    views.push(v);
    v.append(await canvasOf(shot.blob));
    grid.append(div);
  }
  if (!d.open) return;
  el('zoom14').oninput = (e) => views.forEach((v) => (v.firstChild.style.width = e.target.value + '%'));
  for (const [i, v] of views.entries())
    v.onscroll = () => {
      const t = views[1 - i];
      for (const [k, prop] of [
        ['scrollLeft', 'Width'],
        ['scrollTop', 'Height'],
      ]) {
        const max = (x) => x['scroll' + prop] - x['client' + prop];
        const next = (v[k] * max(t)) / (max(v) || 1);
        if (Math.abs(t[k] - next) > 1) t[k] = next;
      }
    };
  el('switch14').disabled = false;
  el('switch14').onclick = () => {
    el('paperChoice').value = other;
    d.close();
    change();
  };
}
export function wordBoxes(sheet) {
  const rect = sheet.getBoundingClientRect(),
    list = [],
    range = document.createRange();
  for (const n of sheet.querySelectorAll(
    '.event-chip,.weekband,.keyTitle,.keyItem,.footnote14,.observance13',
  )) {
    const walk = document.createTreeWalker(n, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) {
      const t = walk.currentNode;
      for (const m of t.data.matchAll(/[\p{L}\p{N}]+(?:[:’'-][\p{L}\p{N}]+)*/gu)) {
        range.setStart(t, m.index);
        range.setEnd(t, m.index + m[0].length);
        const box = range.getBoundingClientRect();
        if (!box.width || !box.height) continue;
        list.push({
          word: m[0],
          key: n.dataset.key,
          x: (box.left - rect.left) / rect.width,
          y: (box.top - rect.top) / rect.height,
          w: box.width / rect.width,
          h: box.height / rect.height,
        });
      }
    }
  }
  return list;
}
const plain = (s) => (s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
export async function proofread(p, api, opts) {
  const pdf = ['pdf', 'tagged'].includes(opts.format);
  const d = windowFor(
    'Check printed words · ' + (pdf ? 'PDF' : 'PNG') + ' · ' + p.filter,
    '<div id="checkStatus14">Checking word positions against the finished image…</div><section id="checkWords14"></section>',
  );
  const file = pdf ? await pdfFromImage(p.full, opts.paper, p.pdfPage.links) : p.blob;
  const output = await canvasOf(file);
  // Repaint a matching page with transparent glyphs. Ink in each measured word box must survive rasterization.
  const bg = await captureSheet(api.snapshot(p.copy, p.filter), 3, opts.gray, {
    ...opts,
    inkPage: pdf && opts.lowInk,
    wordCheck14: true,
  });
  const mask = await canvasOf(bg.blob);
  const w = output.width,
    h = output.height,
    ctx = output.getContext('2d', { willReadFrequently: true });
  const tmp = document.createElement('canvas');
  tmp.width = w;
  tmp.height = h;
  tmp.getContext('2d').drawImage(mask, 0, 0, w, h);
  const a = ctx.getImageData(0, 0, w, h).data,
    b = tmp.getContext('2d').getImageData(0, 0, w, h).data;
  const rows = ordered(makeSchedule(p.copy, p.filter)),
    bad = new Map(),
    warn = (k, t) => {
      if (!bad.has(k)) bad.set(k, new Set());
      bad.get(k).add(t);
    };
  for (const box of bg.words) {
    const x = Math.max(0, Math.floor(box.x * w)),
      y = Math.max(0, Math.floor(box.y * h)),
      right = Math.min(w, Math.ceil((box.x + box.w) * w)),
      bottom = Math.min(h, Math.ceil((box.y + box.h) * h));
    let count = 0;
    for (let j = y; j < bottom; j++)
      for (let i = x; i < right; i++) {
        const k = 4 * (w * j + i);
        if (
          Math.max(Math.abs(a[k] - b[k]), Math.abs(a[k + 1] - b[k + 1]), Math.abs(a[k + 2] - b[k + 2])) >= 32
        )
          count++;
      }
    if (count < Math.max(3, (right - x) * (bottom - y) * 0.025))
      warn(box.key, 'Faint or missing “' + box.word + '”');
  }

  for (const it of rows) {
    const k = it.occurrenceKey,
      expected = it.event.league
        ? gameLabel(it)
        : it.short || (!it.program && it.event.labels?.[it.dayNumber - 1]) || labelFor(it.event);
    const all = rows.filter((r) => r.seriesKey === it.seriesKey).map((r) => r.occurrenceKey);
    const series = bg.words
      .filter((x) => all.includes(x.key))
      .map((x) => x.word)
      .join(' ');
    const own = bg.words
      .filter((x) => x.key === k)
      .map((x) => x.word)
      .join(' ');
    if ((!it.program || all[0] === k) && !plain(series).includes(plain(expected)))
      warn(k, 'Check title “' + expected + '”');
    if (it.cancelled && !/cancelled/i.test(own + ' ' + (it.event.info?.cancelled ? series : '')))
      warn(k, 'Check cancellation label');
    for (const r of it.sessions || [it]) {
      if (r.hidden || r.private) continue;
      if (r.cancelled && !/cancelled/i.test(own + ' ' + series)) warn(k, 'Check cancellation label');
      if (it.program && !(showSession(it) || it.keyNumber || it.usual)) continue;
      if (
        r.location &&
        !it.short &&
        !it.event.federalHoliday &&
        !it.event.league &&
        !it.isUsaJamaat &&
        !it.cancelled &&
        !r.cancelled &&
        !plain(series).includes(plain(r.location))
      )
        warn(k, 'Check venue “' + r.location + '”');
      if (!r.cancelled && !it.cancelled && (r.startTime || it.event.startTime))
        for (const m of (r.when || '').matchAll(/\d{1,2}(?::\d{2})?\s*(AM|PM)/gi)) {
          if (!plain(it.program ? series : own).includes(plain(m[0]))) warn(k, 'Check time “' + m[0] + '”');
        }
    }
  }
  if (!d.open) return;
  el('checkStatus14').textContent =
    bg.words.length +
    ' word positions checked · ' +
    bad.size +
    ' entries to review. Compares public fields and visible ink, including AM and PM. Intentional abbreviations and omitted details may be flagged. Verify wording visually.';
  const root = el('checkWords14');
  for (const [key, reasons] of bad) {
    const row = rows.find((x) => x.occurrenceKey === key),
      target = bg.targets.find((x) => x.key === key);
    const b = document.createElement('button');
    b.textContent =
      (row ? shortDate(row.occurrenceDate) + ' · ' + row.event.title + ' · ' : '') + [...reasons].join(' / ');
    b.onclick = () => {
      output.style.width = '200%';
      root.parentNode.scrollTop = output.offsetTop + (output.clientHeight * (target?.y || 0)) / 100 - 130;
      root.parentNode.scrollLeft = (output.clientWidth * (target?.x || 0)) / 100 - 60;
    };
    root.append(b);
  }
  output.style.width = '100%';
  output.onclick = () => (output.style.width = output.style.width === '100%' ? '200%' : '100%');
  root.after(output);
}
