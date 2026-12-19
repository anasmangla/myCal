import {holidayPreview} from './month14.js';
import {singleDay} from '../features/program.js';
import { el, esc, panel, close } from './planner.js';
import { flash } from './toasts.js';
import { enableEventDrag } from './drag.js';
import { readPreference, savePreference, waitForServer } from '../storage/cloud.js';
import { currentMonths, importMonths } from '../storage/indexeddb.js';
import { flushed } from '../storage/persistence.js';
import { normalizeEvent } from '../models/event-model.js';
import { usaJamaatSeriesLookup } from '../features/usa-jamaat.js';
import { shift, endOfMonth, shortDate, longDate, makeSchedule, clock } from '../features/schedule.js';
import {
  adjacent,
  dayDelta,
  parseLine,
  weekdayDates,
  checks,
  series,
  validDay,
  inherited,
  nationalFields,
  rangeFits,
} from '../features/planning.js';
import { bindEditions } from './editions.js';

const uid = () => crypto.randomUUID(),
  clone = structuredClone;
const glyph = (i) => `<i aria-hidden="true" class="bi bi-${i}"></i>`;
const btn = (id, text, icon, main = false) =>
  `<button type="button" id="${id}" class="${main ? 'primary' : ''}">${icon ? glyph(icon) + ' ' : ''}${text}</button>`;
const bar = (...parts) => '<div class="panelActions studioBar">' + parts.join('') + '</div>';
const field = (id, text, v = '', type = 'text', attrs = '') =>
  `<label>${text}<input type="${type}" id="${id}" value="${esc(v)}" ${attrs}></label>`;
const value = (id) => el(id).value.trim(),
  on = (id, fn) => (el(id).onclick = fn);
