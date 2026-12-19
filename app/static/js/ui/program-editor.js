import {recalc16} from '../features/session16.js';
import {refreshLinks} from '../features/program15.js';
import {special15} from '../features/style15.js';
import {swatch as drawSwatch,preset} from './swatch.js';
import {cost} from './program15.js';
import { sessionIssue } from '../features/program-tools.js';
import { gridOptions, openSessions } from './program-grid.js';
import { currentMonths } from '../storage/indexeddb.js';
import { extraInputs, fillRows, mapping, remap, schedules } from './session-tools.js';
import { el, esc, panel, close } from './planner.js';
import { shortDate, shift } from '../features/schedule.js';
import {
  programFor,
  isRange,
  offsetOf,
  sliceItems,
  sliceInfo,
  singleDay,
  themes,
  layouts,
  patterns,
} from '../features/program.js';

const names = ['One banner', 'Daily schedule', 'Numbered key', 'Highlights'];
const notes = [
  'One title across the dates. Only cancellations appear below the banner.',
  'Print each day’s time, activity and venue below the shared title.',
  'Keep the grid compact. Match the number to a schedule below the calendar.',
  'Print opening, closing, highlighted sessions and exceptions. Routine dates keep the banner.',
];
const dateLabel = (d) =>
  new Date(d + 'T12:00Z').toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
const swatch = (t, p) =>
  '<i style="--programColor:' + t[2] + '" class="schemeSample motif-' + p + '"><u></u></i>';
const field = (i, kind, label, val, attr = '') =>
  '<input data-offset="' +
  i +
  '" data-prop="' +
  kind +
  '" aria-label="' +
  label +
  ' for day ' +
  (i + 1) +
  '" placeholder="' +
  label +
  '" value="' +
  esc(val) +
  '" ' +
  attr +
  '>';
