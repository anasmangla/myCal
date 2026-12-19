import { legend16 } from './styles16.js';
import { el, esc, panel, close } from './planner.js';
import { makeSchedule, shortDate, shift, clock } from '../features/schedule.js';
import { ordered, validDay } from '../features/planning.js';
import {
  dates16,
  expected16,
  message16,
  conflict16,
  booking16,
  space16,
  rebind16,
} from '../features/month16.js';
import { updatedFields } from '../features/month14.js';
import { expandDay } from '../features/program.js';
import { WEEKDAY_NAMES, AUDIENCE_CHOICES } from '../core/constants.js';
const opt = (v, t, sel) => `<option value="${esc(v)}" ${sel ? 'selected' : ''}>${esc(t)}</option>`;
const button = (id, t) => `<button type="button" id="${id}">${t}</button>`;
const field = (id, t, v = '', type = 'text') =>
  `<label>${t}<input id="${id}" type="${type}" value="${esc(v)}" maxlength="200"></label>`;
const click = (id, fn) => (el(id).onclick = fn);
const title = (x) => shortDate(x.occurrenceDate) + ' · ' + x.event.title;
function controls(state, api) {
  const size = el('density16'),
    strip = document.querySelector('.editStrip'),
    more = el('other16'),
    tray = el('overflow16');
  const nodes = [...strip.querySelectorAll(':scope > button')].filter((n) => n !== more);
  function fit() {
    const roomy = size.value === 'roomy';
    strip.classList.toggle('roomy16', roomy);
    const focus = document.activeElement;
    const max = strip.clientWidth - strip.querySelector('.editHistory').offsetWidth - (roomy ? 156 : 125);
    const pins = ['reviewBtn', 'planTools', 'month16', 'styleDesk', 'pin14', 'list14'];
    for (const n of nodes) strip.insertBefore(n, more);
    let used = nodes.reduce((sum, n) => sum + (n.hidden ? 0 : n.offsetWidth + 8), 0);
    for (const n of nodes.slice().reverse()) {
      if (used <= max) break;
      if (n.hidden || pins.includes(n.id)) continue;
      used -= n.offsetWidth + 8;
      tray.prepend(n);
    }
    for (const id of ['list14', 'pin14', 'planTools', 'reviewBtn', 'styleDesk']) {
      if (used <= max) break;
      const n = el(id);
      if (n.hidden || n.parentNode === tray) continue;
      used -= n.offsetWidth + 8;
      tray.prepend(n);
    }
    if (nodes.includes(focus) && focus.parentNode === strip) focus.focus({ preventScroll: true });
    more.hidden = !tray.querySelector('button:not([hidden])');
    if (more.hidden) tray.hidden = true;
  }
  size.value = localStorage.getItem('density16') || 'compact';
  size.onchange = () => {
    localStorage.setItem('density16', size.value);
    fit();
  };
  more.onclick = () => {
    tray.hidden = !tray.hidden;
    more.setAttribute('aria-expanded', !tray.hidden);
  };
  document.addEventListener(
    'pointerdown',
    (e) => {
      if (e.target.closest('#other16,#overflow16')) return;
      tray.hidden = true;
      more.setAttribute('aria-expanded', 'false');
    },
    true,
  );
  tray.addEventListener('click', () => {
    tray.hidden = true;
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') tray.hidden = true;
  });
  if (typeof ResizeObserver !== 'undefined') {
    let width;
    new ResizeObserver(() => {
      if (strip.clientWidth !== width) {
        width = strip.clientWidth;
        fit();
      }
    }).observe(strip);
  }
  window.addEventListener('resize', fit);
  let lens = '';
  function view(k) {
    lens = k;
    if (!state.rows) return;
    const map = new Map(ordered(state.rows).map((x) => [x.occurrenceKey, x]));
    for (const n of el('calendarSheet').querySelectorAll('[data-key]')) {
      const x = map.get(n.dataset.key);
      if (!x) continue;
      n.classList.toggle('lens16', !!k);
      if (k)
        n.dataset.lens16 = [
          ...new Set(
            expandDay(x).map((y) =>
              k === 'time'
                ? y.when
                : k === 'room'
                  ? space16(y) || 'No venue'
                  : [
                      y.session?.audience || y.event.audience,
                      ...(y.session?.also16 || y.event.info?.also16 || []),
                    ]
                      .filter(Boolean)
                      .join(', '),
            ),
          ),
        ].join(' / ');
    }
  }
  el('lens16').onchange = (e) => view(e.target.value);
  const off = () => view(el('lens16').value);
  window.addEventListener('keydown', (e) => {
    const key = { KeyR: 'room', KeyT: 'time', KeyA: 'audience' }[e.code];
    if (
      !key ||
      !e.altKey ||
      e.ctrlKey ||
      e.metaKey ||
      e.target.closest?.('input,textarea,select,dialog,[contenteditable]')
    )
      return;
    e.preventDefault();
    if (!e.repeat) view(key);
  });
  window.addEventListener('keyup', (e) => {
    if (lens && (!e.altKey || ['KeyR', 'KeyT', 'KeyA'].includes(e.code))) off();
  });
  window.addEventListener('blur', off);
  let anchor;
  document.addEventListener(
    'pointerdown',
    (e) => {
      const cell = e.target.closest('.day-cell[data-in-month=true]');
      if (cell) anchor = cell.dataset.date;
      if (
        !e.target.closest(
          '#pin14,#dock15,#unpin14,#list14,#proofBtn,#closeProof,#divider15,.day-number,#hideTable14',
        )
      )
        return;
      if (!cell) anchor = el('calendarBody').querySelector('.reviewDate14,.cross15')?.dataset.date || anchor;
      const current = () =>
        document.querySelector('#calendarBody [data-date="' + anchor + '"]') ||
        document.querySelector('#calendarBody .cross15');
      anchor = anchor?.startsWith(state.doc.month) ? anchor : state.activeDate;
      const pos = current()?.getBoundingClientRect();
      if (!pos || pos.bottom < 0 || pos.top > innerHeight) return;
      const hold = () => {
        fit();
        const rect = current()?.getBoundingClientRect();
        if (!rect) return;
        const active = document.body.matches('.pinned14,.proofSplit,.drafting,.checkingMonth');
        const wrapper = el('sheetPreviewWrapper');
        if (!active) wrapper.style.removeProperty('padding-top');
        const y = current().getBoundingClientRect().top;
        if (active && scrollY + y - pos.top < 0)
          wrapper.style.paddingTop =
            (pos.top - y - scrollY) / (parseFloat(getComputedStyle(wrapper).zoom) || 1) + 'px';
        window.scrollBy({ top: current().getBoundingClientRect().top - pos.top, behavior: 'instant' });
      };
      document.addEventListener('click', () => requestAnimationFrame(() => requestAnimationFrame(hold)), {
        once: true,
        capture: true,
      });
    },
    true,
  );
  return () => {
    fit();
    if (lens && state.rows) view(lens);
  };
}
export const groupChoices = (selected = []) =>
  AUDIENCE_CHOICES.filter((a) => !['All', 'Unspecified'].includes(a))
    .map(
      (a) =>
        `<label><input type="checkbox" value="${esc(a)}" ${selected.includes(a) ? 'checked' : ''}> ${esc(a)}</label>`,
    )
    .join('');
