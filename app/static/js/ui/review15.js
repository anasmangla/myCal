import { windowFor, canvasOf } from './output-tools.js';
import { shortDate, makeSchedule } from '../features/schedule.js';
import { ordered } from '../features/planning.js';
import { expandDay } from '../features/program.js';
import { readPreference, savePreference } from '../storage/cloud.js';
import { reminder15 } from '../features/layout15.js';
import { esc } from './planner.js';
export const prefix15 = (p) => 'pages15-' + p.copy.month + '-' + p.filter;
export function caption(p) {
  const key = prefix15(p) + '-caption',
    selected = new Set(JSON.parse(readPreference(key, '[]'))),
    items = ordered(makeSchedule(p.copy, p.filter))
      .flatMap(expandDay)
      .filter((x) => !x.session?.hidden && !x.session?.private);
  const rows = items.map((it) => ({
    id: JSON.stringify([it.seriesKey, it.occurrenceDate, it.sessionId ?? 0]),
    text: reminder15(it, shortDate(it.occurrenceDate)),
  }));
  for (const id of [...selected]) {
    if (rows.some((r) => r.id === id)) continue;
    const [key, , ordinal] = JSON.parse(id),
      matches = rows.filter((r) => {
        const [k, , i] = JSON.parse(r.id);
        return k === key && ordinal === i;
      });
    if (matches.length === 1) {
      selected.delete(id);
      selected.add(matches[0].id);
    }
  }
  const d = windowFor(
    'Caption for ' + p.filter,
    `<div class="caption15"><div><p>Select up to three public reminders. Changing a date or time refreshes the wording when you reopen this view.</p><div class="captionRows15">${rows.map(({ id, text }, i) => `<label><input type="checkbox" value="${i}" ${selected.has(id) ? 'checked' : ''}> ${esc(text)}</label>`).join('')}</div></div><div><textarea readonly rows="10" aria-label="Caption"></textarea><button class="primary" id="copyCaption15">Copy caption</button><span role="status"></span></div></div>`,
  );
  const area = d.querySelector('textarea'),
    check = [...d.querySelectorAll('input')],
    btn = d.querySelector('#copyCaption15'),
    status = d.querySelector('[role=status]');
  const current = () => check.filter((b) => b.checked).map((b) => rows[+b.value]);
  function draw() {
    const picked = current();
    for (const b of check) b.disabled = picked.length >= 3 && !b.checked;
    area.value = [p.copy.title, ...picked.map((r) => '• ' + r.text)].join('\n');
    status.textContent =
      selected.size > picked.length ? 'Previously selected dates changed. Choose the reminders again.' : '';
    btn.disabled = !picked.length;
  }
  d.onchange = () => {
    selected.clear();
    for (const r of current()) selected.add(r.id);
    savePreference(key, JSON.stringify([...selected]));
    draw();
  };
  btn.onclick = async () => {
    try {
      await navigator.clipboard.writeText(area.value);
      status.textContent = ' Copied';
    } catch {
      area.select();
      status.textContent = ' Press Ctrl+C to copy';
    }
  };
  draw();
}
export async function reviewWeeks(p, pages) {
  const d = windowFor(
    'Visual review · ' + p.filter,
    `<div class="tools14"><label>Format <select id="reviewFormat15">${Object.keys(pages)
      .map((k) => `<option>${esc(k)}</option>`)
      .join(
        '',
      )}</select></label><span id="progress15"></span><label><input type="checkbox" id="todo15" checked> Only unchecked or changed weeks</label></div><div id="weeks15"></div>`,
  );
  const root = d.querySelector('#weeks15'),
    format = d.querySelector('select'),
    count = d.querySelector('#progress15'),
    only = d.querySelector('#todo15');
  let ticket = 0;
  async function draw() {
    const run = ++ticket,
      key = prefix15(p) + '-review-' + format.value,
      reviews = JSON.parse(readPreference(key, '{}'));
    count.textContent = 'Comparing printed weeks…';
    root.replaceChildren();
    try {
      const all = [];
      function update() {
        for (const { n, check } of all) n.hidden = check.checked && only.checked;
        count.textContent = all.filter((r) => r.check.checked).length + ' of ' + all.length + ' checked';
      }
      for (const result of pages[format.value]) {
        const c = await canvasOf(result.blob),
          ctx = c.getContext('2d', { willReadFrequently: true });
        for (const [i, r] of result.weeks.entries()) {
          const days = Object.keys(result.rects)
            .slice(i * 7, i * 7 + 7)
            .filter((day) => day.startsWith(p.copy.month));
          if (!days.length) continue;
          const y = Math.round((c.height * r.y) / 100),
            h = Math.min(c.height - y, Math.round((c.height * r.h) / 100)),
            width = c.width;
          const data = ctx.getImageData(0, y, width, h);
          const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', data.data)), (v) =>
            v.toString(16).padStart(2, '0'),
          ).join('');
          if (ticket !== run || !d.open) return;
          const n = document.createElement('section'),
            canvas = document.createElement('canvas'),
            id = days[0],
            same = reviews[id] === hash;
          n.innerHTML = `<label><input type="checkbox" ${same ? 'checked' : ''}> ${shortDate(id)} – ${shortDate(days.at(-1))} · <b>${same ? 'Checked' : reviews[id] ? 'Review changes' : 'Check this week'}</b></label>`;
          canvas.width = width;
          canvas.height = h;
          canvas.getContext('2d').putImageData(data, 0, 0);
          n.append(canvas);
          root.append(n);
          const check = n.querySelector('input');
          all.push({ n, check });
          check.onchange = () => {
            if (check.checked) reviews[id] = hash;
            else delete reviews[id];
            savePreference(key, JSON.stringify(reviews));
            n.querySelector('b').textContent = check.checked ? 'Checked' : 'Check this week';
            update();
          };
        }
      }
      only.onchange = update;
      update();
    } catch (err) {
      count.textContent = err.message;
    }
  }
  format.onchange = draw;
  await draw();
}