function picker(root, event, focus, inline = false) {
  const data = structuredClone(programFor(event));
  let first = event.startDate,
    last = event.endDate,
    labels = structuredClone(event.labels || {}),
    days = data.days;
  let page = Math.max(0, Math.floor(offsetOf(first, focus || first) / 5) || 0),
    expanded = data.layout !== 'banner',
    touched = !!event.info?.program;
  let base = 0,
    pending = false,
    anchor = first,
    keepLength = false;
  const q = (s) => root.querySelector(s);
  function render() {
    const count = offsetOf(first, last) + 1;
    root.hidden = !((count > 1 || data.single || pending) && count <= 3661);
    if (pending) {
      const src = schedules(days, labels);
      root.innerHTML =
        mapping(anchor, first, last, src, keepLength) +
        '<button type="button" class="applyMap">Apply session dates</button>';
      const readMap = remap(root, anchor, first, last, src);
      q('.applyMap').onclick = () => {
        const next = readMap();
        if (!next) return;
        days = next;
        labels = {};
        pending = false;
        anchor = first;
        data.single = count === 1;
        render();
      };
      return;
    }
    if (root.hidden) return;
    page = Math.min(page, Math.floor((count - 1) / 5));
    const at = page * 5,
      index = layouts.indexOf(data.layout);
    const theme = themes.find((t) => t[0] === data.theme);
    root.innerHTML = `<div class="programPanel">
    <div class="programLine"><b>Multi-day layout</b><span>${count} days</span></div>
    <div class="layoutChoices">${layouts.map((k, i) => `<button type="button" data-layout="${k}" aria-pressed="${i === index}"><i class="bi bi-${['calendar-range', 'calendar-week', 'list-ol', 'stars'][i]}"></i>${names[i]}</button>`).join('')}</div>
    <p>${notes[index]}</p>${gridOptions(data,{startDate:first,endDate:last})}
    <label class="programLine">Timing<select class="timingMode"><option value="daily">Daily hours</option><option value="continuous" ${data.timing === 'continuous' ? 'selected' : ''}>Continuous · arrival to departure</option></select></label>
    ${data.timing === 'continuous' ? '<p>Enter arrival and departure in the main time fields. Use Daily schedule or Numbered key to print times.</p>' : ''}
    <div class="programLine"><b>Color &amp; pattern</b><span>${theme[1]}</span></div>
    <div class="themeChoices">${themes.map((t) => `<button type="button" data-theme="${t[0]}" aria-pressed="${t === theme}" title="${t[1]} · ${t[4]}">${swatch(t, t[4])}${t[1]}</button>`).join('')}</div>
    <div class="programLine sampleLine"><span class="programSample motif-${data.pattern}" style="--programColor:${theme[2]}"><u></u><b></b></span><select aria-label="Banner pattern" class="patternChoice">${patterns.map((v, i) => `<option value="${v}" ${v === data.pattern ? 'selected' : ''}>${['Solid', 'Stripes', 'Dots', 'Double line','Chevrons','Waves','Crosshatch','Diamonds','Circles','Open squares'][i]}</option>`).join('')}</select></div>
    <details class="programDetails" ${expanded ? 'open' : ''}><summary>Day details &amp; cancellations</summary>
    <p>Blank fields use the main event. Private hides that session’s details on the community copy. The event dates stay visible.</p>
    ${count > 5 ? `<div class="programLine"><button type="button" data-page="-1" ${at ? '' : 'disabled'}>‹ Earlier</button>Days ${at + 1}–${Math.min(count, at + 5)} of ${count}<button type="button" data-page="1" ${count <= at + 5 ? 'disabled' : ''}>Later ›</button></div>` : ''}
    <div class="sessionRows">${Array.from({ length: Math.min(5, count - at) }, (_, j) => {
      const i = at + j,
        d = days[i + base] || {},
        date = shift(first, i);
      const check = (key, title) =>
        `<label><input data-offset="${i}" data-prop="${key}" type="checkbox" ${d[key] ? 'checked' : ''} aria-label="${title} for ${dateLabel(date)}">${title}</label>`;
      return `<div class="sessionRow" data-session="${date}"><div class="programLine"><strong>${dateLabel(date)}</strong>${check('gap', 'Break')}${check('private', 'Private')}${check('cancelled', d.more?.length ? 'Cancel day' : 'Cancelled')}</div>
      ${d.more?.length ? check('sessionCancelled', 'Cancel first session') : ''}<div class="sessionInputs">${field(i, 'activity', 'Activity', d.activity ?? labels[i + base] ?? '', 'maxlength="120"')}${field(i, 'venue', 'Venue', d.venue, 'maxlength="150"')}
       <label>Start ${field(i, 'start', 'Start', d.start, 'type="time"')}</label><label>End ${field(i, 'end', 'End', d.end, 'type="time"')}</label></div>${extraInputs(d, i, field)}</div>`;
    }).join('')}</div></details></div>`;
    if (inline) {
      const follows = document.createElement('div');
      follows.className = 'venueDefaults13';
      q('.openGrid13').after(follows);
      summary();
    }
    sample();
    q('.programDetails').ontoggle = (e) => {
      expanded = e.currentTarget.open;
    };
  }
  function summary() {
    const follows = q('.venueDefaults13');
    if (!follows || root.hidden || !inline) return;
    const venue = el('location').value.trim(),
      n = offsetOf(first, last) + 1;
    const main = [],
      overrides = [];
    for (let i = 0; i < n; i++) {
      const d = days[i + base] || {};
      if (d.gap) continue;
      for (const s of [d, ...(d.more || [])]) {
        const label = [shortDate(shift(first, i)), s.activity].filter(Boolean).join(' · ');
        if (s.venue) overrides.push(label + ' — ' + s.venue);
        else main.push(label);
      }
    }
    follows.innerHTML =
      '<details><summary>' +
      main.length +
      ' follow ' +
      esc(venue || 'the main venue') +
      ' · ' +
      overrides.length +
      ' exceptions</summary><p>' +
      esc(main.join(', ') || 'No defaults') +
      '</p><p>' +
      esc(overrides.join(', ')) +
      '</p></details>';
  }
  function sample() {
    const b = q('.programSample b');
    if(b){
     const n=b.parentElement;
     n.querySelectorAll('.motifTab').forEach(x=>x.remove());n.style.removeProperty('padding-top');n.classList.remove('styledItem');
     if(special15.includes(data.pattern))drawSwatch(n,{...preset(themes.find(t=>t[0]===data.theme)),pattern:data.pattern,strength:45})
    }
    if (b)
      b.textContent =
        (data.layout === 'key' ? '1 · ' : '') +
        ((inline ? el('title').value : event.title) || 'Program') +
        ' · ' +
        shortDate(first) +
        '–' +
        shortDate(last);
  }
  root.onclick = (e) => {
    const b = e.target.closest('button');
    if (!b || !root.contains(b)) return;
    const { layout, theme, page: step } = b.dataset;
    if (b.matches('.openGrid13')) {
      const live = { ...event, startDate: first, endDate: last };
      if (inline) for (const k of ['title', 'location', 'startTime', 'endTime']) live[k] = el(k).value;
      return openSessions(live, schedules(days, labels), (next) => {
        days = next;
        labels = {};
        touched = true;
        expanded = true;
        if (data.layout === 'banner') data.layout = 'daily';
        render();
        root.dispatchEvent(new Event('input', { bubbles: true }));
      });
    }
    if (layout) {
      data.layout = layout;
      expanded = layout !== 'banner';
      touched = true;
    } else if (theme) {
      data.resetPaint = true;
      data.styled = true;
      data.theme = theme;
      data.pattern = themes.find((t) => t[0] === theme)[4];
      touched = true;
    } else if (b.hasAttribute('data-add')) {
      const d = (days[b.dataset.add] ??= {});
      (d.more ??= []).push({});
      expanded = true;
      touched = true;
      if (data.layout === 'banner') data.layout = 'daily';
    } else if (b.hasAttribute('data-remove')) {
      const d = days[b.dataset.remove];
      d.more.splice(+b.closest('[data-extra]').dataset.extra, 1);
      if (!d.more.length) delete d.more;
    } else if (b.hasAttribute('data-fill'))
      return fillRows(
        root,
        first,
        offsetOf(first, last) + 1,
        schedules(days, labels),
        +b.dataset.fill,
        (rows) => {
          days = rows;
          labels = {};
          render();
        },
      );
    else if (step) page += +step;
    else return;
    render();
    if (step) q('.programDetails').scrollIntoView({ block: 'nearest' });
  };
  root.oninput = ({ target: t }) => {
    if(t.dataset.free15){const free=new Set(data.free15);if(t.checked)free.add(t.dataset.free15);else free.delete(t.dataset.free15);data.free15=[...free];touched=true;return}
    if(t.dataset.choice==='lane15')q('.cost15').textContent=cost(+t.value);
    if (t.dataset.choice) {
      data[t.dataset.choice] = t.type === 'checkbox' ? t.checked : t.value;
      touched = true;
      return;
    }
    if (t.matches('.timingMode')) {
      data.timing = t.value;
      touched = true;
      if (data.timing === 'continuous' && data.layout === 'banner') data.layout = 'daily';
      render();
      return;
    }
    if (t.matches('.patternChoice')) {
      data.resetPaint = true;
      data.styled = true;
      data.pattern = t.value;
      touched = true;
      q('.programSample').className = 'programSample motif-' + t.value;sample();
      return;
    }
    const { offset, prop } = t.dataset;
    if (!prop) return;
    const k = +offset + base,
      day = (days[k] ??= {}),
      extra = t.closest('[data-extra]'),
      d = extra ? day.more[extra.dataset.extra] : day,
      v = t.type === 'checkbox' ? t.checked : t.value.trim();
    if (v) d[prop] = v;
    else delete d[prop];
    if (!extra && prop === 'activity') delete labels[k];
    if (!Object.keys(day).length) delete days[k];
  };
  function dates(a, b, weekly, lock, timed) {
    if (weekly || !a || !b || b < a) {
      root.hidden = true;
      return;
    }
    if (!anchor) anchor = a;
    if (first !== a || last !== b) {
      keepLength = lock;
      pending = !!Object.keys(schedules(days, labels)).length;
      if (!pending) anchor = a;
    }
    if (!touched && timed) data.layout = 'daily';
    first = a;
    last = b;
    render();
  }
  function read(startTime) {
    if (pending) return { error: 'Apply the reviewed session dates first.' };
    const n = offsetOf(first, last);
    const saved=sliceItems(days,base,base+n);
    let rows;
    try{
     const sync=refreshLinks(saved);
     const show=k=>shortDate(shift(first,k));
     if(sync.updates.length&&!confirm('Update linked dates · '+sync.updates.map(show).join(', ')+(sync.exceptions.length?'\nPreserve exceptions · '+sync.exceptions.map(([k,v])=>show(k)+' '+v).join(', '):'')))return {error:'Review the linked dates under All sessions → Link schedules before saving.'};
     rows=recalc16(sync.next,{...event,startTime,endTime:inline?el('endTime').value:event.endTime}).next
    }catch(err){return {error:err.message}}
    for (const [i, d] of Object.entries(rows)) {
      if (
        !d.gap &&
        !d.cancelled &&
        [d, ...(d.more || [])].some((x) => !x.cancelled && sessionIssue(x, startTime))
      ) {
        expanded = true;
        page = Math.floor(+i / 5);
        render();
        q('[data-offset="' + i + '"][data-prop="end"]')?.focus();
        return {
          error:
            dateLabel(shift(first, +i)) +
            ' needs valid hours. For an overnight session use Ends next day in All sessions.',
        };
      }
    }
    if (Object.values(rows).filter((d) => d.gap).length === n + 1)
      return { error: 'Keep at least one scheduled date.' };
    const program = { ...data, single: n === 0, days: rows };
    return { program, labels: sliceItems(labels, base, base + n) };
  }
  render();
  return { dates, read, sample, summary, draft: () => ({ program: { ...data, days }, labels, anchor }) };
}

