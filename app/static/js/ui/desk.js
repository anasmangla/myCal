import {selectTray} from './desk15.js';
import { el, esc, panel, close } from './planner.js';
import { shortDate, longDate, clock, shift, makeSchedule } from '../features/schedule.js';
import { ordered, series } from '../features/planning.js';
import { minutes, adjustTime, quickDraft, openIssues, shiftClashes } from '../features/workflow.js';
import { currentMonths } from '../storage/indexeddb.js';
import { flushed } from '../storage/persistence.js';
import { bindChecks } from './quality.js';
import { bindTable } from './event-table.js';
import { bindFiles } from './files.js';

const cell = (d) => el('calendarBody').querySelector('[data-date="' + d + '"]');
const set = (id, fn) => (el(id).onclick = fn);
export function bindDesk(state, api) {
  const bar = el('contextTools'),
    grid = el('calendarBody'),
    form = el('eventForm'),
    modal = el('eventModal'),
    config = api.desk.config;
  const doc = () => state.doc,
    selected = new Set();
  let week = -1,
    anchor,
    quick,
    drawerScroll = 0,
    duration = 0,
    month,
    tapDelay,
    span = 0;
  const items = () => series(state.rows);
  function selection() {
    return items().filter((it) => selected.has(it.seriesKey));
  }
  function clear() {
    quick = null;
    selected.clear();
    anchor = null;
    update();
  }
  function focusDay(day) {
    grid.querySelectorAll('.hotDate').forEach((c) => c.classList.remove('hotDate'));
    cell(day)?.classList.add('hotDate');
  }
  function size() {
    document.body.style.setProperty(
      '--drawerScale',
      String(Math.min(1, Math.max(0.5, (innerWidth - Math.max(430, innerWidth * 0.33) - 55) / 1100))),
    );
  }
  size();
  window.addEventListener('resize', size);
  function markWeek() {
    const rows = [...grid.querySelectorAll('.day-cell')];
    if (!rows.length) return;
    grid.classList.toggle('focusWeek', week >= 0);
    rows.forEach((c, i) => {
      if (i % 7 !== 0 || c.querySelector('.focusHandle')) return;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'no-print focusHandle';
      b.title = 'Expand this week or double-click a blank area';
      b.setAttribute('aria-label', 'Focus week ' + (1 + i / 7));
      b.innerHTML = '<i class="bi bi-arrows-expand"></i>';
      b.onclick = (e) => {
        e.stopPropagation();
        quick = null;
        week = week === i / 7 ? -1 : i / 7;
        update();
      };
      c.append(b);
    });
    grid.style.setProperty(
      '--weekRows',
      Array.from({ length: rows.length / 7 }, (_, i) => (i === week ? 'minmax(0,1fr)' : '36px')).join(' '),
    );
    rows.forEach((c, i) => c.classList.toggle('foldWeek', week >= 0 && Math.floor(i / 7) !== week));
    grid
      .querySelectorAll('.weekband')
      .forEach((n) => n.classList.toggle('foldWeek', week >= 0 && +n.style.gridRowStart !== week + 1));
  }
  function update() {
    if (!doc()) return;
    if (month !== doc().month) {
      month = doc().month;
      selected.clear();
      anchor = quick = null;
      week = -1;
    }
    markWeek();
    const count = openIssues(doc(), config).length;
    el('checkBadge').textContent = el('preflightCount').textContent = count;
    el('yearOverview').title = 'View all of ' + month.slice(0, 4);
    const list = selection(),
      keys = new Set(list.map((it) => it.seriesKey));

    const occurrences = new Set(
      ordered(state.rows)
        .filter((i) => keys.has(i.seriesKey))
        .map((i) => i.occurrenceKey),
    );
    grid.parentElement
      .querySelectorAll('[data-key]')
      .forEach((n) => n.classList.toggle('picked', occurrences.has(n.dataset.key)));
    if (quick && el('quickLine') && bar.dataset.day === quick) return;
    bar.hidden = !list.length && week < 0 && !quick;
    bar.dataset.day = quick || '';
    bar.innerHTML =
      (week >= 0
        ? '<button id="endFocus"><i class="bi bi-arrows-collapse"></i> Show full month</button>'
        : '') +
      (list.length
        ? `<strong>${list.length} selected</strong>${list.length>1?'<button id="pickGroup">Group as program</button>':''}<button id="pickEdit">Edit selected</button><button id="pickShift">Shift times</button><button id="pickHide">Hide this month</button><button id="pickClear">Clear selection</button>`
        : '');
    if (week >= 0)
      set('endFocus', () => {
        week = -1;
        update();
      });
    if (list.length) {
      set('pickClear', clear);
      if(list.length>1)set('pickGroup',()=>api.combine(list));set('pickEdit', () => api.bulk(list));
      set('pickShift', () => api.shiftTimes(list));
      set('pickHide', () => {
        if (
          !api.editable() ||
          !confirm(
            'Hide all dates of ' +
              list.length +
              ' selected events this month? Restore them in Settings → Hidden items.',
          )
        )
          return;
        for (const it of list) api.markHidden(it.isUsaJamaat ? 'usaJamaatSeries' : 'personal', it.seriesKey);
        selected.clear();
        api.save('bulk-hide');
      });
    }
    if (quick) {
      bar.insertAdjacentHTML(
        'beforeend',
        `<b>${shortDate(quick)}</b><input id="quickLine" aria-label="Quick event" placeholder="6 pm Family night @Mahdi" maxlength="225"><span id="quickHint" role="status"></span><button id="quickGo" class="primary">Review event</button><button id="quickClose" aria-label="Close quick add">×</button>`,
      );
      const q = el('quickLine'),
        hint = el('quickHint');
      function parse() {
        const draft = quickDraft(quick, q.value, config.venues);
        hint.textContent = draft
          ? [clock(draft), draft.location || 'No venue'].join(' · ')
          : q.value
            ? 'Enter a title and check the time.'
            : '';
        el('quickGo').disabled = !draft;
        return draft;
      }
      q.oninput = parse;
      q.onkeydown = (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          el('quickGo').click();
        }
        if (e.key === 'Escape') clear();
      };
      set('quickGo', () => {
        const draft = parse();
        if (draft) {
          clear();
          api.draft(draft);
        }
      });
      set('quickClose', clear);
      parse();
      q.focus();
    }
    api.refineSelection?.(bar,list,quick);selectTray(state,api,selected,list,update);if (api.checkActive?.()) api.renderChecks();
  }
  grid.addEventListener('select-strip',({detail})=>{quick=null;if(selected.has(detail))selected.delete(detail);else selected.add(detail);update()});api.selection13=selection;api.chooseEvents=items=>{quick=null;selected.clear();items.forEach(it=>selected.add(it.seriesKey));update()};api.updateDesk = update;
  api.exitDesk = () => {
    api.leaveChecks?.();
    quick = null;
    week = -1;
    selected.clear();
    anchor = null;
  };
  api.openFromGrid = (it) => {
    if (doc().settings.approved) return api.inspect(it);
    quick = null;
    clear();
    api.run('edit', it);
  };
  grid.addEventListener(
    'click',
    (e) => {
      clearTimeout(tapDelay);
      const node = e.target.closest('.event-chip,.weekband');
      if (node && (e.ctrlKey || e.metaKey || e.shiftKey)) {
        e.stopImmediatePropagation();
        e.preventDefault();
        quick = null;
        const row = ordered(state.rows).find((r) => r.occurrenceKey === node.dataset.key);
        if (!row) return;
        const key = row.seriesKey;
        if (e.shiftKey && anchor) {
          const all = items().map((i) => i.seriesKey),
            a = all.indexOf(anchor),
            b = all.indexOf(key);
          if (a >= 0) all.slice(Math.min(a, b), Math.max(a, b) + 1).forEach((k) => selected.add(k));
        } else selected.has(key) ? selected.delete(key) : selected.add(key);
        anchor = key;
        update();
        return;
      }
      const c = e.target.closest('.day-cell[data-in-month="true"]');
      if (
        !c ||
        node ||
        e.target.closest('button,a,input,select,textarea,img,.day-number,.cell-note-preview') ||
        doc().settings.approved ||
        api.checkActive?.()
      )
        return;
      e.stopImmediatePropagation();
      tapDelay = setTimeout(() => {
        if (!c.isConnected || modal.classList.contains('show') || el('plannerDialog').open) return;
        selected.clear();
        quick = c.dataset.date;
        state.activeDate = quick;
        focusDay(quick);
        update();
      }, 275);
    },
    true,
  );
  grid.addEventListener(
    'dblclick',
    (e) => {
      clearTimeout(tapDelay);
      const c = e.target.closest('.day-cell');
      if (!c || e.target.closest('button,a,input,select,textarea,img')) return;
      e.stopImmediatePropagation();
      quick = null;
      selected.clear();
      const next = Math.floor([...grid.querySelectorAll('.day-cell')].indexOf(c) / 7);
      week = week === next ? -1 : next;
      update();
    },
    true,
  );
  grid.addEventListener('keydown', (e) => {
    if (e.target.closest('input,textarea,select,[contenteditable]') || e.metaKey || e.ctrlKey || e.altKey)
      return;
    const day = e.target.closest('[data-date]')?.dataset.date || state.activeDate;
    if (!day) return;
    const delta = { ArrowUp: -7, ArrowDown: 7, ArrowLeft: -1, ArrowRight: 1 }[e.key];
    const key = e.key.toLowerCase();
    if (delta) {
      e.preventDefault();
      const target = shift(day, delta);
      if (target.startsWith(month)) {
        state.activeDate = target;
        cell(target)?.focus();
        focusDay(target);
      }
    } else if (key === 'n' || key === 'e') {
      e.stopPropagation();
      e.preventDefault();
      const entry =
        state.rows[day]?.find((i) => i.occurrenceKey === e.target.dataset.key) || state.rows[day]?.[0];
      if (key === 'n' || !entry) api.add(day);
      else if (state.rows[day].length > 1 && !e.target.dataset.key) api.day(day);
      else api.openFromGrid(entry);
    } else if (key === 'escape') {
      week = -1;
      clear();
    }
  });
  const openYear = async () => {
    await flushed();
    const months = await currentMonths(),
      year = doc().month.slice(0, 4);
    panel(
      'Calendar year · ' + year,
      `<p>Choose a month to open it. Counts show unresolved schedule checks.</p><div class="yearCards">${Array.from(
        { length: 12 },
        (_, i) => {
          const k = year + '-' + String(i + 1).padStart(2, '0'),
            d = months.get(k) || api.empty(k);
          if (k === doc().month) Object.assign(d, structuredClone(doc()));
          if (!months.has(k)) api.seed(d);
          const n = openIssues(d, config).length,
            name = new Date(k + '-01T12:00Z').toLocaleDateString('en-US', { month: 'long', timeZone: 'UTC' });
          const status =
            [
              d.settings.approved ? 'Approved' : '',
              d.settings.shared ? 'Shared r' + String(d.settings.shared.number).padStart(2, '0') : '',
            ]
              .filter(Boolean)
              .join(' · ') || 'Draft';
          return `<button data-yearmonth="${k}" class="${k === month ? 'currentMonth' : ''}"><b>${name}</b><span>${esc(status)}</span><small>${n} open</small></button>`;
        },
      ).join('')}</div>`,
      true,
    );
    document.querySelectorAll('[data-yearmonth]').forEach(
      (b) =>
        (b.onclick = () => {
          close();
          api.go(b.dataset.yearmonth);
        }),
    );
  };
  set('yearOverview', openYear);
  el('calendarTitle').addEventListener(
    'click',
    (e) => {
      e.preventDefault();
      e.stopImmediatePropagation();
      openYear();
    },
    true,
  );
  el('calendarTitle').title = 'View all months';
  el('calendarTitle').setAttribute('aria-label', 'View calendar year');
  const rename = document.createElement('button');
  rename.type = 'button';
  rename.className = 'no-print renameMonth';
  rename.innerHTML = '<i class="bi bi-pencil"></i>';
  rename.title = 'Edit month title';
  rename.setAttribute('aria-label', 'Edit month title');
  el('calendarTitle').after(rename);
  rename.onclick = () => {
    if (!api.editable()) return;
    el('calendarTitle').classList.add('d-none');
    el('calendarTitleInput').classList.remove('d-none');
    el('calendarTitleInput').focus();
  };
  el('calendarTitle').addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Enter') {
        e.stopImmediatePropagation();
        openYear();
      }
    },
    true,
  );
  function range() {
    const a = el('startDate').value,
      b = el('endDate').value,
      box = el('rangePreview');
    if (!a || !b || b < a) {
      box.hidden = true;
      el('lengthLock').hidden = true;
      return;
    }
    const n = Math.round((Date.parse(b) - Date.parse(a)) / 86400000) + 1;
    const weekdays = [...document.querySelectorAll('#weekdayCheckboxes input:checked')].map((i) => +i.value);
    const includes = (d) => !weekdays.length || weekdays.includes(new Date(d + 'T00:00Z').getUTCDay());
    const shown = Array.from({ length: Math.min(n, 3661) }, (_, i) => shift(a, i)).filter(includes);
    box.hidden = n === 1;
    el('lengthLock').hidden = n === 1 || !!weekdays.length;
    box.textContent =
      shortDate(a) +
      ' – ' +
      shortDate(b) +
      ' · ' +
      shown.length +
      (weekdays.length ? ' occurrences' : ' days') +
      (a.slice(0, 7) !== b.slice(0, 7) ? ' · Spans months' : '');
    grid
      .querySelectorAll('.day-cell')
      .forEach((c) =>
        c.classList.toggle(
          'rangeSelected',
          c.dataset.date >= a && c.dataset.date <= b && includes(c.dataset.date),
        ),
      );
  }
  el('durationTools').insertAdjacentHTML(
    'beforebegin',
    '<div class="col-12" id="rangePreview" hidden></div><label class="col-12" id="lengthLock" hidden><input id="holdSpan" type="checkbox"> Keep the same number of days when moving the start</label>',
  );
  el('startDate').addEventListener('change', () => {
    if (el('holdSpan').checked && span > 0 && el('startDate').value)
      el('endDate').value = shift(el('startDate').value, span);
  });
  el('endDate').addEventListener('change', () => {
    span = Math.round((Date.parse(el('endDate').value) - Date.parse(el('startDate').value)) / 86400000);
  });
  el('holdSpan').onchange = () => {
    span = Math.round((Date.parse(el('endDate').value) - Date.parse(el('startDate').value)) / 86400000);
  };
  form.addEventListener('change', range);
  modal.addEventListener('shown.bs.modal', range);
  modal.addEventListener('hidden.bs.modal', () =>
    grid.querySelectorAll('.rangeSelected').forEach((c) => c.classList.remove('rangeSelected')),
  );
  set('flowEdit', () => {
    api.leaveChecks();
    el('gridBtn').click();
  });
  set('flowCheck', () => api.checkMonth());

  document.addEventListener('datepreview', ({ detail: { item, dest, x, y } }) => {
    const hint = el('dragHint');
    hint.hidden = !dest;
    if (!dest) return;
    const day = dest.dataset.date || dest.dataset.day;
    const rows = day ? (state.rows[day] || []).filter((r) => r.seriesKey !== item.seriesKey) : [];
    const conflicts = day ? shiftClashes(state.rows, item, day, config) : [];
    hint.textContent = day
      ? [
          longDate(day),
          rows.length ? rows.map((r) => r.when + ' · ' + r.event.title).join('\n') : 'No other events',
          conflicts.length ? 'Time overlap · ' + conflicts.length : '',
        ]
          .filter(Boolean)
          .join('\n')
      : 'Next month · Choose a day after dropping';
    hint.style.left = Math.max(8, Math.min(innerWidth - 325, x + 18)) + 'px';
    hint.style.top = Math.max(10, Math.min(innerHeight - 182, y + 19)) + 'px';
  });
  api.startDrawer = (source, date, payload) => {
    const it = state.rows[date]?.find(
      (i) => (source.id && i.event.id === source.id) || i.seriesKey === source.info?.national,
    );
    el('drawerDetails').hidden = !it;
    if (it)
      set('drawerDetails', () => {
        modal.querySelector('[data-bs-dismiss]').click();
        api.inspect(it);
      });
    drawerScroll = scrollY;
    duration = 0;
    span = Math.round((Date.parse(el('endDate').value) - Date.parse(el('startDate').value)) / 86400000);
    el('holdSpan').checked = span > 0 && source.recurrenceType !== 'weekly';
    form.dataset.again = '';
    form.dataset.saved = '';
    document.body.classList.add('drafting');
    focusDay(date);
    el('sameVenue').checked = false;
    el('saveMore').disabled = !!api.afterDrawer;
    paintTime();
  };
  modal.addEventListener('shown.bs.modal', () => {
    const c = grid.querySelector('.hotDate');
    if (c && (c.getBoundingClientRect().top < 85 || c.getBoundingClientRect().bottom > innerHeight))
      c.scrollIntoView({ block: 'center' });
    el('title').focus({ preventScroll: true });
  });
  modal.addEventListener('hidden.bs.modal', () => {
    document.body.classList.remove('drafting');
    focusDay(null);
    scrollTo(0, drawerScroll);
    const callback = api.afterDrawer;
    api.afterDrawer = null;
    if (callback) queueMicrotask(() => callback(form.dataset.saved === 'true'));
  });
  set('saveMore', () => {
    form.dataset.again = 'yes';
    form.requestSubmit();
    form.dataset.again = '';
  });
  function paintTime() {
    document
      .querySelectorAll('[data-span]')
      .forEach((b) => b.setAttribute('aria-pressed', String(duration > 0 && +b.dataset.span === duration)));
    if (!duration) return;
    const t = el('startTime').value,
      end = t ? adjustTime(t, duration) : '';
    el('endTime').value = end || '';
    if (end === null) {
      el('eventValidation').textContent = 'Duration crosses midnight. Set an end date and time manually.';
      el('eventValidation').classList.remove('d-none');
    }
  }
  document.querySelectorAll('[data-span]').forEach(
    (b) =>
      (b.onclick = () => {
        duration = +b.dataset.span;
        if (!duration) el('endTime').value = '';
        paintTime();
        if (!el('startTime').value) el('startTime').focus();
      }),
  );
  el('startTime').addEventListener('input', paintTime);
  el('endTime').addEventListener('input', () => {
    duration = 0;
    paintTime();
  });
  bindChecks(state, api, focusDay);
  bindTable(state, api);
  bindFiles(state, api);
}
