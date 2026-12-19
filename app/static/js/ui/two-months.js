import { matchup } from '../features/team-marks.js';

import { el, esc, close, panel } from './planner.js';
import { shift, endOfMonth, makeSchedule, shortDate } from '../features/schedule.js';
import { adjacent, inherited } from '../features/planning.js';
import { offsetOf, singleDay } from '../features/program.js';
import { currentMonths, importMonths, projections } from '../storage/indexeddb.js';
import { flushed } from '../storage/persistence.js';
import { waitForServer } from '../storage/cloud.js';
import { normalizeEvent } from '../models/event-model.js';

export async function twoMonths(state, api, offset = 1) {
  const start = state.doc.month;
  if (state.doc.workingOn) return alert('Return to the approved original before using two months.');
  await flushed();
  await waitForServer();
  const saved = await currentMonths(),
    months = [start, adjacent(start, offset)].sort();
  const docs = months.map((k) => {
    const d = structuredClone(saved.get(k) || api.empty(k));
    if (!saved.has(k)) api.seed(d);
    return d;
  });
  const items = [];
  function render(doc, index) {
    const rows = makeSchedule(doc, state.filter),
      first = doc.month + '-01',
      day = new Date(first).getUTCDay();
    return `<article><h3>${esc(doc.title)} ${doc.settings.approved ? '· Approved' : ''}</h3><section class="dualGrid">${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((t) => '<b>' + t + '</b>').join('')}
 ${Array.from({ length: 42 }, (_, i) => {
   const date = shift(first, i - day);
   if (!date.startsWith(doc.month)) return '<div class="otherMonth"></div>';
   return `<div data-dropdate="${date}" data-page13="${index}"><strong>${+date.slice(-2)}</strong>${(
     rows[date] || []
   )
     .map((it) => {
       const j = items.push({ it, index }) - 1;
       return `<button type="button" draggable="true" data-dual="${j}" title="${esc(it.displayText)}">${matchup(it.event)}${it.cancelled ? 'Cancelled · ' : ''}${it.event.visibility === 'private' ? 'Private · ' : ''}${esc(it.event.title)}</button>`;
     })
     .join('')}</div>`;
 }).join('')}</section></article>`;
  }
  const win = panel(
    'Two months',
    `<div class="dualHead"><button id="before13">‹ Previous & current</button><span>${esc(state.filter)} · Drag an event, or select it and click a date in the other month.</span><button id="after13">Current & next ›</button></div><div class="dualPane">${docs.map(render).join('')}</div><div id="review13" role="status"></div>`,
    true,
  );
  win.classList.add('dualMode');
  const clean = () => win.classList.remove('dualMode');
  win.addEventListener('close', clean, { once: true });
  el('before13').onclick = () => twoMonths(state, api, -1);
  el('after13').onclick = () => twoMonths(state, api, 1);
  const pane = win.querySelector('.dualPane'),
    review = el('review13');
  let chosen;
  function pick(n) {
    pane.querySelectorAll('.picked13').forEach((b) => b.classList.remove('picked13'));
    n.classList.add('picked13');
    chosen = items[n.dataset.dual];
    review.textContent = chosen.it.event.title + ' · Pick a date in the other month.';
  }
  function target(cell) {
    if (!chosen || !cell) return;
    const { it, index } = chosen,
      k = +cell.dataset.page13,
      d = cell.dataset.dropdate,
      src = docs[index],
      dest = docs[k],
      e = it.event,
      built = it.isUsaJamaat || !!e.league;
    if (k === index) {
      review.textContent = 'Choose a date in the other month.';
      return;
    }
    if (dest.settings.approved) {
      review.textContent = 'The destination is approved. Choose another month.';
      return;
    }
    const from = e.startDate,
      shiftBy = offsetOf(it.occurrenceDate, d),
      first = shift(from, shiftBy),
      last = shift(e.endDate, shiftBy);
    const multi = from !== e.endDate,
      local = !built && multi;
    const conflicts = makeSchedule(dest)[d] || [];
    review.innerHTML = `<div><strong>${esc(e.title)} · ${shortDate(it.occurrenceDate)} → ${shortDate(d)}</strong><p>${local ? 'Whole series · ' + first + ' – ' + last : built ? 'This occurrence · A local copy will be created.' : 'One event'} ${conflicts.length ? ' · Also on this date · ' + esc(conflicts.map((x) => x.event.title).join(', ')) : ''}</p></div><div class="panelActions"><button id="dualCancel">Cancel</button><button id="dualCopy">Duplicate</button><button id="dualMove" class="primary" ${src.settings.approved ? 'disabled' : ''}>Move</button></div>`;
    el('dualCancel').onclick = () => {
      review.replaceChildren();
      chosen = null;
      pane.querySelectorAll('.picked13').forEach((b) => b.classList.remove('picked13'));
    };
    async function commit(copy) {
      try {
        review.querySelectorAll('button').forEach((b) => (b.disabled = true));
        const db = new Map([...saved].map(([m, v]) => [m, structuredClone(v)])),
          updates = new Map();
        for (const doc of docs) if (!db.has(doc.month)) db.set(doc.month, structuredClone(doc));
        function stage(doc) {
          const changed = projections(doc, db);
          for (const [m, r] of changed) {
            updates.set(m, r);
            db.set(m, r);
          }
        }
        if (!copy) {
          const source = structuredClone(src);
          if (built) {
            const hidden = (source.settings.hiddenMeta ??= {});
            (hidden[it.isUsaJamaat ? 'usaJamaatOccurrences' : 'personal'] ??= []).push(it.occurrenceKey);
          } else source.events = source.events.filter((x) => x.id !== e.id);
          stage(source);
        }
        const target = structuredClone(db.get(dest.month));
        const base = built ? singleDay(e, it.occurrenceDate) : e;
        const next = normalizeEvent({
          ...base,
          id: copy || built ? crypto.randomUUID() : e.id,
          info: copy || built ? inherited(base.info) : base.info,
          labels: built ? {} : e.labels,
          startDate: built ? d : first,
          endDate: built ? d : last,
          recurrenceWeekdays: (e.recurrenceWeekdays || []).map((v) => String((((+v + shiftBy) % 7) + 7) % 7)),
        });
        if (built) next.info.cancelled = it.cancelled;
        target.events = target.events.filter((x) => x.id !== next.id);
        target.events.push(next);
        stage(target);
        await flushed();
        const fresh = await currentMonths();
        for (const [m] of updates)
          if (fresh.get(m)?.updatedAt !== saved.get(m)?.updatedAt || fresh.get(m)?.settings.approved)
            throw Error('Month changed or locked. Reopen Two months.');
        await importMonths([...updates.values()]);
        await waitForServer();
        clean();
        close();
        await api.go(dest.month);
        api.notice((copy ? 'Duplicated' : 'Moved') + ' · ' + e.title + ' · ' + shortDate(d));
      } catch (err) {
        review.textContent = err.message;
      }
    }
    el('dualCopy').onclick = () => commit(true);
    el('dualMove').onclick = () => commit(false);
  }
  pane.ondragstart = (ev) => {
    const b = ev.target.closest('[data-dual]');
    if (b) {
      pick(b);
      ev.dataTransfer.setData('text/plain', b.textContent);
    }
  };
  pane.ondragover = (ev) => {
    if (!chosen) return;
    ev.preventDefault();
    pane.querySelector('.target13')?.classList.remove('target13');
    ev.target.closest('[data-dropdate]')?.classList.add('target13');
  };
  pane.ondrop = (ev) => {
    ev.preventDefault();
    target(ev.target.closest('[data-dropdate]'));
  };
  pane.onclick = (ev) => {
    const b = ev.target.closest('[data-dual]'),
      c = ev.target.closest('[data-dropdate]');
    if (b && (!chosen || items[b.dataset.dual].index === chosen.index)) pick(b);
    else target(c);
  };
}
