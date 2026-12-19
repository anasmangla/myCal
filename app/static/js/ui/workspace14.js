import { el, esc, panel, close } from './planner.js';
import { shortDate, longDate, shift, endOfMonth, today } from '../features/schedule.js';
import { ordered } from '../features/planning.js';
import { readPreference, savePreference } from '../storage/cloud.js';
import { printOrder } from '../features/month14.js';
export function scopePreview(it, monthOnly) {
  const one = el('justOne'),
    out = document.createElement('div');
  out.className = 'scope14';
  one.parentElement.after(out);
  const here = it.occurrenceDate.slice(0, 7),
    e = it.event;
  const clear = () =>
    document.querySelectorAll('.scopeDate14').forEach((n) => n.classList.remove('scopeDate14'));
  const show = (kind) => {
    clear();
    const dates = [];
    for (
      let d = kind === 'future' ? it.occurrenceDate : e.startDate, i = 0;
      d <= e.endDate && i < 3661;
      d = shift(d, 1), i++
    ) {
      if (
        (kind === 'one' && d !== it.occurrenceDate) ||
        (monthOnly && !d.startsWith(here)) ||
        e.info?.program?.days?.[(Date.parse(d) - Date.parse(e.startDate)) / 86400000]?.gap
      )
        continue;
      if (
        e.recurrenceType === 'weekly' &&
        !e.recurrenceWeekdays.map(String).includes(String(new Date(d).getUTCDay()))
      )
        continue;
      dates.push(d);
    }
    const hits = new Set(dates);
    document
      .querySelectorAll('#calendarBody .day-cell')
      .forEach((n) => n.classList.toggle('scopeDate14', hits.has(n.dataset.date)));
    const groups = new Map();
    for (const d of dates) {
      const m = d.slice(0, 7);
      if (!groups.has(m)) groups.set(m, []);
      groups.get(m).push(+d.slice(-2));
    }
    out.innerHTML =
      '<strong>' +
      dates.length +
      ' scheduled date' +
      (dates.length === 1 ? '' : 's') +
      ' in this scope</strong>' +
      [...groups]
        .map(
          ([m, days]) =>
            '<div><b>' +
            esc(m) +
            (m === here ? '' : ' · Other month') +
            '</b> ' +
            days.map((x) => '<span>' + x + '</span>').join('') +
            '</div>',
        )
        .join('');
  };
  for (const [id, kind] of [
    ['justOne', 'one'],
    ['wholeSeries', 'all'],
    ['futureDates', 'future'],
    ['pickProgram', 'all'],
  ]) {
    const b = el(id);
    if (b) b.onmouseenter = b.onfocus = () => show(kind);
  }
  show('one');
  el('plannerDialog').addEventListener('close', clear, { once: true });
}

