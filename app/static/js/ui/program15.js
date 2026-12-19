import { linkedSchedule, blockTransfer } from '../features/program15.js';
import { blocks, wall } from '../features/timeline14.js';
import { shift, shortDate, clock } from '../features/schedule.js';
import { el, esc } from './planner.js';
export function datePicker15(state, api) {
  const grid = el('calendarBody'),
    box = el('dates15'),
    chosen = new Set();
  let month = '';
  function draw() {
    if (month !== state.doc.month) {
      month = state.doc.month;
      chosen.clear();
    }
    const list = [...chosen].sort();
    grid
      .querySelectorAll('.day-cell')
      .forEach((n) => n.classList.toggle('pickedDate15', chosen.has(n.dataset.date)));
    box.hidden = !list.length;
    if (!list.length) return;
    box.innerHTML = `<b>${list.map(shortDate).join(' · ')}</b><label><input type="checkbox" id="number15" checked> Session numbers</label><button class="primary" id="create15" ${list.length < 2 ? 'disabled' : ''}>Create one program</button><button id="clearDates15">Clear dates</button>`;
    el('clearDates15').onclick = () => {
      chosen.clear();
      draw();
    };
    el('create15').onclick = () => {
      if (!api.editable()) return;
      const days = {},
        startDate = list[0],
        endDate = list.at(-1),
        numbering = el('number15').checked ? 'active' : 'none';
      for (let i = 0; shift(startDate, i) <= endDate; i++)
        if (!chosen.has(shift(startDate, i))) days[i] = { gap: true, unused15: true };
      api.draft({
        startDate,
        endDate,
        info: { program: { days, numbering, layout: 'daily', separate15: true } },
      });
      chosen.clear();
      draw();
    };
  }
  el('calendarSheet').addEventListener(
    'click',
    (ev) => {
      if (
        !(ev.ctrlKey || ev.metaKey) ||
        ev.target.closest('.event-chip,.weekband, .date-action-btn,.count15,.privateHold14')
      )
        return;
      const day = ev.target.closest('.day-cell[data-in-month="true"]')?.dataset.date;
      if (!day || !api.editable()) return;
      ev.preventDefault();
      ev.stopImmediatePropagation();
      if (chosen.has(day)) chosen.delete(day);
      else chosen.add(day);
      draw();
    },
    true,
  );
  api.dateRefresh15 = draw;
}
export function scheduleTools(q, show, rows, e, date, n, commit) {
  const dates = Array.from({ length: n }, (_, i) => i),
    allowed = () => dates.filter((i) => !rows()[i]?.gap && !rows()[i]?.cancelled);
  const opts = (items, current) =>
    items
      .map(
        (i) =>
          `<option value="${i}" ${current === i ? 'selected' : ''}>${shortDate(date(i))}${rows()[i]?.link15?.source ? ' · source' : ''}</option>`,
      )
      .join('');
  q('#linkDays15').onclick = () => {
    const src = allowed().find((k) => rows()[k]?.link15?.source) ?? allowed()[0];
    if (src == null) return;
    show(
      `<p>Edit the source day in the table. Link or refresh the selected dates here. Local overrides stay in place. Private, cancelled and fixed sessions stay protected.</p><div class="tools14"><label>Source <select id="sourceDay15">${opts(allowed(), src)}</select></label><button id="sameDays15">Same weekday</button><label><input type="checkbox" id="resetDay15"> Replace local exceptions</label></div><div id="follows15"></div><div id="updates15"></div><button id="applyLinks15">Apply links</button> <button id="unlink15">Unlink checked dates</button>`,
    );
    const from = () => +q('#sourceDay15').value,
      box = q('#follows15'),
      go = q('#applyLinks15');
    const picked = () => [...box.querySelectorAll('input:checked')].map((t) => +t.value);
    function preview() {
      const src = from(),
        id = rows()[src]?.link15?.id || crypto.randomUUID(),
        out = q('#updates15');
      go.disabled = true;
      if (rows()[src]?.link15 && !rows()[src].link15.source) {
        out.textContent = 'Select the source day to update this group, or unlink this date first.';
        return;
      }
      try {
        const r = linkedSchedule(rows(), src, picked(), id, q('#resetDay15').checked);
        out.textContent =
          'Schedule · ' +
          r.updated.map((i) => shortDate(date(i))).join(', ') +
          ' / Protected · ' +
          (r.protectedFields.map(([k, v]) => shortDate(date(k)) + ' ' + v).join(', ') || 'None');
        go.disabled = !picked().length;
        go.onclick = () => commit(r.next);
      } catch (err) {
        out.textContent = err.message;
      }
    }
    function redraw() {
      const src = from(),
        id = rows()[src]?.link15?.id;
      box.innerHTML = allowed()
        .filter((k) => k !== src)
        .map(
          (k) =>
            `<label class="pick14"><input type="checkbox" value="${k}" ${id && rows()[k]?.link15?.id === id ? 'checked' : ''}>${shortDate(date(k))}</label>`,
        )
        .join('');
      preview();
    }
    q('#sourceDay15').onchange = redraw;
    box.onchange = q('#resetDay15').onchange = preview;
    q('#sameDays15').onclick = () => {
      for (const b of box.querySelectorAll('input')) b.checked = (+b.value - from()) % 7 === 0;
      preview();
    };
    q('#unlink15').onclick = () => {
      const next = structuredClone(rows());
      for (const i of picked()) if (next[i]) delete next[i].link15;
      commit(next);
    };
    redraw();
  };
  q('#markers15').onclick = () => {
    show(
      `<p>Public milestone labels appear on their dates. Longer labels get a dated tick and key.</p>${allowed()
        .filter((i) => !rows()[i]?.private)
        .map(
          (i) =>
            `<label class="pick14">${shortDate(date(i))}<input maxlength="90" data-marker15="${i}" value="${esc(rows()[i]?.milestone15)}" placeholder="Registration ends"></label>`,
        )
        .join('')}<button id="saveMarkers15">Use milestones</button>`,
    );
    q('#saveMarkers15').onclick = () => {
      const next = structuredClone(rows());
      q('#tools13')
        .querySelectorAll('[data-marker15]')
        .forEach((b) => {
          const i = b.dataset.marker15;
          if (b.value.trim()) (next[i] ??= {}).milestone15 = b.value.trim();
          else if (next[i]) delete next[i].milestone15;
        });
      commit(next);
    };
  };
  q('#block15').onclick = () => {
    const selection = [...q('#tools13').querySelectorAll('.selectedBlock15')],
      initial = +(selection[0]?.dataset.y ?? -1),
      chosen = selection.map((b) => +b.dataset.x);
    const timed = allowed().filter((k) => blocks(rows()[k], e).some((t) => !t.cancelled && !t.s.fixed));
    if (!timed.length) {
      q('#warn13').textContent = 'Set start times on the sessions first.';
      return;
    }
    show(
      `<div class="tools14"><label>From<select id="blockFrom15">${opts(timed, initial >= 0 ? initial : timed[0])}</select></label><label>To<select id="blockTo15">${opts(allowed(), allowed().find((i) => i > (initial >= 0 ? initial : timed[0])) ?? timed[0])}</select></label><label>New start <input id="blockStart15" type="time"></label><label><input id="copyBlock15" type="checkbox"> Copy</label></div><div id="blocks15"></div><p id="blockReview15"></p><button id="runBlock15">Apply to table</button>`,
    );
    const box = q('#blocks15'),
      from = () => +q('#blockFrom15').value;
    function preview() {
      const indexes = [...box.querySelectorAll(':checked')].map((b) => +b.value),
        to = +q('#blockTo15').value,
        go = q('#runBlock15'),
        out = q('#blockReview15');
      go.disabled = true;
      try {
        const r = blockTransfer(
          rows(),
          e,
          from(),
          indexes,
          to,
          q('#blockStart15').value,
          q('#copyBlock15').checked,
        );
        out.textContent =
          shortDate(date(to)) +
          ' · ' +
          r.shifted
            .map((t) => t.name + ' ' + clock({ startTime: wall(t.a) }, date(to)))
            .concat(r.warnings)
            .join(' / ');
        go.disabled = false;
        go.onclick = () => {
          if (!r.warnings.length || confirm('Allow these overlaps?')) commit(r.next);
        };
      } catch (err) {
        out.textContent = err.message;
      }
    }
    function list() {
      box.innerHTML = blocks(rows()[from()], e)
        .map(
          (t) =>
            `<label class="pick14"><input type="checkbox" value="${t.i}" ${t.cancelled || t.s.fixed ? 'disabled' : from() !== initial || chosen.includes(t.i) ? 'checked' : ''}>${esc(t.name)} · ${clock({ startTime: wall(t.a) }, date(from()))}${t.s.fixed ? ' · Fixed' : ''}</label>`,
        )
        .join('');
      preview();
    }
    q('#blockFrom15').onchange = list;
    box.onchange =
      q('#blockTo15').onchange =
      q('#blockStart15').oninput =
      q('#copyBlock15').onchange =
        preview;
    list();
  };
}
export function laneFields(data, e) {
  const sundays = [];
  for (let d = shift(e.startDate, -new Date(e.startDate).getUTCDay()); d <= e.endDate; d = shift(d, 7))
    sundays.push(d);
  return `<label>Banner row<select data-choice="lane15">${['Automatic', 'Row 1', 'Row 2', 'Row 3', 'Row 4'].map((s, i) => `<option value="${i}" ${i === +data.lane15 ? 'selected' : ''}>${s}</option>`).join('')}</select></label><small class="cost15">${cost(data.lane15)}</small>
 <details><summary>Weeks that can use a different row</summary>${sundays.map((day) => `<label class="pick14"><input type="checkbox" data-free15="${day}" ${data.free15?.includes(day) ? 'checked' : ''}>Week of ${shortDate(day)}</label>`).join('')}</details>
 <label><input type="checkbox" data-choice="tracks15" ${data.tracks15 ? 'checked' : ''}> Print equal track times once</label>`;
}
export const cost = (n) =>
  +n > 1
    ? 'Reserves at least ' + (+n - 1) * 27 + ' px above the banner each week.'
    : 'No extra row space reserved.';