export function bindPrograms(state, api) {
  const form = el('eventForm');
  el('lengthLock').insertAdjacentHTML('afterend', '<div class="col-12" id="programEdit" hidden></div>');
  let active;
  api.draftProgram = () => active?.draft();
  api.startProgram = (e, date) => {
    active = picker(el('programEdit'), e, date, true);
    sync();
  };
  function sync() {
    active?.dates(
      el('startDate').value,
      el('endDate').value,
      !!form.querySelector('#weekdayCheckboxes :checked'),
      el('holdSpan').checked,
      el('startTime').value,
    );
  }
  form.addEventListener('change', (e) => {
    if (e.target.matches('#startDate,#endDate,#startTime,#weekdayCheckboxes input')) sync();
  });
  el('clearRecurringWeekdays').addEventListener('click', () => queueMicrotask(sync));
  el('location').addEventListener('input', () => active?.summary());
  el('programEdit').addEventListener('change', () => active?.summary());
  el('title').addEventListener('input', () => active?.sample());
  api.readProgram = () => (el('programEdit').hidden ? {} : active.read(el('startTime').value));
  const commit = (it, program, msg) => {
    if (!api.editable()) return;
    const patch = { program };
    if (program.resetPaint) {
      patch.paint = null;
      delete program.resetPaint;
    }
    api.desk.eventInfo(it, patch);
    state.actionDate = it.occurrenceDate;
    close();
    api.save('event-program');
    api.notice(msg);
  };
  api.programDialog = (it) => {
    if (!api.editable()) return;
    panel(
      'Multi-day layout',
      `<h3>${esc(it.event.title)}</h3><p>${shortDate(it.event.startDate)} – ${shortDate(it.event.endDate)}${it.isUsaJamaat ? ' · Applies to this month’s calendar' : ''}</p><div id="programQuick"></div>
      <p role="alert" id="programError"></p><div class="panelActions keepActions"><button id="discardLayout">Cancel</button><button id="saveLayout" class="primary">Save layout &amp; days</button></div>`,
    );
    const quick = picker(el('programQuick'), it.event, it.occurrenceDate);
    el('discardLayout').onclick = close;
    el('saveLayout').onclick = () => {
      const result = quick.read(it.event.startTime);
      if (result.error) {
        el('programError').textContent = result.error;
        return;
      }
      if (!it.isUsaJamaat) it.event.labels = result.labels;
      commit(it, result.program, 'Updated layout · ' + it.event.title);
    };
  };
  api.cancelDay = (it) => {
    if (!api.editable()) return;
    const p = structuredClone(programFor(it.event)),
      k = offsetOf(it.event.startDate, it.occurrenceDate);
    const d = (p.days[k] ??= {}),
      action = d.cancelled ? 'Reinstate' : 'Cancel';
    if (
      !confirm(
        action +
          ' only ' +
          dateLabel(it.occurrenceDate) +
          ' for ' +
          it.event.title +
          '? Other dates stay unchanged.',
      )
    )
      return;
    d.cancelled = !d.cancelled;
    commit(it, p, (d.cancelled ? 'Cancelled' : 'Reinstated') + ' · ' + dateLabel(it.occurrenceDate));
  };
  document.addEventListener('programresize', ({ detail: { it, side, date } }) => {
    if (!api.editable() || !it.program) return;
    const e = it.isUsaJamaat ? api.original(it, 'all') : it.event;
    const start = side === 'start' ? date : e.startDate,
      end = side === 'end' ? date : e.endDate;
    if (start > end || (start === e.startDate && end === e.endDate)) return;
    const originalDays = schedules(programFor(e).days, e.labels);
    const trimmed = Object.keys(e.info?.program?.days || {}).filter(
      (i) => +i < offsetOf(e.startDate, start) || +i > offsetOf(e.startDate, end),
    ).length;
    const span = offsetOf(start, end) + 1;
    panel(
      'Resize event',
      `<h3>${esc(e.title)}</h3><p>${dateLabel(e.startDate)} – ${dateLabel(e.endDate)}</p>
      <p class="rangeDates">${dateLabel(start)}${span > 1 ? ' – ' + dateLabel(end) : ''} · ${span} ${span > 1 ? 'days' : 'day'}</p>
      <p>Dates that stay in the range keep their details.${trimmed ? ' Please review ' + trimmed + ' customized day(s).' : ''}${it.isUsaJamaat ? ' This creates a local copy for this month.' : ''}</p>
      <div class="panelActions"></div>${mapping(e.startDate, start, end, originalDays)}<p id="lockResize" role="alert"></p><div class="panelActions"><button id="cancelSize">Cancel</button><button class="primary" id="applySize">Apply dates</button></div>`,
    );
    el('cancelSize').onclick = close;
    const readMap = remap(el('plannerDialog'), e.startDate, start, end, originalDays);
    const checkLocks = async () => {
      const months = await currentMonths();
      const locked = [...months].filter(
        ([m, d]) =>
          m !== state.doc.month &&
          d.settings.approved &&
          m <= (end > e.endDate ? end : e.endDate).slice(0, 7) &&
          m >= (start < e.startDate ? start : e.startDate).slice(0, 7),
      );
      if (locked.length && el('lockResize'))
        el('lockResize').textContent =
          'Approved · ' +
          locked.map((x) => x[0]).join(', ') +
          (state.doc.workingOn ? ' · A separate correction will be created.' : ' · Unlock before resizing.');
      return locked.length && !state.doc.workingOn;
    };
    checkLocks();
    el('applySize').onclick = async () => {
      const changed = readMap();
      if (!changed || (await checkLocks()) || !el('applySize')) return;
      if (Object.values(changed).filter((d) => d.gap).length === span) {
        el('lockResize').textContent = 'Keep one scheduled date.';
        return;
      }
      if (!api.editable()) return;
      const source = api.desk.personalize(it);
      if (!source) return;
      const next = {
        ...(span === 1 ? singleDay(source, start) : source),
        startDate: start,
        endDate: end,
        labels: sliceItems(source.labels, offsetOf(source.startDate, start), offsetOf(source.startDate, end)),
      };
      if (span > 1) next.info = sliceInfo(source, start, end);
      if (Object.keys(originalDays).length) {
        next.info = { ...source.info, program: { ...programFor(e), days: changed, single: span === 1 } };
        next.labels = {};
        if (span === 1)
          Object.assign(next, {
            title: source.title,
            startTime: source.startTime,
            endTime: source.endTime,
            location: source.location,
            visibility: source.visibility,
          });
      }
      api.shiftLinked(source, next);
      Object.assign(source, next);
      close();
      state.actionDate = date;
      api.save('event-resize');
      api.notice('Resized · ' + shortDate(start) + ' – ' + shortDate(end));
    };
  });
}