export function bindDesk16(state, api) {
  const fit = controls(state, api);
  const prefs = () => state.doc.settings.desk16 || {};
  const month = () => state.doc.month;
  const days = () => dates16(month());
  const save = (patch, why = 'monthly-tools') => {
    if (!api.editable()) return false;
    state.doc.settings.desk16 = { ...prefs(), ...patch };
    api.save(why);
    return true;
  };
  const tabs = [
    'Compare dates',
    'Weekly alternative',
    'Regular events',
    'Message edits',
    'Room closures',
    'Comments',
    'View',
  ];
  let pins = [],
    activeMonth = '',
    which = 0;
  const open = (tab = 0, focus) => {
    if (activeMonth !== month()) {
      pins = [];
      activeMonth = month();
    }
    which = tab;
    panel(
      'Monthly workspace · ' + state.doc.title,
      `<div class="tabs16">${tabs.map((t, i) => `<button data-tab16="${i}" aria-pressed="${which === i}">${t}</button>`).join('')}</div><div id="body16"></div>`,
      true,
    );
    const box = el('body16'),
      rows = makeSchedule(state.doc, 'All'),
      all = ordered(rows),
      start = days()[0],
      end = days().at(-1),
      first = focus?.occurrenceDate || (days().includes(state.activeDate) ? state.activeDate : start);
    document.querySelectorAll('[data-tab16]').forEach((b) => (b.onclick = () => open(+b.dataset.tab16)));
    const dateInput = (id, day) =>
      `<input aria-label="Date" type="date" min="${start}" max="${end}" id="${id}" value="${day}">`;
    const events = (it) =>
      all.map((x, i) => opt(i, title(x), x.occurrenceKey === it?.occurrenceKey)).join('');
    const jump = (x) => {
      close();
      if (state.doc.settings.approved) api.inspect(x);
      else api.edit(x, 'single');
    };
    if (tab === 0) {
      if (!pins.length)
        pins = days()
          .filter((d) => new Date(d).getUTCDay() === new Date(first).getUTCDay())
          .slice(0, 3);
      if (focus && !pins.includes(first)) pins = [first, ...pins].slice(0, 3);
      const list = ordered(state.rows),
        dict = pins.map((d) => {
          const map = new Map();
          for (const it of state.rows[d] || []) {
            let name = it.event.title,
              i = 1;
            while (map.has(name)) name = it.event.title + ' (' + ++i + ')';
            map.set(name, it);
          }
          return map;
        });
      box.innerHTML = `<p>Compare three dates in the current audience. Choose an entry to edit that occurrence. A dash means no matching activity.</p><div class="cols16">${pins.map((d, i) => `<label>${WEEKDAY_NAMES[new Date(d).getUTCDay()]} ${dateInput('pinDate16' + i, d)}</label>`).join('')}
 ${[...new Set(dict.flatMap((m) => [...m.keys()]))]
   .map((k) =>
     dict
       .map((m) => {
         const it = m.get(k);
         if (!it) return '<div class="empty16">—</div>';
         const diff = dict.some(
           (x) => x.has(k) && (space16(x.get(k)) !== space16(it) || it.when !== x.get(k).when),
         );
         return `<button class="entry16 ${diff ? 'diff16' : ''}" data-jump16="${list.indexOf(it)}"><b>${esc(k)}</b><span>${esc(it.when)}</span><small>${esc(space16(it))}</small></button>`;
       })
       .join(''),
   )
   .join('')}</div>`;
      pins.forEach(
        (d, i) =>
          (el('pinDate16' + i).onchange = (e) => {
            if (days().includes(e.target.value)) pins[i] = e.target.value;
            open(0);
          }),
      );
      box.querySelectorAll('[data-jump16]').forEach((b) => (b.onclick = () => jump(list[+b.dataset.jump16])));
    }
    if (tab === 1) {
      const base = prefs().week,
        anchor = base?.start || first;
      const work =
        base?.items ||
        all
          .filter((x) => x.occurrenceDate >= anchor && x.occurrenceDate <= shift(anchor, 6))
          .map((x) => ({
            key: x.occurrenceKey,
            source: JSON.stringify(x.event),
            title: x.event.title,
            date: x.occurrenceDate,
            time: x.event.startTime || '',
            place: x.event.location || '',
            duration: x.event.endDate !== x.event.startDate,
          }));
      const live = work.map((r) => all.find((x) => x.occurrenceKey === r.key));
      box.innerHTML = `<div class="row16">Week starting ${dateInput('week16', anchor)} ${button('newWeek16', base ? 'Discard alternative' : 'Start here')}</div><p>Each row moves one whole event or series. Only checked changes will be applied. Save a private alternative to compare again later. Revised originals are blocked until you start over.</p>${
        work
          .map((r, i) => {
            const x = live[i],
              stale = JSON.stringify(x?.event) !== r.source;
            return `<div class="row16" data-alt="${i}"><input aria-label="Adopt" type="checkbox" ${stale ? 'disabled' : ''}><div class="fill16"><b>${esc(r.title)}${r.duration ? ' · Series' : ''}</b><small>${stale ? 'Original changed' : esc([shortDate(x.occurrenceDate), x.when, x.event.location].join(' · '))}</small></div>${dateInput('altDay' + i, r.date)}${field('altTime' + i, '', r.time, 'time')}${field('altPlace' + i, '', r.place)}</div>`;
          })
          .join('') || 'No events in this part of the month.'
      }<div class="row16">${button('keepWeek16', 'Save private alternative')}${button('useWeek16', 'Apply checked changes')}</div>`;
      click('newWeek16', () => {
        const d = el('week16').value;
        if (!days().includes(d) || (base && !confirm('Discard the private alternative?'))) return;
        if (!base || save({ week: null })) open(1, { occurrenceDate: d });
      });
      const read = () =>
        work.map((r, i) => ({
          ...r,
          date: el('altDay' + i).value,
          time: el('altTime' + i).value,
          place: el('altPlace' + i).value,
        }));
      click('keepWeek16', () => {
        if (read().some((r) => !days().includes(r.date))) return alert('Choose dates in this month.');
        if (save({ week: { start: anchor, items: read() } })) open(1);
      });
      click('useWeek16', () => {
        const picks = read().flatMap((r, i) =>
          box.querySelector('[data-alt="' + i + '"] input:checked')
            ? [{ x: live[i], day: r.date, time: r.time, location: r.place }]
            : [],
        );
        apply(picks, true);
      });
    }
    function apply(picks, week = false) {
      if (!api.editable() || !picks.length) return;
      const plan = [],
        ids = new Set(),
        trial = structuredClone(state.doc);
      try {
        for (const r of picks) {
          const x = r.x;
          if (!x || !days().includes(r.day)) throw Error('Select an event and an in-month date.');
          if (ids.has(x.seriesKey)) throw Error('Select only one change for each series.');
          ids.add(x.seriesKey);
          const src =
            x.isUsaJamaat || x.event.league
              ? api.original(x, 'all')
              : trial.events.find((e) => e.id === x.event.id) || x.event;
          const date = shift(src.startDate, (Date.parse(r.day) - Date.parse(x.occurrenceDate)) / 86400000);
          const next = updatedFields(src, { ...r, day: date }, [
            'day',
            ...(r.time === undefined ? [] : ['time']),
            ...(r.location === undefined ? [] : ['location']),
          ]);
          if (!days().includes(next.startDate) || !days().includes(next.endDate))
            throw Error('Use Two months for a change across months.');
          if (r.cancel && src.recurrenceType === 'weekly')
            next.info = { ...next.info, skip16: { ...next.info?.skip16, [r.day]: 'cancel' } };
          else if (r.cancel) next.info = { ...next.info, cancelled: true };
          if (!rebind16(src, next, trial)) return;
          plan.push({ x, next });
        }
        if (
          !confirm(
            'Apply to whole events, including all dates in each series? National events and games become local copies.\n' +
              plan
                .map(({ next, x }) =>
                  [
                    next.title,
                    next.startDate,
                    next.endDate,
                    clock(next),
                    next.location,
                    next.info?.cancelled
                      ? 'Cancelled'
                      : next.info?.skip16?.[x.occurrenceDate] === 'cancel'
                        ? 'Cancel ' + shortDate(x.occurrenceDate)
                        : '',
                  ]
                    .filter(Boolean)
                    .join(' · '),
                )
                .join('\n'),
          )
        )
          return;
        state.doc.settings.hiddenMeta = trial.settings.hiddenMeta;
        for (const { x, next } of plan) {
          const e = api.desk.personalize(x);
          if (!x.isUsaJamaat && !x.event.league) api.shiftLinked(e, next);
          for (const k of [
            'startDate',
            'endDate',
            'startTime',
            'endTime',
            'timePending',
            'allDay',
            'recurrenceWeekdays',
            'location',
          ])
            e[k] = next[k];
          e.info = { ...e.info, ...next.info };
        }
        if (week) save({ week: null }, 'event-week-plan');
        else api.save('event-message');
        close();
      } catch (err) {
        alert(err.message);
      }
    }
    if (tab === 2) {
      const checks = prefs().checks || [];
      box.innerHTML = `<p>Check all audiences in this month for events with an exact title. Missing dates are never added automatically.</p><div class="row16">${field('expected16', 'Event title', focus?.event.title)}<label>Repeat<select id="count16">${['Every', 'First', 'First two', 'First three', 'First four'].map((n, i) => opt(i, n)).join('')}</select></label><select id="weekday16">${WEEKDAY_NAMES.map((t, i) => opt(i, t, i === 6)).join('')}</select>${button('addRule16', 'Check dates')}</div>
 ${checks
   .map(
     (r, i) =>
       `<section class="box16"><h4>${esc(r.title)}</h4>${expected16(rows, month(), r)
         .map(
           ({ day, status }) =>
             `<div class="row16"><b>${shortDate(day)}</b><span class="fill16">${status}</span>${status === 'Scheduled' ? '' : `<button data-add16="${i}" data-date="${day}">Add draft</button><select data-decision="${i}" data-date="${day}">${['Missing', 'Planned break', 'Check later'].map((t) => opt(t, t, status === t)).join('')}</select>`}</div>`,
         )
         .join('')}<button data-stop="${i}">Remove check</button></section>`,
   )
   .join('')}`;
      const set = (checks) => {
        if (save({ checks })) open(2);
      };
      click('addRule16', () => {
        const title = el('expected16').value.trim();
        if (title)
          set([
            ...checks,
            { title, count: +el('count16').value, weekday: +el('weekday16').value, decisions: {} },
          ]);
      });
      box
        .querySelectorAll('[data-stop]')
        .forEach((b) => (b.onclick = () => set(checks.filter((_, i) => i !== +b.dataset.stop))));
      box.querySelectorAll('[data-add16]').forEach(
        (b) =>
          (b.onclick = () => {
            if (api.editable()) {
              close();
              api.draft({
                title: checks[b.dataset.add16].title,
                startDate: b.dataset.date,
                endDate: b.dataset.date,
              });
            }
          }),
      );
      box.querySelectorAll('[data-decision]').forEach(
        (b) =>
          (b.onchange = () => {
            const next = structuredClone(checks);
            next[b.dataset.decision].decisions[b.dataset.date] = b.value;
            set(next);
          }),
      );
    }
    if (tab === 3) {
      box.innerHTML = `<p>One instruction per line. Use “Move Family Night to ${shortDate(shift(start, 9))} at 6 PM in Main hall” or “Cancel Family Night on ${shortDate(shift(start, 9))}”. Review whole series before saving.</p><textarea id="text16" rows="4" maxlength="12000"></textarea>${button('match16', 'Match instructions')}<div id="jobs16"></div>`;
      click('match16', () => {
        try {
          const list = el('text16')
            .value.split('\n')
            .filter((v) => v.trim())
            .map((v) => message16(v, month()));
          el('jobs16').innerHTML =
            list
              .map((r, i) => {
                const matches = all.filter(
                  (x) =>
                    x.event.title.toLowerCase() === r.title.toLowerCase() &&
                    (!r.cancel || x.occurrenceDate === r.day),
                );
                return `<section class="box16"><b>${esc(r.title)}</b> → ${r.cancel ? 'Cancel · ' : ''}${shortDate(r.day)} ${r.time ? esc(clock({ startTime: r.time }, r.day)) : ''} ${esc(r.location)}<p>${matches.length || 'No'} matches</p><select id="pick16${i}">${opt('', 'Skip or choose an original')}${matches.map((x) => opt(all.indexOf(x), [title(x), x.when, space16(x)].join(' · '), matches.length === 1)).join('')}</select></section>`;
              })
              .join('') + button('accept16', 'Review selected changes');
          click('accept16', () =>
            apply(
              list.flatMap((r, i) =>
                el('pick16' + i).value ? [{ ...r, x: all[+el('pick16' + i).value] }] : [],
              ),
            ),
          );
        } catch (err) {
          el('jobs16').textContent = err.message;
        }
      });
      el('text16').oninput = () => el('jobs16').replaceChildren();
    }
    if (tab === 4) {
      const spaces = all.flatMap(expandDay),
        rooms = [
          ...new Set(
            [
              ...spaces
                .filter((x) => !x.isUsaJamaat && !x.event.league && !x.event.federalHoliday)
                .map(space16),
              ...api.desk.config.venues.map((v) => [v.name, v.room].filter(Boolean).join(' · ')),
            ].filter(Boolean),
          ),
        ],
        closed = prefs().closed || [];
      box.innerHTML = `<p>Private closures include setup and cleanup. Untimed events reserve a day. Missing end times reserve one hour. Suggestions reflect calendar bookings only.</p><div class="row16">${dateInput('closedDate16', first)}<input id="closedRoom16" list="rooms16" placeholder="Venue or room"><datalist id="rooms16">${rooms.map((r) => opt(r, r)).join('')}</datalist>${field('from16', 'From', '13:00', 'time')}${field('to16', 'To', '16:00', 'time')}${button('closeRoom16', 'Add closure')}</div>
 ${closed
   .map((c, i) => {
     const list = spaces.filter((x) => x.occurrenceDate === c.day && !x.cancelled),
       hits = list.filter((x) => conflict16(x, c, api.desk.config));
     return `<section class="box16"><h4>${esc(c.room)} · ${shortDate(c.day)} · ${clock({ startTime: c.start, endTime: c.end }, c.day)}</h4>${
       hits
         .map((x) => {
           const [a, b] = booking16(x, api.desk.config);
           const free = rooms.filter(
             (v) =>
               v.toLowerCase() !== c.room.toLowerCase() &&
               !closed.some(
                 (k) =>
                   v === k.room && k.day === c.day && conflict16(x, { ...k, room: c.room }, api.desk.config),
               ) &&
               !list.some((y) => {
                 const [l, h] = booking16(y, api.desk.config);
                 return space16(y).toLowerCase() === v.toLowerCase() && a < h && b > l;
               }),
           );
           return `<p><button data-book="${spaces.indexOf(x)}">${esc(x.event.title)} · ${esc(x.when)}</button> Available in calendar · ${esc(free.join(', ') || 'None')}</p>`;
         })
         .join('') || 'No conflicting bookings.'
     } <button data-reopen="${i}">Remove closure</button></section>`;
   })
   .join('')}`;
      const set = (closed) => {
        if (save({ closed })) open(4);
      };
      click('closeRoom16', () => {
        const c = {
          day: el('closedDate16').value,
          room: el('closedRoom16').value.trim(),
          start: el('from16').value,
          end: el('to16').value,
        };
        if (!c.room || !days().includes(c.day) || !c.start || c.end <= c.start)
          return alert('Check the room, date and times.');
        set([...closed, c]);
      });
      box
        .querySelectorAll('[data-reopen]')
        .forEach((b) => (b.onclick = () => set(closed.filter((_, i) => i !== +b.dataset.reopen))));
      box.querySelectorAll('[data-book]').forEach((b) => (b.onclick = () => jump(spaces[b.dataset.book])));
    }
    if (tab === 5) {
      const notes = prefs().comments || [];
      box.innerHTML = `<p>Private review comments stay off all community copies.</p><div class="row16"><select id="commentEvent16">${events(focus)}</select><select id="commentField16">${['Title', 'Time', 'Venue', 'Audience', 'Print title'].map((t) => opt(t, t)).join('')}</select>${field('comment16', 'Comment')}${button('post16', 'Pin comment')}</div>
 ${notes.map((n, i) => `<div class="row16"><b>${esc(n.title)} · ${esc(n.field)}</b><span class="fill16">${esc(n.message)}</span><button data-show16="${i}">Open field</button><button data-resolve16="${i}">Resolve</button></div>`).join('')}`;
      const set = (comments) => {
        if (save({ comments })) open(5);
      };
      click('post16', () => {
        const x = all[el('commentEvent16').value],
          message = el('comment16').value.trim();
        if (x && message)
          set([
            ...notes,
            {
              key: x.occurrenceKey,
              id: x.seriesKey,
              title: title(x),
              message,
              field: el('commentField16').value,
            },
          ]);
      });
      box
        .querySelectorAll('[data-resolve16]')
        .forEach((b) => (b.onclick = () => set(notes.filter((_, i) => i !== +b.dataset.resolve16))));
      box.querySelectorAll('[data-show16]').forEach(
        (b) =>
          (b.onclick = () => {
            const note = notes[b.dataset.show16],
              x = all.find((x) => x.occurrenceKey === note.key) || all.find((x) => x.seriesKey === note.id);
            if (!x) return alert('This entry is no longer in the month.');
            if (!api.editable()) return;
            close();
            api.edit(x, 'all');
            const input = el(
              {
                Title: 'title',
                Time: 'startTime',
                Venue: 'location',
                Audience: 'audience',
                'Print title': 'shortTitle',
              }[note.field],
            );
            input.closest('details')?.setAttribute('open', '');
            el('eventModal').addEventListener('shown.bs.modal', () => input.focus(), { once: true });
          }),
      );
    }
    if (tab === 6)
      box.innerHTML =
        '<p>Use the size and field controls above the calendar. Hold Alt+R for rooms, Alt+T for times or Alt+A for audiences. Release to return to the previous view. Printed pages keep their own layout.</p>';
  };
  click('month16', () => open());
  api.workspace16 = open;
  api.refresh16 = () => {
    const p = prefs(),
      all = makeSchedule(state.doc, 'All');
    const n =
      (p.comments?.length || 0) +
      (p.checks || [])
        .flatMap((r) => expected16(all, month(), r))
        .filter((x) => ['Missing', 'Check later'].includes(x.status)).length +
      (p.closed || []).filter((c) =>
        (all[c.day] || []).flatMap(expandDay).some((x) => conflict16(x, c, api.desk.config)),
      ).length;
    legend16(state, api);
    el('issues16').textContent = n || '';
    const keys = new Set(p.comments?.map((r) => r.key));
    el('calendarSheet')
      .querySelectorAll('[data-key]')
      .forEach((b) => b.classList.toggle('commented16', keys.has(b.dataset.key)));
    fit();
  };
  api.start16 = (e) => {
    el('group16').open = !!(
      e.info?.also16?.length ||
      e.info?.roomWait16 ||
      e.info?.timeWait16 ||
      Object.keys(e.info?.skip16 || {}).length
    );
    el('also16').innerHTML = groupChoices(e.info?.also16);
    for (const k of ['roomWait16', 'timeWait16']) el(k).checked = !!e.info?.[k];
    el('skip16').value = Object.entries(e.info?.skip16 || {})
      .map(([d, k]) => d + ' ' + k)
      .join('\n');
  };
  api.extra16 = (info) => {
    info.also16 = [...el('also16').querySelectorAll(':checked')]
      .map((b) => b.value)
      .filter((v) => v !== el('audience').value);
    for (const k of ['roomWait16', 'timeWait16']) info[k] = el(k).checked;
    info.skip16 = {};
    for (const line of el('skip16')
      .value.split('\n')
      .filter((l) => l.trim())) {
      const [d, k] = line.trim().split(/\s+/);
      if (!validDay(d) || !['cancel', 'skip'].includes(k))
        throw Error('Use YYYY-MM-DD skip or YYYY-MM-DD cancel for each weekly exception.');
      info.skip16[d] = k;
    }
  };
}
