import { setup16, lookText16, draft16, verifyPair16 } from './editions16.js';
import { months16 } from './months16.js';
import { facts16, compare16 } from '../features/output16.js';
import { el, esc } from './planner.js';
import { readPreference, savePreference } from '../storage/cloud.js';
import { makeSchedule, shortDate } from '../features/schedule.js';
import { series, ordered } from '../features/planning.js';
import { windowFor, canvasOf } from './output-tools.js';
import { captureSheet, downloadBlob } from './community.js';
import { verify, scaled } from './verification.js';
import { changedRelease, releaseSnapshot } from './files.js';
import { suggestedBreak } from '../features/layout15.js';
import { caption, reviewWeeks, prefix15 } from './review15.js';
import { appendix, booklet } from './book15.js';
import { bundle } from '../features/package.js';
function checkFields(copy, p, shot) {
  const issues = new Set(),
    clean = (s) => String(s).replace(/\s+/g, ' ').trim().toLowerCase();
  for (const it of ordered(makeSchedule(copy, p.filter))) {
    const fields = it.required15;
    if (!fields || it.cancelled || it.session?.hidden) continue;
    const bar = shot.areas15.find((x) => x.key === it.seriesKey);
    const actual = clean(
      shot.targets
        .filter(
          (t) =>
            t.key === it.occurrenceKey ||
            (it.program &&
              bar &&
              shot.inventory.bands.some(
                (b) =>
                  b.series === it.seriesKey &&
                  b.key === t.key &&
                  b.from <= it.occurrenceDate &&
                  b.to >= it.occurrenceDate,
              )),
        )
        .map((t) => t.fullText)
        .join(' '),
    );
    const label = shortDate(it.occurrenceDate) + ' · ' + it.event.title + ' · ';
    if (fields.includes('title') && !actual.includes(clean(it.event.title)))
      issues.add(label + 'Check full title');
    for (const s of it.sessions || [it]) {
      if (s.cancelled || s.private) continue;
      if (fields.includes('time') && (!s.when || !actual.includes(clean(s.when))))
        issues.add(label + 'Check time');
      if (fields.includes('room')) {
        const room = it.event.info?.room || s.location || it.event.location;
        if (!room || !actual.includes(clean(room))) issues.add(label + 'Check venue or room');
      }
    }
  }
  return [...issues];
}
export function bindLayouts(state, api, opts, get, stem) {
  function withProof(action) {
    return () => {
      const p = get();
      if (!p) return alert('Wait for the community proof to finish.');
      action(p);
    };
  }
  el('caption15').onclick = withProof(caption);
  el('proofWeeks15').onclick = withProof((p) =>
    reviewWeeks(p, { PNG: [{ ...p.result, blob: p.blob }], PDF: [p.pdfPage] }),
  );
  el('layout15').onclick = withProof((p) => {
    const pref = prefix15(p) + '-config',
      config = opts.pages15 || JSON.parse(readPreference(pref, '{}')),
      rows = makeSchedule(p.copy, p.filter),
      items = series(rows),
      days = Object.keys(p.result.rects),
      suggested = suggestedBreak(days, rows);
    const stops = [];
    for (let i = 7; i < days.length; i += 7)
      if (days[i].startsWith(p.copy.month) && days[i - 1].startsWith(p.copy.month)) stops.push(i);
    const checked = (v) => (v ? 'checked' : '');
    const dialog = windowFor(
      'Page layout & itineraries · ' + p.filter,
      `<div class="pageDesk15"><aside>
 <div class="tools14"><label>Output <select id="kind15"><option value="pdf">PDF</option><option value="png">PNG</option><option value="pair">PDF + PNG layouts</option></select></label><label>Calendar pages <select id="split15"><option value="0">One page</option>${stops.map((i) => `<option value="${i}">Split after Sat, ${shortDate(days[i - 1])}${i === suggested ? ' · suggested' : ''}</option>`).join('')}</select></label></div>
 <div id="extras16"></div><label>Public notice<textarea id="notice15" rows="2" maxlength="240" placeholder="Short reminder for the community">${esc(config.notice || '')}</textarea></label>
 <label><input id="footer15" type="checkbox" ${checked(config.footer)}> Use footer instead of empty dates</label>
 <details open><summary>Itineraries & required details</summary><p>Protect full wording for an event. Select a program itinerary to add linked PDF pages. Move activity descriptions there to free space.</p>
 <div id="fit15">${items
   .map((it, i) => {
     const k = it.seriesKey,
       fields = config.fit?.[k] || [];
     return `<section data-item15="${i}"><b>${esc(it.event.title)}</b><small>${shortDate(it.occurrenceDate)}</small>
 ${it.program ? `<label><input data-extra15 type="checkbox" ${checked(config.extra?.includes(k))}> Itinerary</label>` : ''}
 ${['title', 'time', 'room', ...(it.program ? ['appendix'] : [])].map((f, j) => `<label><input type="checkbox" data-field15="${f}" ${checked(fields.includes(f))}> ${['Title', 'Time', 'Room', 'Move activity text'][j]}</label>`).join('')}
 ${
   it.program
     ? `<small data-detail15>${esc(
         [
           ...new Set(
             ordered(rows)
               .filter((v) => v.seriesKey === k)
               .flatMap((t) => t.sessions.map((s) => s.activity))
               .filter(Boolean),
           ),
         ].join(' / ') || 'Session schedule',
       )}</small>`
     : ''
 }</section>`;
   })
   .join('')}</div></details></aside><main>
 <div class="tools14"><button id="runPages15" class="primary">Preview pages</button><button id="reviewPages15" disabled>Check weeks</button><button id="savePages15" disabled>Download</button></div>
 <div id="result15" role="status"></div><div id="sheets15"></div>
 </main></div>`,
    );
    const q = (s) => dialog.querySelector(s),
      all = (s) => [...dialog.querySelectorAll(s)],
      kind = q('#kind15'),
      split = q('#split15'),
      notice = q('#notice15'),
      footer = q('#footer15'),
      out = q('#result15'),
      preview = q('#sheets15'),
      run = q('#runPages15'),
      review = q('#reviewPages15'),
      save = q('#savePages15');
    kind.value = config.kind || 'pdf';
    split.value = String(stops.includes(config.split) ? config.split : 0);
    let token = 0;
    const details = setup16(q, p, rows, config, stops, days, suggested, api);
    q('#months16').onclick = () => months16(state, api, p, opts, read(), render16);
    const inputs = () => all('aside input,aside textarea,aside select');
    function read() {
      const extra = [],
        fit = {};
      for (const s of all('[data-item15]')) {
        const id = items[+s.dataset.item15].seriesKey;
        const f = [...s.querySelectorAll('[data-field15]:checked')].map((b) => b.dataset.field15);
        if (f.length) fit[id] = f;
        if (s.querySelector('[data-extra15]:checked')) extra.push(id);
      }
      return {
        ...details(),
        kind: kind.value,
        split: +split.value,
        notice: notice.value.trim(),
        footer: footer.checked,
        fit,
        extra,
      };
    }
    function invalidate(ev) {
      token++;
      q('#pngOptions16').hidden = kind.value !== 'pair';
      split.parentElement.firstChild.textContent = kind.value === 'pair' ? 'PDF pages ' : 'Calendar pages ';
      q('#pt16').parentElement.firstChild.textContent =
        kind.value === 'pair' ? 'PDF type size ' : 'Event type size ';
      save.disabled = review.disabled = true;
      run.disabled = false;
      preview.replaceChildren();
      out.textContent = 'Preview these settings to check the fit.';
      const image = kind.value === 'png';
      for (const n of all('[data-extra15]')) {
        const s = n.closest('section'),
          b = s.querySelector('[data-field15=appendix]');
        if (ev?.target === b && b.checked) n.checked = true;
        if (!n.checked) b.checked = false;
        n.disabled = b.disabled = image;
        s.querySelector('[data-detail15]').hidden = image || !b.checked;
      }
    }
    q('aside').oninput = invalidate;
    q('aside').onchange = () =>
      savePreference(pref, JSON.stringify({ ...read(), output16: { ...opts, pages15: undefined } }));
    invalidate();
    run.onclick = async () => {
      const id = ++token,
        c = read(),
        valid = () => token === id && dialog.open;
      save.disabled = review.disabled = run.disabled = true;
      out.textContent = 'Building calendar and checking public sessions…';
      preview.replaceChildren();
      try {
        const look = await lookText16(api, p, c.future),
          pair = c.kind === 'pair';
        const pdf =
          c.kind !== 'png'
            ? await render16(state, api, p, opts, { ...c, kind: 'pdf' }, days, look, valid)
            : null;
        const png =
          c.kind !== 'pdf'
            ? await render16(
                state,
                api,
                p,
                opts,
                { ...c, kind: 'png', ...(pair ? { split: c.break16, pt: c.pngSize } : {}) },
                days,
                look,
                valid,
              )
            : null;
        const results = [pdf, png].filter(Boolean);
        const issues = new Set(results.flatMap((r) => [...r.issues])),
          notes = new Set(results.flatMap((r) => [...r.notes]));
        let book;
        if (pdf) book = await booklet(pdf.grid, pdf.extra, opts.paper);
        if (!valid()) return;
        let diff = [];
        if (pair) {
          out.textContent = 'Comparing PDF pages and PNG images…';
          await verifyPair16(book, pdf, png);
          diff = compare16(facts16(rows, pdf.grid, pdf.extra), facts16(rows, png.grid));
        }
        if (!valid()) return;
        for (const result of results) {
          const title = document.createElement('h4');
          title.textContent = result === pdf ? 'PDF' : 'PNG';
          preview.append(title);
          for (const shot of [...result.grid, ...result.extra]) {
            const canvas = await canvasOf(shot.blob);
            if (!valid()) return;
            canvas.onclick = () => canvas.classList.toggle('actual15');
            preview.append(canvas);
          }
        }
        out.textContent =
          (c.draft ? 'DRAFT · ' : '') +
          results.reduce((n, x) => n + x.grid.length + x.extra.length, 0) +
          ' page(s) · ' +
          ([...issues, ...notes].join(' / ') || 'Fit checked') +
          (issues.size ? ' · Resolve missing details before downloading.' : '');
        if (pair)
          out.insertAdjacentHTML(
            'beforeend',
            diff.length
              ? '<details open><summary>' +
                  diff.length +
                  (diff.length === 1 ? ' difference' : ' differences') +
                  ' in printed facts</summary>' +
                  diff
                    .map(
                      (d, i) =>
                        '<label><input type="checkbox" data-ack16="' +
                        i +
                        '"> Intentional · ' +
                        esc(d) +
                        '</label>',
                    )
                    .join('') +
                  '</details>'
              : ' · PDF and PNG facts match. Page images checked.',
          );
        const enable = () =>
          (save.disabled = !!issues.size || !!out.querySelector('[data-ack16]:not(:checked)'));
        out.onchange = enable;
        enable();
        review.disabled = false;
        review.onclick = () =>
          reviewWeeks(p, { ...(pdf ? { PDF: pdf.grid } : {}), ...(png ? { PNG: png.grid } : {}) });
        save.textContent =
          (c.draft ? 'Download draft ' : 'Download ') +
          (pair ? 'PDF + PNG ZIP' : pdf ? 'PDF' : png.grid.length > 1 ? 'PNGs as ZIP' : 'PNG');
        const lock = (active) => {
          save.disabled = run.disabled = active;
          for (const b of [...inputs(), ...out.querySelectorAll('input')])
            b.disabled = active || (c.kind === 'png' && b.matches('[data-extra15],[data-field15=appendix]'));
        };
        save.onclick = async () => {
          if (state.doc.workingOn && !c.draft)
            return alert('Approve this correction or choose a review copy.');
          if (
            results.some((x) => x.grid.some((g) => g.clipped.length)) &&
            !confirm('Some text may be clipped. Download the previewed pages anyway?')
          )
            return;
          lock(true);
          let blob, file;
          try {
            if (
              !valid() ||
              p !== get() ||
              (await changedRelease(state, api, { copies: [p.snap] })) ||
              look !== (await lookText16(api, p, c.future))
            )
              throw Error('Calendar changed. Reopen Export and review again.');
            const name =
              (c.draft ? 'DRAFT-' : '') + stem + '-' + p.filter.replace(/[^a-z0-9]+/gi, '-') + '-pages';
            const format = pair ? 'paired16' : pdf ? 'booklet' : 'sheets';
            const snap = await releaseSnapshot(
              p.copy,
              p.filter,
              { ...p.snap.settings, format, pages15: { ...c, acknowledged: diff } },
              api.layout(),
            );
            const files = [
              ...(pdf ? [{ name: name + '.pdf', blob: book }] : []),
              ...(png ? png.grid.map((g, i) => ({ name: name + '-' + (i + 1) + '.png', blob: g.blob })) : []),
            ];
            file = name + (files.length > 1 ? '.zip' : pdf ? '.pdf' : '.png');
            blob = files.length > 1 ? await bundle(files) : files[0].blob;
            if (!valid()) return;
            if (c.draft) {
              downloadBlob(blob, file);
              out.textContent = 'Draft downloaded · skipped Files and sharing history.';
            } else {
              await api.saveRelease(blob, file, [snap], stem);
              out.textContent = 'Downloaded and saved in Files · ' + file;
            }
          } catch (err) {
            out.textContent = err.message;
            if (blob && file && !c.draft) {
              const b = document.createElement('button');
              b.textContent = 'Download without archive';
              b.onclick = () => downloadBlob(blob, file);
              out.append(b);
            } else save.onclick = null;
          } finally {
            lock(false);
            if (!save.onclick) save.disabled = true;
          }
        };
      } catch (err) {
        if (valid()) out.textContent = err.message;
      } finally {
        if (valid()) run.disabled = false;
      }
    };
  });
}
async function render16(state, api, p, opts, c, days, look, valid = () => true) {
  const items = series(makeSchedule(p.copy, p.filter)),
    image = c.kind === 'png',
    fit = structuredClone(c.fit),
    parts = c.split ? [days.slice(0, c.split), days.slice(c.split)] : [days],
    grid = [];
  if (image) for (const k of Object.keys(fit)) fit[k] = fit[k].filter((f) => f !== 'appendix');
  const programs = image ? [] : items.filter((it) => c.extra.includes(it.seriesKey));
  const extra = await appendix(state, api, p, programs, parts.length, opts.paper, opts.gray || opts.lowInk),
    issues = new Set(),
    notes = new Set();
  const applies = parts.map(
    (group) => group.filter((d) => !d.startsWith(p.copy.month) && !p.copy.protectedCells?.includes(d)).length,
  );
  const place = c.footer ? parts.length - 1 : applies.indexOf(Math.max(...applies));
  for (const [i, dates] of parts.entries()) {
    if (!valid()) throw Error('Settings changed. Preview again.');
    const live = dates.filter((d) => d.startsWith(p.copy.month)),
      copy = { ...p.copy, fit15: fit, ...(c.split ? { weekDays: dates } : {}) };
    const label =
      shortDate(live[0]) +
      ' – ' +
      shortDate(live.at(-1)) +
      ' · ' +
      (i + 1) +
      ' / ' +
      (parts.length + extra.length);
    const renderedRows = makeSchedule(copy, p.filter);
    const options = {
      ...opts,
      insetRows16: renderedRows[c.inset],
      names16: Object.fromEntries(ordered(renderedRows).map((x) => [x.occurrenceKey, x.event.title])),
      pt16: c.pt,
      inset16: c.inset,
      footer16: c.below,
      protected16: p.copy.protectedCells,
      next16: i === parts.length - 1 ? look : '',

      notice15: i === place ? c.notice : '',
      footer15: c.footer,
      inkPage: !image && opts.lowInk,
      ...(c.split
        ? {
            weekDays: dates,
            weekHeight: opts.paper === 'A4' ? 794 : 816,
            weekLabel: label,
            heights: [],
            large15: true,
          }
        : {}),
    };
    const sheet = api.snapshot(copy, p.filter);
    if (!c.split && extra.length)
      sheet.querySelector('.calendar-title-editor h2')?.append(' · 1 / ' + (1 + extra.length));
    const shot = await captureSheet(sheet, 3, opts.gray, options);
    if (c.draft) await draft16(shot, p.copy.month);
    if (image) {
      const reduced = await scaled(shot, opts.cap);
      shot.blob = reduced.blob;
      if (reduced.warning) notes.add(reduced.warning);
    }
    if (shot.placement15) notes.add(shot.placement15);
    for (const msg of [...verify(copy, p.filter, shot), ...checkFields(copy, p, shot)]) issues.add(msg);
    if (shot.clipped.length) notes.add('Check clipping · ' + shot.clipped.map(shortDate).join(', '));
    if (shot.lowText.length) notes.add('Small lettering on page ' + (i + 1));
    if (shot.outside.length) notes.add('Check margins on page ' + (i + 1));
    grid.push(shot);
  }
  if (!valid()) throw Error('Settings changed. Preview again.');

  if (c.draft) for (const a of extra) await draft16(a, p.copy.month);
  return { grid, extra, issues, notes };
}