const cards = (arr, render, none) => arr.map(render).join('') || `<p class="studioEmpty">${none}</p>`;
const steps = [
  ['revised14','file-diff','Revised organizer list','Match IDs and accept individual changes'],
  ['exclusions14','slash-circle','Exclusions','Skip a date, year or source series'],
  ['removed14','trash3','Deleted events','Recover an event and its sessions'],
  ['templates', 'collection', 'Event templates', 'Start with a saved event'],
  ['forward', 'calendar2-plus', 'Carry forward', 'Choose from the previous month'],
  ['dates', 'calendar3', 'Multiple dates', 'One title, different times'],
  ['paste', 'clipboard-plus', 'Paste a list', 'Review a row for each event'],
  ['park', 'inbox', 'Undated events', 'Schedule your planning tray'],
  ['rules', 'calendar2-week', 'Weekday rules', 'Preview six upcoming dates'],
  ['venues', 'geo-alt', 'Venue book', 'Rooms and arrival details'],
  ['limits', 'alarm', 'Room & travel checks', 'Set time between bookings'],
  ['pins', 'pin-angle', 'Right-click favorites', 'Pin up to three actions'],
  ['revisions', 'arrow-left-right', 'National revisions', 'Review local overrides'],
  ['branding', 'image', 'Community layout', 'Name, logo and contact line'],
  ['translations', 'translate', 'Print titles & Urdu', 'Approve translations for this month'],
];
const pinLabels = {
  edit: 'Edit event',
  move: 'Move',
  duplicate: 'Duplicate',
  copy: 'Copy',
  note: 'Day notes',
  add: 'Add another',
  details: 'View details',
  template: 'Save template',
  cancel: 'Cancel or reinstate',
  hide: 'Hide',
  remove: 'Remove',
};
export function bindStudio(state, api) {
  let config = {};
  try {
    config = JSON.parse(readPreference('desk', '{}')) || {};
  } catch {}
  config.venues ??= [
    { name: 'Baitul Majeed', address: '5071 Harris Hill Rd, Clarence, NY' },
    { name: 'Masjid Mahdi', address: '9610 Colvin Blvd, Niagara Falls, NY 14304' },
  ];
  config.templates ??= [];
  config.pins ??= [];
  const doc = () => state.doc,
    month = () => doc().month,
    start = () => month() + '-01',
    last = () => endOfMonth(month());
  const editable = () => {
    if (!doc().settings.approved) return true;
    flash('Approved month. Choose Unlock month before editing.', 'warning');
    return false;
  };
  api.editable = editable;
  const settings = (patch) => {
    const next = { ...config, ...patch };
    const json = JSON.stringify(next);
    if (new Blob([json]).size > 640000) {
      alert('Reduce the logo size or remove unused templates.');
      return false;
    }
    Object.assign(config, patch);
    savePreference('desk', json);
    api.refresh();
    return true;
  };
  const tools = {};
  function view(title, html, wide = true) {
    panel(
      title,
      '<div class="studioBody">' +
        html +
        '<p id="deskError" class="deskError" role="alert"></p></div>' +
        bar(btn('deskBack', 'Planning tools', 'arrow-left')),
      wide,
    );
    on('deskBack', hub);
  }
  const fail = (text) => {
    if (el('deskError')) {
      el('deskError').textContent = text;
      el('deskError').scrollIntoView({ block: 'nearest' });
    } else flash(text, 'danger');
  };
  const line = (body, actions = '') =>
    '<div class="studioLine"><div>' + body + '</div><div class="panelActions">' + actions + '</div></div>';
  function hub() {
    panel(
      'Planning tools',
      `<p class="eyebrow">${esc(doc().title)} · Choose a task</p><div class="taskCards">${steps.map(([id, icon, title, sub]) => `<button data-tool="${id}">${glyph(icon)}<span><b>${title}</b><small>${sub}</small></span></button>`).join('')}</div>`,
      true,
    );
    document.querySelectorAll('[data-tool]').forEach((b) => (b.onclick = () => tools[b.dataset.tool]()));
  }
  on('planTools', hub);
  api.tools = tools;
  api.desk={config,settings,personalize,eventInfo};
  const eventAt = (e, day, time = e.startTime || '') =>
    normalizeEvent({
      ...e,
      id: uid(),
      startDate: day,
      endDate: day,
      startTime: time,
      endTime: '',
      allDay: !time,
      timePending: !time,
      recurrenceType: 'none',
      recurrenceWeekdays: [],
      labels: {},
      info: inherited(e.info),
    });
  // Project related months before writing so a locked destination cannot be overwritten.
  async function batch(additions, mutate = null, target = month()) {
 if(doc().workingOn&& (target!==month()||additions.some(e=>!e.startDate.startsWith(month())||!e.endDate.startsWith(month()))))return alert('Finish the correction before a multi-month import.');
    if (!editable()) return;
    try {
      await flushed();
      const latest = await currentMonths(),
        updates = new Map();
      const get = (k) => {
        if (!updates.has(k)) {
          const d = clone(k === month() ? doc() : latest.get(k) || api.empty(k));
          if (d.settings.approved) throw Error('Unlock ' + k + ' before changing it.');
          api.seed(d);
          updates.set(k, d);
        }
        return updates.get(k);
      };
      if (mutate) mutate(get(month()), get);
      for (const e of additions){
        for(let k=e.startDate.slice(0,7);k<=e.endDate.slice(0,7);k=adjacent(k,1)){
          get(k).events.push(clone(e))
        }
      }
      if (updates.size === 1 && updates.has(month()) && target === month()) {
        state.doc = updates.get(month());
        close();
        api.save('event-batch');
        return;
      }
      await importMonths([...updates.values()]);
      close();
      await api.go(target);
      flash('Updated ' + updates.size + ' calendar months.');
    } catch (e) {
      fail(e.message);
    }
  }
  const inMonth = (d) => validDay(d) && d.startsWith(month());
  function preview(rows, heading, select = false) {
    if (!rows.length) return fail('Add at least one date.');
    view(
      heading,
      `<p>Review dates and times in Buffalo time. Uncheck rows to skip them. Correct highlighted entries before saving.</p>
   <div class="planRows"><div class="planRow"><span></span><b>Date</b><b>Time</b><b>Title</b><b>Venue</b></div>${rows
     .map(
       (
         r,
         i,
       ) => `<div class="planRow ${r.invalid ? 'badRow' : ''}" data-row="${i}"><input type="checkbox" aria-label="Include row ${i + 1}" ${r.skip ? '' : 'checked'}>
   <input type="date" aria-label="Date ${i + 1}" value="${validDay(r.day) ? r.day : ''}"><input type="time" aria-label="Time ${i + 1}" value="${esc(r.time || '')}">
   <input aria-label="Title ${i + 1}" maxlength="200" value="${esc(r.title)}"><input aria-label="Venue ${i + 1}" value="${esc(r.location || '')}">${r.hint || r.invalid ? `<small>${esc(r.hint || 'Check this line • ' + r.raw)}</small>` : ''}</div>`,
     )
     .join('')}</div>${bar(btn('applyRows', 'Add selected events', 'plus-lg', true))}`,
    );
    const nodes = [...document.querySelectorAll('.planRows [data-row]')];
    nodes.forEach(
      (n) =>
        (n.oninput = (e) => {
          if (e.target.type !== 'checkbox') {
            n.classList.remove('badRow');
            n.querySelector('small')?.remove();
          }
        }),
    );
    on('applyRows', async () => {
      const events = [];
      for (const [i, n] of nodes.entries()) {
        const [ok, d, t, name, loc] = n.querySelectorAll('input');
        if (!ok.checked) continue;
        if (!validDay(d.value) || !name.value.trim() || n.classList.contains('badRow')) {
          n.classList.add('badRow');
          return fail('Fix or skip row ' + (i + 1) + '.');
        }
        const r = rows[i],
          e = eventAt(r.event || {}, d.value, t.value);
        e.title = name.value.trim();
        e.location = loc.value.trim();
        if (r.event?.endTime && t.value === r.event.startTime) e.endTime = r.event.endTime;
        if (r.event && !t.value && r.event.timePending === false) e.timePending = false;
        if (r.span) e.endDate = shift(e.startDate, r.span);
        if (e.startDate.slice(0, 7) !== e.endDate.slice(0, 7))
          return fail('This range crosses months. Add it using Add event.');
        events.push(e);
      }
      if (!events.length) return fail('Select one or more rows.');
      el('applyRows').disabled = true;
      await batch(events);
      if (el('applyRows')) el('applyRows').disabled = false;
    });
  }
  tools.paste = () => {
    view(
      'Paste a list',
      `<p>One event per line. Use a date, optional time and title. Dates without a year use ${month().slice(0, 4)}.</p><textarea id="pasteLines" rows="9" placeholder="${month()}-08 6:30 PM Family night&#10;${Number(month().slice(-2))}/19, 14:00, Volunteer meeting"></textarea>${bar(btn('parseRows', 'Preview rows', 'list-check', true))}`,
    );
    on('parseRows', () =>
      preview(
        value('pasteLines')
          .split(/\r?\n/)
          .filter((x) => x.trim())
          .map((raw) => ({ ...parseLine(raw, month()), raw })),
        'Check pasted events',
      ),
    );
  };
  const basic = () =>
    `<div class="deskGrid">${field('batchName', 'Event title', '', 'text', 'maxlength="200"')}${field('batchTime', 'Default time', '', 'time')}${field('batchPlace', 'Venue')}</div>`;
  const rowFor = (day) => ({
    day,
    title: value('batchName'),
    time: value('batchTime'),
    location: value('batchPlace'),
  });
  tools.dates = () => {
    const dates = Array.from({ length: +last().slice(-2) }, (_, i) => shift(start(), i));
    view(
      'Choose dates · ' + month(),
      basic() +
        `<div class="pickDays">${'Sun Mon Tue Wed Thu Fri Sat'
          .split(' ')
          .map((x) => '<b>' + x + '</b>')
          .join(
            '',
          )}${dates.map((d, i) => `<button data-multi="${d}" aria-pressed="false" ${i ? '' : 'style="grid-column:' + (new Date(d + 'T00:00Z').getUTCDay() + 1) + '"'}>${i + 1}</button>`).join('')}</div>` +
        bar(btn('dateRows', 'Review individual times', 'clock', true)),
      false,
    );
    document
      .querySelectorAll('[data-multi]')
      .forEach((b) => (b.onclick = () => (b.ariaPressed = b.ariaPressed === 'true' ? 'false' : 'true')));
    on('dateRows', () =>
      preview(
        [...document.querySelectorAll('[data-multi][aria-pressed=true]')].map((b) => rowFor(b.dataset.multi)),
        'Review individual times',
      ),
    );
  };
  tools.rules = () => {
    view(
      'Repeat by weekday',
      basic() +
        `<div class="deskGrid">${field('ruleStart', 'Start on', start(), 'date')}<label>Weekday<select id="ruleDay">${'Sunday Monday Tuesday Wednesday Thursday Friday Saturday'
          .split(' ')
          .map((d, i) => `<option value="${i}">${d}</option>`)
          .join(
            '',
          )}</select></label></div><div class="rulePositions">${['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Last'].map((t, i) => `<label><input type="checkbox" value="${i === 5 ? -1 : i + 1}" ${i === 0 || i === 2 ? 'checked' : ''}> ${t}</label>`).join('')}</div><div class="dateExamples" id="nextSix"></div>` +
        bar(btn('rulePreview', 'Review next six dates', 'calendar2-week', true)),
    );
    const show = () => {
      const dates = weekdayDates(
        value('ruleStart'),
        +value('ruleDay'),
        [...document.querySelectorAll('.rulePositions :checked')].map((n) => +n.value),
      );
      el('nextSix').textContent =
        dates.map(longDate).join('   •   ') || 'Choose a start date and at least one position.';
      return dates;
    };
    show();
    el('nextSix').closest('.studioBody').onchange = show;
    on('rulePreview', () => holidayPreview(state,show().map(rowFor),rows=>preview(rows, 'Add the next six dates')).catch(e=>fail(e.message)));
  };
  tools.forward = async () => {
    const key = adjacent(month(), -1);
    await flushed();
    const prev = (await currentMonths()).get(key) || api.empty(key);
    api.seed(prev);
    const list = series(makeSchedule(prev)).filter(
      (it) =>
        !it.isUsaJamaat &&
        !it.event.league &&
        !it.event.federalHoliday &&
        !it.event.info?.national &&
        !it.event.info?.cancelled &&
        !it.event.info?.once &&
        !/holiday|no classes|cancelled/i.test(it.event.title),
    );
    if (!list.length)
      return view(
        'Carry forward',
        '<p>No eligible local events in ' +
          key +
          '. One-off events, holidays and cancellations stay behind.</p>',
        false,
      );
    const exceptions = makeSchedule(doc());
    preview(
      list.map((it) => {
        const e = it.event;
        const day = [last(), month() + it.occurrenceDate.slice(7)].sort()[0];
        const holiday = exceptions[day]?.some((x) => x.event.federalHoliday);
        return {
          day,
          title: e.title,
          time: e.startTime,
          location: e.location,
          event: e,
          skip: true,
          span: e.recurrenceType === 'weekly' ? 0 : dayDelta(e.startDate, e.endDate),
          hint:
            shortDate(it.occurrenceDate) +
            ' → ' +
            shortDate(day) +
            (holiday ? ' · Federal holiday' : '') +
            (e.recurrenceType === 'weekly' ? ' · First date only' : ''),
        };
      }),
      'Carry forward from ' + key,
      true,
    );
  };
  function showTemplates() {
    view(
      'Event templates',
      `<p>Save an event as a template from its right-click menu. Each use asks for a fresh date and time.</p>` +
        cards(
          config.templates,
          (e, i) =>
            line(
              `<b>${esc(e.title)}</b><small>${esc([e.location, e.audience].filter(Boolean).join(' · '))}</small>`,
              btn('useT' + i, 'Use', 'plus') + btn('delT' + i, 'Delete', 'trash3'),
            ),
          'No templates saved.',
        ) +
        bar(btn('blankTemplate', 'New template', 'plus-lg', true)),
    );
    on('blankTemplate', () => api.template({ title: '' }));
    config.templates.forEach((e, i) => {
      on('delT' + i, () => {
        if (confirm('Delete this template?')) {
          settings({ templates: config.templates.filter((_, j) => j !== i) });
          showTemplates();
        }
      });
      on('useT' + i, () => {
        if (!editable()) return;
        view(
          'Use template',
          `<h3>${esc(e.title)}</h3><div class="deskGrid">${field('useDay', 'Event date', '', 'date', `min="${start()}" max="${last()}"`)}${field('useTime', 'Start time', '', 'time')}<label>Without time<select id="useTiming"><option value="">Choose…</option><option value="day">All day</option><option value="tba">Time to be announced</option></select></label></div>` +
            bar(btn('draftT', 'Open event', 'pencil', true)),
          false,
        );
        on('draftT', () => {
          const d = value('useDay'),
            t = value('useTime');
          if (!inMonth(d) || (!t && !value('useTiming')))
            return fail('Pick a date in this month and confirm the timing.');
          const draft = eventAt(e, d, t);
          draft.id = '';
          draft.timePending = !t && value('useTiming') === 'tba';
          close();
          api.draft(draft);
        });
      });
    });
  }
  tools.templates = showTemplates;
  api.template = (e) => {
    view(
      'Save a template',
      `<div class="deskGrid">${field('tTitle', 'Title', e.title)}${field('tPlace', 'Venue', e.location)}<label>Audience<select id="tAudience">${el('audience').innerHTML}</select></label><label>Notes<textarea id="tNotes">${esc(api.editNotes(e))}</textarea></label></div><p>Dates and times are left blank.</p>` +
        bar(btn('saveT', 'Save template', 'check-lg', true)),
      false,
    );
    el('tAudience').value = e.audience || 'Unspecified';
    on('saveT', () => {
      if (!value('tTitle')) return fail('Enter a title.');
      if (
        settings({
          templates: [
            ...config.templates,
            {
              title: value('tTitle'),
              location: value('tPlace'),
              audience: value('tAudience'),
              notes: value('tNotes'),
              color: e.color,
              visibility: e.visibility,
              info: inherited(e.info),
            },
          ],
        })
      )
        showTemplates();
    });
  };
  tools.venues = (idx = -1) => {
    const v = config.venues[idx] || {};
    view(
      'Private venue book',
      '<p>Pick a saved venue in the event editor. Only the venue name goes in the public location field.</p>' +
        cards(
          config.venues,
          (v, i) =>
            line(
              `<b>${esc(v.name)}</b><small>${esc([v.address, v.room, v.arrival].filter(Boolean).join(' · '))}</small>`,
              btn('editV' + i, 'Edit', 'pencil') + btn('delV' + i, 'Delete', 'trash'),
            ),
          'No saved venues.',
        ) +
        `<div class="deskGrid">${field('vName', 'Preferred name', v.name)}${field('vAddress', 'Street address', v.address)}${field('vRoom', 'Room', v.room)}${field('vArrival', 'Arrival instructions', v.arrival)}</div>` +
        bar(btn('saveVenue', idx >= 0 ? 'Update venue' : 'Save venue', 'geo-alt', true)),
    );
    config.venues.forEach((_, i) => {
      on('editV' + i, () => tools.venues(i));
      on('delV' + i, () => {
        if (confirm('Delete this saved venue? Existing events stay unchanged.')) {
          settings({ venues: config.venues.filter((_, j) => j !== i) });
          tools.venues();
        }
      });
    });
    on('saveVenue', () => {
      if (!value('vName')) return fail('A venue needs a name.');
      const venues = config.venues.slice();
      venues[idx >= 0 ? idx : venues.length] = {
        name: value('vName'),
        address: value('vAddress'),
        room: value('vRoom'),
        arrival: value('vArrival'),
      };
      if (settings({ venues })) tools.venues();
    });
  };
  tools.limits = () => {
    view(
      'Room and travel checks',
      '<p>Allow these minutes around timed events. A booking without an end time is estimated at one hour. Enter room names in the event editor to distinguish rooms at the same venue.</p><div class="deskGrid">' +
        [
          ['before', 'Setup', 0],
          ['after', 'Cleanup', 0],
          ['travel', 'Baitul Majeed ↔ Masjid Mahdi', 30],
        ]
          .map(([k, t, n]) => field(k, t, config[k] ?? n, 'number', 'min="0" max="360" required'))
          .join('') +
        '</div>' +
        bar(btn('limitsSave', 'Save and check', 'check-lg', true)),
      false,
    );
    on('limitsSave', () => {
      const keys = ['before', 'after', 'travel'];
      if (keys.some((k) => !el(k).checkValidity())) return fail('Enter minutes between 0 and 360.');
      settings(Object.fromEntries(keys.map((k) => [k, +value(k)])));
      tools.preflight();
    });
  };
  tools.pins = () => {
    view(
      'Right-click favorites',
      '<p>Choose up to three. Available actions appear first on the event menu.</p><div class="pinOptions">' +
        Object.entries(pinLabels)
          .map(
            ([k, t]) =>
              `<label><input type="checkbox" value="${k}" ${config.pins.includes(k) ? 'checked' : ''}> ${t}</label>`,
          )
          .join('') +
        '</div>' +
        bar(btn('pinSave', 'Save favorites', 'pin-angle', true)),
      false,
    );
    on('pinSave', () => {
      const pins = [...document.querySelectorAll('.pinOptions :checked')].map((c) => c.value);
      if (pins.length > 3) return fail('Choose up to three actions.');
      settings({ pins });
      close();
    });
  };
  api.pinMenu = (menu) => {
    const title = menu.querySelector('.menuTitle');
    for (const key of config.pins.slice().reverse()) {
      const action =
        [...menu.querySelectorAll('[data-act]')].find((b) => b.dataset.act === key) ||
        (key === 'hide' ? menu.querySelector('[data-act=remove]') : null);
      if (action) {
        title.after(action);
        action.classList.add('pinned');
      }
    }
  };

  function tray() {
    const box = el('trayShelf');
    box.hidden = !doc().unscheduled.length;
    box.innerHTML =
      '<strong>Undated</strong>' +
      doc()
        .unscheduled.map(
          (e, i) =>
            `<button class="trayItem" title="Drag onto a date or click to schedule" id="parked${i}">${glyph('grip-vertical')} ${esc(e.title)}</button>`,
        )
        .join('');
    doc().unscheduled.forEach((item, i) => {
      const button = el('parked' + i);
      button.onclick = () => tools.park();
      enableEventDrag(
        button,
        () => ({ parked: item }),
        (it, day) => scheduleParked(item, day),
      );
    });
  }
  function scheduleParked(e, day) {
    if (!editable()) return;
    if (!inMonth(day)) return fail('Choose a date in this month.');
    close();
    api.draft({ ...eventAt(e, day), id: '', parkId: e.id });
  }
  tools.park = () => {
    view(
      'Undated events',
      `<p>Park a title now. Drag it from the tray onto a date, or choose a date here. The tray stays out of all community copies.</p><div class="deskGrid">${field('parkName', 'Event title', '', 'text', 'maxlength="200"')}${btn('addPark', 'Add to tray', 'plus', true)}</div>` +
        cards(
          doc().unscheduled,
          (e, i) =>
            line(
              '<b>' + esc(e.title) + '</b>',
              field('parkDate' + i, 'Date', '', 'date', `min="${start()}" max="${last()}"`) +
                btn('assignPark' + i, 'Schedule', 'calendar-event') +
                btn('deletePark' + i, 'Remove', 'trash'),
            ),
          'The tray is empty.',
        ) +
        bar(btn('trayGrid', 'Return to calendar', 'calendar3')),
    );
    on('trayGrid', close);
    on('addPark', () => {
      if (!editable()) return;
      if (!value('parkName')) return fail('Enter an event title.');
      doc().unscheduled.push({ id: uid(), title: value('parkName'), visibility: 'public' });
      api.save('tray');
      tools.park();
    });
    doc().unscheduled.forEach((e, i) => {
      on('assignPark' + i, () => scheduleParked(e, value('parkDate' + i)));
      on('deletePark' + i, () => {
        if (!editable()) return;
        doc().unscheduled.splice(i, 1);
        api.save('tray');
        tools.park();
      });
    });
  };
  api.toNext = (it) => {
    if (!editable()) return;
    const key = adjacent(month(), 1),
      lastDay = endOfMonth(key),
      first = key + '-01',
      e = it.event;
    const preferred = [lastDay, key + it.occurrenceDate.slice(7)].sort()[0];
    const span=e.recurrenceType==='weekly'?0:dayDelta(e.startDate,e.endDate);
    view(
      'Send to next month',
      `<h3>${esc(e.title)}</h3><p>${longDate(it.occurrenceDate)} · ${esc(it.when)}</p>${span>0?`<label><input type="checkbox" id="crossAll"> Entire range · ${shortDate(e.startDate)} – ${shortDate(e.endDate)} (${span+1} days)</label><p>When selected, the new date is the first day of the range.</p>`:''}${field('crossDate', 'New date', preferred, 'date', `min="${first}" max="${lastDay}" required`)}<p id="crossSummary"></p>` +
        bar(
          btn('crossCancel', 'Cancel', 'x-lg'),
          btn('crossCopy', 'Duplicate', 'copy'),
          btn('crossMove', 'Move', 'arrow-right', true),
        ),
      false,
    );
    const input = el('crossDate');
    const show = () =>
      (el('crossSummary').textContent = input.checkValidity()
        ? 'Destination · ' + longDate(input.value)+(el('crossAll')?.checked?' through '+longDate(shift(input.value,span)):' · One date')
        : 'Select a date in the next month.');
    input.oninput = show;if(el('crossAll'))el('crossAll').onchange=show;
    show();
    on('crossCancel', close);
    for (const how of ['crossMove', 'crossCopy'])
      on(how, async () => {
        if (!input.checkValidity()) return fail('Choose a date in ' + key + '.');
        const next = eventAt(e, input.value),
          move = how === 'crossMove';
        const whole=!!el('crossAll')?.checked;
        if(whole){next.endDate=shift(input.value,span);next.labels=clone(e.labels||{})}
        next.notes = api.editNotes(e);
        next.endTime = e.endTime || '';
        next.timePending = it.when === 'Time to be announced';
        if (move)
          next.info = {
            ...e.info,
            origin: e.info?.origin || it.seriesKey,
            ...(it.isUsaJamaat ? { national: it.seriesKey, base: nationalFields(e) } : {}),
          };
        if(!whole && it.program){
          const d=singleDay(e,it.occurrenceDate);
          Object.assign(next,{title:d.title,location:d.location,visibility:d.visibility,allDay:d.allDay,startTime:d.startTime,endTime:d.endTime});
          next.info={...next.info,cancelled:d.info?.cancelled};delete next.info.program;
        }
        await batch(
          [next],
          move
            ? (d, get) => {
                if(whole){
                  for(let k=e.startDate.slice(0,7);k<=e.endDate.slice(0,7);k=adjacent(k,1)){
                    const src=get(k);
                    if(it.isUsaJamaat)(src.settings.hiddenMeta.usaJamaatSeries??=[]).push(it.seriesKey);
                    else src.events=src.events.filter(z=>z.id!==e.id)
                  }
                }else if (it.isUsaJamaat || e.league || e.startDate !== e.endDate) {
                  const type = it.isUsaJamaat ? 'usaJamaatOccurrences' : 'personal';
                  (d.settings.hiddenMeta[type] ??= []).push(it.occurrenceKey);
                } else d.events = d.events.filter((x) => x.id !== e.id);
                const linked = d.events.filter((x) => x.info?.parent === e.id);
                if (
                  linked.length &&
                  confirm('Shift ' + linked.length + ' linked events by the same number of days?')
                ) {
                  const offset = dayDelta(whole?e.startDate:it.occurrenceDate, input.value);
                  for (const x of linked) {
                    const dest = shift(x.startDate, offset),
                      target = get(dest.slice(0, 7));
                    if (x.startDate !== x.endDate)
                      throw Error('Reschedule the linked date range separately.');
                    d.events = d.events.filter((z) => z.id !== x.id);
                    target.events.push({
                      ...x,
                      startDate: dest,
                      endDate: dest,
                      info: { ...x.info, parent: next.id },
                    });
                  }
                }
              }
            : null,
          key,
        );
      });
  };
  function personalize(it) {
    if (!it.isUsaJamaat && !it.event.league) return doc().events.find((e) => e.id === it.event.id);
    const source = api.original(it, 'all'),
      { hideType, hideKey } = source.builtinOverride;
    api.markHidden(hideType, hideKey);
    const e = normalizeEvent({ ...source, id: uid(), info: { ...it.event.info, ...source.info } });
    doc().events.push(e);
    return e;
  }
  api.bulk = (items) => {
    if (!items.length || !editable()) return;
    view(
      'Edit ' + items.length + ' events',
      `<p>Blank fields stay unchanged. Updates apply to the selected series. National events become local copies.</p><div class="deskGrid">${field('bulkPlace', 'New venue')}<label>New audience<select id="bulkAudience"><option value="">Keep current</option>${el('audience').innerHTML}</select></label>${field('bulkTime', 'New start time', '', 'time')}</div><div id="bulkChanges"></div>` +
        bar(btn('bulkApply', 'Apply changes', 'check-lg', true)),
    );
    const values = () => ({
      location: value('bulkPlace'),
      audience: value('bulkAudience'),
      startTime: value('bulkTime'),
    });
    const affected = new Map();
    for (const [day, rows] of Object.entries(makeSchedule(doc())).sort(([a], [b]) => a.localeCompare(b))) {
      for (const it of rows) {
        if (!affected.has(it.seriesKey)) affected.set(it.seriesKey, []);
        affected.get(it.seriesKey).push(shortDate(day));
      }
    }
    const render = () => {
      const v = values();
      el('bulkChanges').innerHTML = items
        .map((it) => {
          const e = it.event;
          const days = affected.get(it.seriesKey) || [shortDate(it.occurrenceDate)];
          return line(
            `<b>${days.join(', ')} · ${esc(e.title)}</b><small>${esc([e.location || 'No venue', e.audience || 'All', it.when].join(' · '))} → ${esc([v.location || e.location || 'No venue', v.audience || e.audience || 'All', v.startTime ? clock({ ...e, startTime: v.startTime }) : it.when].join(' · '))}</small>`,
          );
        })
        .join('');
      el('bulkApply').disabled = !Object.values(v).some(Boolean);
    };
    render();
    el('bulkChanges').closest('.studioBody').oninput = render;
    on('bulkApply', () => {
      const v = values();
      if (v.startTime && items.some((it) => it.event.endTime && it.event.endTime <= v.startTime))
        return fail('The new start time must precede each end time.');
      for (const it of items) {
        const e = personalize(it);
        if (v.location) e.location = v.location;
        if (v.audience) e.audience = v.audience;
        if (v.startTime) Object.assign(e, { startTime: v.startTime, allDay: false, timePending: false });
      }
      close();
      api.save('event-bulk');
    });
  };
  function eventInfo(it, patch) {
    if (it.isUsaJamaat || it.event.league) {
      const prefs = (doc().settings.presentation ??= {});
      prefs[it.seriesKey] = { ...prefs[it.seriesKey], ...patch };
    } else {
      const e = doc().events.find((e) => e.id === it.event.id);
      if (e) e.info = { ...e.info, ...patch };
    }
  }
  api.cancelEvent = (it) => {
    if (!editable()) return;
    const flag = !it.event.info?.cancelled;
    if (
      !confirm(
        (flag ? 'Mark as cancelled' : 'Reinstate') +
          ' · ' +
          it.event.title +
          '? This applies to all dates of this event.',
      )
    )
      return;
    state.actionDate = it.occurrenceDate;
    eventInfo(it, { cancelled: flag });
    api.save('event-cancel');
    api.notice(flag ? 'Cancelled · Use Hide to remove it after sharing.' : 'Reinstated');
  };
  tools.preflight = () => {
    const issues = checks(doc(), config);
    view(
      'Preflight · ' + month(),
      `<p>${issues.length} checks across all audiences, including private entries. Open a row to make a correction.</p>` +
        bar(
          btn('pfRooms', 'Room & travel settings', 'sliders'),
          btn('pfNational', 'National revisions', 'arrow-left-right'),
          btn('pfShared', 'Changes since sharing', 'file-diff'),
          btn('pfExport', 'Community copy', 'file-earmark', true),
        ) +
        cards(
          issues,
          ({ reason, it, other, parked, day }, i) =>
            line(
              `<strong>${esc(reason)}</strong><small>${day ? shortDate(day) + ' · ' : ''}${esc(parked?.title || it.event.title)}${other ? ' / ' + esc(other.event.title) : ''}</small>`,
              btn('resolve' + i, parked ? 'Schedule' : 'Edit', 'pencil') +
                (other ? btn('other' + i, 'Edit second', 'pencil') : '') +
                (it ? btn('pfDetail' + i, 'Details', 'info-circle') : ''),
            ),
          'No issues found. Check your proof before sharing.',
        ),
    );
    on('pfRooms', tools.limits);
    on('pfNational', () => tools.revisions());
    on('pfShared', api.differences);
    on('pfExport', () => {
      close();
      el('communityBtn').click();
    });
    const edit = (it) => {
      close();
      api.run('edit', it);
    };
    issues.forEach(({ it, other, parked }, i) => {
      on('resolve' + i, () => (parked ? tools.park() : edit(it)));
      if (other) on('other' + i, () => edit(other));
      if (it) on('pfDetail' + i, () => api.inspect(it));
    });
  };
  tools.revisions = (incoming = null) => {
    const imported = Array.isArray(incoming);
    const latest = imported ? new Map(incoming.map((e) => [e.id, e])) : usaJamaatSeriesLookup;
    const compare = doc()
      .events.filter((e) => e.info?.national)
      .map((e) => {
        const key = e.info.national,
          entry = latest.get(key),
          revision = entry ? nationalFields(entry) : null;
        const prior = imported ? e.info.fileSeen : e.info.base;
        return { e, key, revision, changed: JSON.stringify(prior) !== JSON.stringify(revision) };
      });
    view(
      'Review national revisions',
      `<p>Compare this month’s linked local overrides with the built-in schedule or a new national JSON file with matching event IDs. Keep preserves your changes and records the revision. Update uses the new details. Dismiss skips this review.</p><label>National schedule JSON<input type="file" id="nationalFile" accept=".json,application/json"></label>` +
        cards(
          compare,
          ({ e, key, revision: r, changed }, i) => {
            const summary = (a) =>
              a
                ? [
                    a.title,
                    a.startDate,
                    a.endDate !== a.startDate ? a.endDate : '',
                    a.startTime ? clock(a) : '',
                    a.location,
                  ]
                    .filter(Boolean)
                    .join(' · ')
                : 'Missing from schedule';
            return line(
              `<b>${esc(key)} · ${changed ? 'Check revision' : 'Reviewed'}</b><small>Local · ${esc(summary(e))}</small><small>National · ${esc(summary(r))}</small>`,
              btn('keepR' + i, 'Keep') +
                (r ? btn('updateR' + i, 'Update', 'arrow-down-circle') : '') +
                btn('skipR' + i, 'Dismiss'),
            );
          },
          'No linked national overrides for this month. Edit a national event to create one.',
        ),
    );
    el('nationalFile').onchange = async (ev) => {
      try {
        const file = ev.target.files[0];
        if (!file) return;
        const input = JSON.parse(await file.text()),
          list = input.events || input;
        if (
          !Array.isArray(list) ||
          !list.length ||
          !list.every(
            (e) =>
              typeof e.id === 'string' &&
              typeof e.title === 'string' &&
              validDay(e.startDate) &&
              validDay(e.endDate) &&
              e.startDate <= e.endDate &&
              [e.startTime, e.endTime].every((t) => !t || /^([01]\d|2[0-3]):[0-5]\d$/.test(t)),
          )
        )
          throw Error();
        if (compare.length && !list.some((r) => compare.some((c) => c.key === r.id))) throw Error();
        tools.revisions(list);
      } catch {
        fail('Use a national schedule JSON with matching IDs, titles and valid start and end dates.');
      }
    };
    compare.forEach(({ e, revision: r }, i) => {
      on('skipR' + i, (ev) => ev.target.closest('.studioLine').remove());
      const accept = (update) => {
        if (!editable()) return;
        if (update) {
          if (!r || !rangeFits(r, month()))
            return fail('The national date is outside this month. Review it manually.');
          if (r.startTime && r.endTime && r.endTime <= r.startTime)
            return fail('Check the national event end time.');
          api.shiftLinked(e, r);
          Object.assign(e, r, {
            allDay: !r.startTime,
            timePending: clock(r) === 'Time to be announced',
            labels: {},
          });
        }
        e.info[imported ? 'fileSeen' : 'base'] = r;
        api.save('event-national-review');
        tools.revisions(incoming);
      };
      on('keepR' + i, () => accept(false));
      if (r) on('updateR' + i, () => accept(true));
    });
  };
  let editing;
  api.eventExtras = (e, copy) => {
    editing = clone(copy ? inherited(e.info) : e.info || {});
    el('extraFields').open = false;
    const info = editing;
    el('extraBody').innerHTML = `<div class="deskGrid">
   ${field('shortTitle', 'Short title for the grid', info.short)}
   ${field('roomName', 'Room', info.room)}
   ${field('bufferIn', 'Setup minutes', info.before, 'number', 'min="0" max="360"')}
   ${field('bufferOut', 'Cleanup minutes', info.after, 'number', 'min="0" max="360"')}
   <label>Link to a main event<select id="depends"><option value="">Independent</option>${doc()
     .events.filter((x) => x.id !== e.id)
     .map((x) => `<option value="${esc(x.id)}">${esc(shortDate(x.startDate) + ' · ' + x.title)}</option>`)
     .join('')}</select></label>
   ${field('eSource', 'Private source · link or page', info.source, 'text', 'maxlength="600"')}
   <label><input type="checkbox" id="onceOnly" ${info.once ? 'checked' : ''}> One-off · exclude from carry-forward</label>
   <label><input type="checkbox" id="cancelled" ${info.cancelled ? 'checked' : ''}> Cancelled · keep date visible</label></div>
   <small>${esc(
     (info.log || [])
       .slice(-5)
       .reverse()
       .map((x) => [x.day, x.title, x.eventDate, x.source].filter(Boolean).join(' · '))
       .join(' / '),
   )}</small>`;
    if (info.combined?.length) {
      const note = document.createElement('small');
      note.textContent = 'Merged source records · ' + info.combined
        .map((r) => [r.day, r.title, r.source, ...(r.log || []).map((x) => x.source)].filter(Boolean).join(' · '))
        .join(' / ');
      el('extraBody').append(note);
    }
    el('depends').value = info.parent || '';
    el('venuePick').innerHTML =
      '<option value="">Venue book…</option>' +
      config.venues.map((v, i) => `<option value="${i}">${esc(v.name)}</option>`).join('');
    el('arrivalInfo').textContent = '';
    el('venuePick').onchange = () => {
      const v = config.venues[value('venuePick')];
      if (!v) return;
      el('location').value = v.name;
      el('roomName').value = v.room || '';
      el('arrivalInfo').textContent = [v.address, v.room, v.arrival].filter(Boolean).join(' · ');
    };
  };
  api.readExtras = () => {
    const source = value('eSource');
    const info = {
      ...editing,
      source,
      short: value('shortTitle'),
      room: value('roomName'),
      parent: value('depends'),
      once: el('onceOnly').checked,
      cancelled: el('cancelled').checked,
    };
    for (const [id, key] of [
      ['bufferIn', 'before'],
      ['bufferOut', 'after'],
    ]) {
      if (!value(id)) delete info[key];
      else info[key] = Math.min(360, Math.max(0, +value(id) || 0));
    }
    if (source)
      info.log = [
        ...(info.log || []),
        {
          eventDate: value('startDate'),
          title: value('title'),
          day: new Date().toLocaleDateString('en-US', { timeZone: 'America/New_York' }),
          source,
        },
      ].slice(-40);
    return info;
  };
  api.shiftLinked = (old, next) => {
    if (!old || (old.startDate === next.startDate && old.startTime === next.startTime)) return;
    const linked = doc().events.filter((e) => e.info?.parent === old.id);
    if (!linked.length) return;
    const offset = dayDelta(old.startDate, next.startDate);
    const mins = (t) => +t.slice(0, 2) * 60 + +t.slice(-2);
    const time = old.startTime && next.startTime ? mins(next.startTime) - mins(old.startTime) : 0;
    const proposed = linked.map((e) => {
      const apply = (d, t) =>
        new Date(
          Date.parse(d + 'T' + (t || '00:00') + ':00Z') + offset * 86400000 + (t ? time : 0) * 60000,
        ).toISOString();
      const a = apply(e.startDate, e.startTime),
        b = apply(e.endDate, e.endTime || e.startTime);
      return {
        ...e,
        startDate: a.slice(0, 10),
        endDate: b.slice(0, 10),
        startTime: e.startTime ? a.slice(11, 16) : '',
        endTime: e.endTime ? b.slice(11, 16) : '',
      };
    });
    if (proposed.some((e) => !rangeFits(e, month()))) {
      alert('A linked date would be outside this month. Its date stays unchanged.');
      return;
    }
    if (
      confirm(
        'Also shift linked events?\n' +
          proposed.map((e) => e.title + ' → ' + shortDate(e.startDate) + ' · ' + clock(e)).join('\n'),
      )
    )
      proposed.forEach((e, i) => Object.assign(linked[i], e));
  };
  on('preflightBtn', ()=>api.checkMonth());
  on('approvalBtn', async () => {
    if(doc().workingOn)return api.promote();
    if(doc().correction)return alert('Resume the pending correction and review it before unlocking this month.');
    const d = doc(),
      approved = !!d.settings.approved;
    if (
      !confirm(
        (approved ? 'Unlock ' : 'Approve and lock ') +
          d.title +
          '? ' +
          (approved ? 'Editing will be enabled.' : 'You can still view and export this month.'),
      )
    )
      return;
    try {
      await flushed();
      await waitForServer();
      if (d !== doc()) return;
      if(!approved)d.settings.frozenRules=api.rules14();d.settings.approved = !approved;
      api.save(approved ? 'unlock-month' : 'lock-month');
      api.resetHistory();
      await flushed();
      await waitForServer();
    } catch (e) {
      alert('Check the save status before continuing. ' + e.message);
    }
  });
  bindEditions(state, api, {
    config,
    settings,
    eventInfo,
    view,
    bar,
    btn,
    field,
    line,
    fail,
    on,
    value,
    editable,
  });
  api.studioRefresh = () => {
    const approved = !!doc().settings.approved;
    el('approvalBtn').innerHTML =
      glyph(approved ? 'unlock' : 'lock') + (approved ? ' Unlock month' : ' Approve');
    el('approvalBtn').classList.toggle('sealed', approved);
    el('preflightCount').textContent = checks(doc(), config).length;
    el('addBtn').disabled = approved;
    el('approvalStatus').hidden = !approved;
    tray();
    api.updateDesk?.();api.workRefresh?.();api.proofChanged?.();
  };
}
