import { panel, el, close, esc } from './planner.js';
import { makeSchedule, shortDate, endOfMonth, shift, islamicNote, today } from '../features/schedule.js';
import { buildIslamicLabels, simpleUSHolidays } from './calendar-renderer.js';
import { series, ordered } from '../features/planning.js';
import { gameStatus } from '../features/sports.js';
import { currentMonths, historyFor } from '../storage/indexeddb.js';
import { flushed } from '../storage/persistence.js';
import { twoMonths } from './two-months.js';
const fields = {
  location: 'Venue',
  audience: 'Audience',
  startTime: 'Start time',
  endTime: 'End time',
  title: 'Title',
  notes: 'Notes',
  color: 'Color',
  visibility: 'Visibility',
};
const repeatable = ['location', 'audience', 'startTime', 'endTime', 'color'];
const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function edits(old, next) {
  const list = [];
  for (const b of next.events) {
    const a = old.events.find((x) => x.id === b.id);
    if (!a) continue;
    for (const k in fields)
      if ((a[k] || '') !== (b[k] || ''))
        list.push({ id: b.id, title: b.title, field: k, before: a[k] || '', after: b[k] || '' });
    for (const k of ['program', 'short', 'paint', 'cancelled', 'room'])
      if (!equal(a.info?.[k], b.info?.[k]))
        list.push({
          id: b.id,
          title: b.title,
          field: k,
          info: true,
          before: a.info?.[k],
          after: b.info?.[k],
          span: b.startDate + b.endDate,
        });
  }
  return list;
}
function setChange(e, k, v, info) {
  if (!info && ['startTime', 'endTime'].includes(k)) {
    const a = k === 'startTime' ? v : e.startTime,
      b = k === 'endTime' ? v : e.endTime;
    if (b && (!a || (b <= a && e.info?.program?.timing !== 'continuous')))
      throw Error('Check the event hours in the editor first.');
    if (k === 'startTime') {
      e.allDay = !a;
      e.timePending = false;
    }
  }
  if (info) {
    e.info ??= {};
    if (v === undefined) delete e.info[k];
    else e.info[k] = structuredClone(v);
  } else e[k] = v;
}
function describe(v) {
  return v && typeof v === 'object'
    ? v.name || (v.layout || 'Custom') + ' · ' + Object.keys(v.days || {}).length + ' dates'
    : String(v ?? '') || 'Blank';
}
function similar(state, api, it) {
  panel(
    'Select similar events',
    `<h3>${esc(it.event.title)}</h3><p>Match all checked fields in this view. Uncheck an event to leave it out.</p><div class="criteria13">${['Venue', 'Weekday', 'Audience', 'Source'].map((s, i) => `<label><input type="checkbox" value="${i}" ${i === 0 ? 'checked' : ''}> ${s}</label>`).join('')}</div><div id="similarItems"></div><div class="panelActions"><button id="selectMatches" class="primary"></button></div>`,
  );
  const match = (x) => [
      String(x.location || '')
        .trim()
        .toLowerCase(),
      new Date(x.occurrenceDate).getUTCDay(),
      x.event.audience,
      x.event.league || (x.isUsaJamaat ? 'national' : 'local'),
    ],
    base = match(it);
  let matched;
  function update() {
    const picks = [...el('similarItems').querySelectorAll(':checked')].map((n) => matched[n.value]);
    el('selectMatches').disabled = !picks.length;
    el('selectMatches').textContent = 'Select ' + picks.length + ' events';
    el('selectMatches').onclick = () => {
      close();
      api.chooseEvents(picks);
    };
  }
  function show() {
    const checks = [...document.querySelectorAll('.criteria13 :checked')].map((n) => +n.value);
    matched = [
      ...new Map(
        ordered(state.rows)
          .filter((x) => checks.every((k) => match(x)[k] === base[k]))
          .map((x) => [x.seriesKey, x]),
      ).values(),
    ];
    el('similarItems').innerHTML = matched
      .map(
        (x, i) =>
          `<label class="sortBand"><input type="checkbox" checked value="${i}">${esc([shortDate(x.occurrenceDate), x.event.title, x.location].filter(Boolean).join(' · '))}</label>`,
      )
      .join('');
    update();
  }
  document.querySelector('.criteria13').onchange = show;
  el('similarItems').onchange = update;
  show();
}
function layerCounts(state) {
  const d = state.doc,
    month = d.month,
    [y, m] = month.split('-').map(Number),
    first = month + '-01',
    last = endOfMonth(month),
    base = { ...d, settings: { ...d.settings, showUsaJamaat: true }, proofLeagues: ['nhl', 'nfl'] },
    rows = series(makeSchedule(base, state.filter));
  const layers = { local: [], usaJamaat: [], holidays: [], islamic: [], nhl: [], nfl: [] };
  for (const i of rows)
    layers[i.event.league || (i.isUsaJamaat ? 'usaJamaat' : 'local')].push(i.occurrenceDate);
  const hidden = d.settings.hiddenMeta || {},
    hd = simpleUSHolidays(y, m);
  for (let date = first; date <= last; date = shift(date, 1)) {
    if (hd.has(date) && !hidden.holidays?.includes(date)) layers.holidays.push(date);
    if (
      islamicNote(
        date,
        buildIslamicLabels(date),
        d.settings.showUsaJamaat !== false && state.filter === 'All',
      )?.text &&
      !hidden.islamic?.includes(date)
    )
      layers.islamic.push(date);
  }
  const now = today();
  for (const [k, v] of Object.entries(layers)) {
    const toggle = el(k + 'Toggle'),
      label = toggle.parentElement;
    let b = label.querySelector('small');
    if (!b) {
      b = document.createElement('small');
      b.className = 'layer13';
      label.append(b);
    }
    const game = ['nhl', 'nfl'].includes(k) ? gameStatus(k, month) : '';
    b.textContent = !v.length && game ? '…' : String(v.length);
    const next = v.sort().find((x) => x >= now);
    label.title = [
      next
        ? 'Next · ' + shortDate(next)
        : v.length
          ? 'First · ' + shortDate(v[0])
          : game || 'No dates this month',
      v.length && game ? game : '',
      'Alt-click to isolate',
    ]
      .filter(Boolean)
      .join(' · ');
  }
}
export function bindSelection(state, api, hover) {
  let repeat = null,
    session = [];
  api.track13 = (a, b, reason) => {
    if (['undo', 'redo', 'lock-month', 'unlock-month', 'share-edition'].includes(reason)) return;
    const changes = edits(a, b);
    session.unshift(
      ...changes.map((c) => ({
        ...c,
        month: b.month,
        working: !!b.workingOn,
        time: new Date().toISOString(),
      })),
    );
    session = session.slice(0, 100);
    const r = changes.filter((c) => repeatable.includes(c.field) && c.after);
    if (r.length === 1) repeat = r[0];
  };
  api.similar = (it) => similar(state, api, it);
  api.refineSelection = (bar, list, day) => {
    const action = (id, name, fn) => {
      const b = document.createElement('button');
      b.id = id;
      b.textContent = name;
      b.onclick = fn;
      bar.append(b);
    };
    if (day) {
      action('dayAdd13', 'Add', () => api.add(day));
      action('dayNote13', 'Note', () => api.note(day));
      if (api.pasted?.()) action('dayPaste13', 'Paste', () => api.duplicate(api.pasted(), day));
    }
    if (list.length === 1) {
      const it = list[0];
      el('pickEdit').textContent = 'Edit';
      el('pickEdit').onclick = () => api.run('edit', it);
      bar.querySelector('strong').textContent = it.event.title.slice(0, 38);
      if (it.program) {
        action('pickSessions', 'Sessions', () => {
          api.programDialog(it);
          el('programQuick')?.querySelector('.openGrid13')?.click();
        });
        action('pickLayout', 'Layout', () => api.run('program', it));
      } else action('pickQuick', 'F2 · Quick edit', () => api.run('inline', it));
      action('pickStyle', 'Style', () => api.styles(it));
      action(
        'pickVis',
        it.isUsaJamaat || it.event.league
          ? 'Visibility…'
          : it.event.visibility === 'private'
            ? 'Make public'
            : 'Make private',
        () => api.run('private', it),
      );
      action('similar13', 'Select similar', () => api.similar(it));
    }
  };
  const repeatLast = (it) => {
    if (!repeat || !it) return api.notice('Edit a venue, audience, time or color, then select a target.');
    if (!api.editable()) return;
    const { field, after } = repeat;
    if (
      !confirm(
        it.event.title +
          ' · ' +
          fields[field] +
          '\n' +
          describe(it.event[field]) +
          ' → ' +
          describe(after) +
          (it.isUsaJamaat || it.event.league ? '\nCreates a local copy.' : '') +
          '\nApply to the entire event?',
      )
    )
      return;
    try {
      setChange(structuredClone(it.event), field, after);
      setChange(api.desk.personalize(it), field, after);
      api.save('event-repeat-field');
    } catch (err) {
      alert(err.message);
    }
  };
  window.addEventListener(
    'keydown',
    (ev) => {
      if (
        ev.key === 'F4' &&
        !ev.altKey &&
        !ev.ctrlKey &&
        !document.querySelector('dialog[open],.modal.show')
      ) {
        ev.preventDefault();
        repeatLast(api.selection13()[0] || hover());
      }
    },
    true,
  );
  el('repeat13Btn').onclick = () => repeatLast(api.selection13()[0] || hover());
  el('twoMonths').onclick = () => twoMonths(state, api).catch((e) => alert(e.message));
  el('timeline13').onclick = async () => {
    const doc = state.doc,
      key = doc.month;
    try {
      await flushed();
      const snapshots = (await historyFor(key))
        .map((r) => (doc.workingOn ? r.snapshot.correction : r.snapshot))
        .filter(Boolean);
      if (doc !== state.doc) return;
      const list = session.filter((c) => c.month === key && c.working === !!doc.workingOn);
      for (let i = 0; i + 1 < snapshots.length; i++)
        for (const c of edits(snapshots[i + 1], snapshots[i]))
          if (
            !list.some(
              (x) =>
                x.id === c.id && x.field === c.field && equal(x.after, c.after) && equal(x.before, c.before),
            )
          )
            list.push({ ...c, time: snapshots[i].updatedAt });
      panel(
        'Recent field changes',
        `<p>Restore one field on an existing local event. The other edits stay in place. Use recovery history for entire months or deleted events.</p>${
          list
            .map((c, i) => {
              const e = doc.events.find((x) => x.id === c.id),
                cur = c.info ? e?.info?.[c.field] : e?.[c.field];
              return `<div class="sortBand"><div><strong>${esc(c.title)} · ${fields[c.field] || c.field}</strong><p>${esc(describe(c.before))} → ${esc(describe(c.after))}${!equal(cur, c.after) ? ' · Current value ' + esc(describe(cur)) : ''}</p><small>${new Date(c.time).toLocaleString('en-US', { timeZone: 'America/New_York', timeZoneName: 'short' })}</small></div><button data-revert="${i}" ${!e || doc.settings.approved || equal(cur, c.before) || (c.field === 'program' && e.startDate + e.endDate !== c.span) ? 'disabled' : ''}>Restore field</button></div>`;
            })
            .join('') || '<p>No recent field edits in this month.</p>'
        }`,
      );
      document.querySelectorAll('[data-revert]').forEach(
        (b) =>
          (b.onclick = () => {
            const c = list[b.dataset.revert],
              e = doc.events.find((x) => x.id === c.id);
            if (
              !e ||
              !api.editable() ||
              !confirm('Restore ' + (fields[c.field] || c.field) + ' · ' + describe(c.before) + '?')
            )
              return;
            try {
              setChange(e, c.field, c.before, c.info);
              close();
              api.save('event-restore-field');
            } catch (err) {
              alert(err.message);
            }
          }),
      );
    } catch (err) {
      alert(err.message);
    }
  };
  api.selectionRefresh = () => {
    layerCounts(state);
    const b = el('repeat13Btn');
    b.hidden = !repeat;
    if (repeat) {
      b.title = 'F4 · ' + fields[repeat.field] + ' → ' + repeat.after;
      b.textContent = 'F4 · ' + String(repeat.after).slice(0, 18);
    }
  };
}