export function bindWorkspace(state, api) {
  const dock = el('day14'),
    table = el('table14'),
    root = el('calendarSheet'),
    original = api.day;
  let day = '',
    row = '',
    all = false,
    last = '',
    drag;
  const key = () => 'review14-' + state.doc.month + (state.doc.workingOn ? '-draft' : '');
  const saved = () => {
    try {
      return JSON.parse(readPreference(key(), 'null'));
    } catch {
      return null;
    }
  };
  const mark = (rev) => {
    if (JSON.stringify(saved()) !== JSON.stringify(rev)) savePreference(key(), JSON.stringify(rev));
    el('resume14').hidden = false;
  };
  api.location15=()=>({ day, row, all, table: !table.hidden, dock: !dock.hidden, filter: state.filter });
  api.restoreLocation15=p=>{prepare();day=p.day;row=p.row;all=p.all;table.hidden=!p.table;dock.hidden=!p.dock;draw();api.guide15(day)};
  const remember=()=>{mark(api.location15());api.guide15(day);api.visit15((table.hidden?'Day':'Rows')+' · '+shortDate(day))};
  const items = () => ordered(state.rows);
  const can = (d) => d && d.startsWith(state.doc.month);
  const focus = () => {
    const series = items().find((x) => x.occurrenceKey === row)?.seriesKey;
    const hits = new Set(
      items()
        .filter((x) => series && x.seriesKey === series)
        .map((x) => x.occurrenceKey),
    );
    root
      .querySelectorAll('[data-key]')
      .forEach((b) =>
        b.classList.toggle(
          'reviewHit14',
          hits.has(b.dataset.key) || (!!series && b.dataset.series === series),
        ),
      );
    root
      .querySelectorAll('.day-cell')
      .forEach((c) =>
        c.classList.toggle(
          'reviewDate14',
          !!day && c.dataset.date === day && (!dock.hidden || !table.hidden),
        ),
      );
    table
      .querySelectorAll('[data-line14]')
      .forEach((b) => b.classList.toggle('focus14', b.dataset.line14 === row));
  };
  function sync() {
    document.body.classList.toggle('pinned14', !dock.hidden && state.mode === 'grid');
    dock.hidden ? (el('pin14').ariaPressed = 'false') : (el('pin14').ariaPressed = 'true');
    el('list14').ariaPressed = String(!table.hidden);
    focus();if(!dock.hidden||!table.hidden)api.guide15?.(day);
  }
  function hide() {
    dock.hidden = table.hidden = true;
    row = day = '';
    sync();
  }
  function prepare() {
    api.leaveChecks?.();
    if (!el('proofDock').hidden) el('closeProof').click();
    if (state.mode !== 'grid') el('gridBtn').click();
  }
  function pick(d, k = '', log = true) {
    if (!can(d)) return;
    day = d;
    row = k;
    all = false;
    draw();
    if (log) remember();
  }
  const scroll = (d) =>
    root.querySelector('.day-cell[data-date="' + d + '"]')?.scrollIntoView({ block: 'nearest' });
  function draw() {
    if (last !== key()) {
      hide();
      last = key();
    }
    el('resume14').hidden = !saved();
    el('resume14').title = saved()?.checks
      ? 'Resume the last preflight check'
      : 'Resume saved date and review row';
    if (!can(day))
      day = can(state.activeDate) ? state.activeDate : can(today()) ? today() : state.doc.month + '-01';
    if (!dock.hidden) {
      const layer = (it) => (it?.program?.strip ? 0 : it?.program ? 1 : 2);
      const list = printOrder(state.doc, day, state.rows[day] || []).sort((a, b) => layer(a) - layer(b));
      const allowed = (i, j) =>
        list[i] && list[j] && layer(list[i]) === layer(list[j]) && layer(list[i]) !== 0;
      const top = dock.scrollTop;
      dock.innerHTML = `<header><b>Day editor</b><button id="dock15">Dock left</button><button id="unpin14" aria-label="Close day editor">×</button></header><div class="nav14"><button id="prev14" aria-label="Previous day" ${day.endsWith('-01') ? 'disabled' : ''}>‹</button><strong>${longDate(day)}</strong><button id="next14" aria-label="Next day" ${day === endOfMonth(state.doc.month) ? 'disabled' : ''}>›</button></div>
 <div class="tools14"><button id="new14">＋ Add</button><button id="note14">Notes</button><button id="details14">Day details</button></div>
 <p>${esc(state.dateNotes?.[day] || '')} ${esc(state.doc.cells[day]?.plainText || '')}</p>
 <div class="label14">Print order · Agenda stays chronological</div>
 ${list.map((it, i) => `${!i || layer(list[i - 1]) !== layer(it) ? '<div class="sectionLabel14">' + ['Date strips', 'Banners · order for this week', 'Daily entries'][layer(it)] + '</div>' : ''}<section data-pos14="${i}" draggable="${!!(allowed(i, i - 1) || allowed(i, i + 1))}"><span class="grip14" title="Drag to reorder">⠿</span><button class="event14" data-open14="${i}"><b>${esc(it.event.title)}</b><small>${esc([it.event.visibility === 'private' ? 'Private' : '', it.cancelled ? 'Cancelled' : '', it.when, it.location].filter(Boolean).join(' · '))}</small></button><div><button title="Earlier in print" data-delta="-1" ${allowed(i, i - 1) ? '' : 'disabled'}>↑</button><button title="Later in print" data-delta="1" ${allowed(i, i + 1) ? '' : 'disabled'}>↓</button></div>${it.program ? '<button class="sessions14">All sessions</button>' : ''}${(it.sessions || []).map((s) => '<small class="piece14">' + esc([s.private ? 'Private' : '', s.activity, s.when].filter(Boolean).join(' · ')) + '</small>').join('')}</section>`).join('') || '<p>No visible events on this date.</p>'}
 <div class="tools14"><button id="sort14">Reset to time order</button><button id="rows14">Review rows</button></div><small>Use ← or → to change dates. Banners stay above daily entries.</small>`;
      for (const e of state.doc.events.filter((t) => t.info?.holds14?.includes(day))) {
        const b = document.createElement('button');
        b.textContent = 'Private hold · ' + e.title;
        b.onclick = () => api.hold14({ event: e });
        dock.append(b);
      }
      const step = (n) => {
        pick(shift(day, n));
        scroll(day);
      };
      el('prev14').onclick = () => step(-1);
      el('next14').onclick = () => step(1);
      el('unpin14').onclick = () => {
        dock.hidden = true;
        if (table.hidden) row = '';
        sync();
      };
      el('note14').onclick = () => api.note(day);
      el('details14').onclick = () => original(day);
      el('new14').onclick = () => api.add(day);
      el('rows14').onclick = () => {
        table.hidden = false;
        all = false;
        draw();
        remember();
      };
      const reorder = (i, j) => {
        if (!api.editable() || i === j || !allowed(i, j)) return;
        if (layer(list[i]) === 1) {
          const sunday = shift(day, -new Date(day).getUTCDay());
          for (let n = 0; n < 7; n++) {
            const key = shift(sunday, n),
              stack = state.doc.settings.dayOrder?.[key];
            if (stack)
              state.doc.settings.dayOrder[key] = stack.filter(
                (id) => !list.some((x) => x.seriesKey === id && layer(x) === 1),
              );
          }
        }
        const order = list.map((x) => x.seriesKey);
        order.splice(j, 0, order.splice(i, 1)[0]);
        (state.doc.settings.dayOrder ??= {})[day] = order;
        api.save('event-print-order');
      };
      el('sort14').onclick = () => {
        if (api.editable()) {
          delete state.doc.settings.dayOrder?.[day];
          api.save('event-print-order');
        }
      };
      dock.querySelectorAll('[data-pos14]').forEach((n) => {
        const i = +n.dataset.pos14,
          t = list[i];
        n.querySelector('.event14').onclick = () => {
          row = t.occurrenceKey;
          remember();
          focus();
          api.openFromGrid(t);
        };
        n.oncontextmenu = (ev) => {
          ev.preventDefault();
          api.eventMenu(t, ev.clientX, ev.clientY);
        };
        if (t.program)
          n.querySelector('.sessions14').onclick = () => {
            api.programDialog(t);
            el('programQuick')?.querySelector('.openGrid13')?.click();
          };
        n.querySelectorAll('[data-delta]').forEach(
          (b) => (b.onclick = () => reorder(i, i + +b.dataset.delta)),
        );
        n.ondragstart = (e) => {
          drag = i;
          e.dataTransfer.setData('text/plain', t.event.title);
        };
        n.ondragover = (e) => {
          if (drag != null && allowed(drag, i)) e.preventDefault();
        };
        n.ondragend = () => (drag = null);
        n.ondrop = (e) => {
          e.preventDefault();
          if (drag != null) reorder(drag, i);
          drag = null;
        };
      });
      dock.scrollTop = top;
    }
    if (!table.hidden) {
      const rows = items().filter((x) => all || x.occurrenceDate === day),
        y = table.scrollTop;
      table.innerHTML = `<header><b>${all ? 'Month review' : shortDate(day)} · ${rows.length} entries</b><button id="sheet15">Edit cells · paste &amp; fill</button><button id="showAll14">${all ? 'Selected day' : 'All dates'}</button><button id="hideTable14">Close</button></header>
 ${rows.map((x) => `<div data-line14="${esc(x.occurrenceKey)}"><button><small>${shortDate(x.occurrenceDate)}</small><b>${esc(x.event.title)}</b><span>${esc(x.when)}</span><span>${esc(x.location)}</span></button><button>Edit</button></div>`).join('') || '<p>No matching entries.</p>'}`;
      el('sheet15').onclick=()=>api.editCells([...new Map([...rows].reverse().map(it=>[it.seriesKey,it])).values()].reverse());
      table.querySelectorAll('[data-line14]').forEach((n, i) => {
        const it = rows[i];
        n.children[0].onclick = () => {
          row = it.occurrenceKey;
          day = it.occurrenceDate;
          draw();
          scroll(day);
          remember();
        };
        n.children[1].onclick = () => {
          row = it.occurrenceKey;
          day = it.occurrenceDate;
          remember();
          api.openFromGrid(it);
        };
      });
      el('hideTable14').onclick = () => {
        table.hidden = true;
        row = '';
        sync();
      };
      el('showAll14').onclick = () => {
        all = !all;
        draw();
        remember();
      };
      table.scrollTop = y;
    }
    sync();
  }
  api.day = (d) => {
    if (can(d)) {
      prepare();
      dock.hidden = false;
      pick(d);
      scroll(d);
    } else original(d);
  };
  api.refresh14 = draw;
  api.leave14 = hide;
  el('pin14').onclick = () => {
    if (!dock.hidden) {
      el('unpin14').click();
      return;
    }
    api.day(can(state.activeDate)?state.activeDate:day || state.doc.month + '-01');
  };
  el('list14').onclick = () => {
    if (!table.hidden) {
      el('hideTable14').click();
      return;
    }
    prepare();
    all = true;
    table.hidden = false;
    draw();
    remember();
  };
  api.checkpoint14 = (checks) => {
    if (!el('checkDesk').hidden) mark({ checks });
  };
  el('resume14').onclick = () => {
    const rev = saved();
    if (!rev) return;
    if (rev.checks) return api.checkMonth(rev.checks);
    prepare();
    if (
      rev.filter &&
      state.filter !== rev.filter &&
      [...el('audienceFilter').options].some((x) => x.value === rev.filter)
    ) {
      el('audienceFilter').value = rev.filter;
      el('audienceFilter').dispatchEvent(new Event('change'));
    }
    day = rev.day;
    row = rev.row;
    all = rev.all;
    dock.hidden = !rev.dock;
    table.hidden = !rev.table;
    draw();
    scroll(day);
    table.querySelector('.focus14')?.scrollIntoView({ block: 'nearest' });
  };
  window.addEventListener(
    'keydown',
    (e) => {
      if (
        dock.hidden || e.target.id==='divider15' ||
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        e.shiftKey ||
        e.target.closest('input,select,textarea,[contenteditable=true]') ||
        document.querySelector('dialog[open],.modal.show') ||
        !['ArrowLeft', 'ArrowRight'].includes(e.key)
      )
        return;
      e.preventDefault();
      e.stopImmediatePropagation();
      el(e.key === 'ArrowLeft' ? 'prev14' : 'next14').click();
    },
    true,
  );
  root.addEventListener(
    'click',
    (e) => {
      if (table.hidden || e.target.closest('button,a,input')) return;
      const d = e.target.closest('.day-cell')?.dataset.date;
      if (can(d)) pick(d);
    },
    true,
  );
  el('proofBtn').addEventListener('click', hide, true);
}
