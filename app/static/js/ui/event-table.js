import {cellTools} from './month15.js';
import { el, esc, panel, close } from './planner.js';
import { shortDate, clock } from '../features/schedule.js';
import { adjustTime } from '../features/workflow.js';
import { checks } from '../features/planning.js';
const set = (id, fn) => (el(id).onclick = fn);
export function bindTable(state, api) {
  const allowed = (items) => {
    if (!items.length) {
      alert('No matching events.');
      return false;
    }
    return api.editable();
  };
  function apply(changes) {
    if (!changes.length || !api.editable()) return;
    if (
      changes.some(({ it }) => it.isUsaJamaat || it.event.league) &&
      !confirm('Create local overrides for changed national events and games?')
    )
      return;
    for (const { it, patch } of changes) {
      const event = api.desk.personalize(it);
      if (patch.title && patch.title !== event.title) {
        event.labels = {};
        event.info = { ...event.info, short: '', urdu: '' };
      }
      if ('startTime' in patch)
        Object.assign(patch, { allDay: !patch.startTime, timePending: !patch.startTime });
      Object.assign(event, patch, { updatedAt: new Date().toISOString() });
    }
    close();
    api.save('event-table');
    api.notice('Updated ' + changes.length + ' entries');
  }
  function sheet(title, body, saveLabel) {
    panel(
      title,
      `<div class="studioBody"><p>Changes apply to the selected series. National events and games become local overrides.</p>
    ${body}<div class="tableFoot"><span id="tableError" role="status"></span><button id="tableBack">Back to review</button><button class="primary" id="tableCommit">${saveLabel}</button></div></div>`,
      true,
    );
    set('tableBack', () => el('reviewBtn').click());
  }
  api.editCells = (items) => {
    if (!allowed(items)) return;
    sheet(
      'Edit event cells',
      `<p>Tab moves across columns. Enter moves down. A blank start means time to be announced.</p>
   <div class="cellTable"><div><b>Date</b><b>Full title</b><b>Venue</b><b>Start</b><b>End</b></div>
   ${items.map(({ event: e, occurrenceDate: d }, i) => `<div data-cellrow="${i}"><b>${shortDate(d)}</b>${['title', 'location', 'startTime', 'endTime'].map((k, j) => `<input aria-label="${k} ${i + 1}" maxlength="200" type="${j > 1 ? 'time' : 'text'}" value="${esc(e[k])}">`).join('')}<small></small></div>`).join('')}</div>`,
      'Save changes',
    );
    const rows = [...document.querySelectorAll('[data-cellrow]')];
    function collect() {
      let errors = 0;
      const changes = [];
      rows.forEach((row, i) => {
        const it = items[i],
          entries = [...row.querySelectorAll('input')];
        const [title, location, startTime, endTime] = entries.map((n) => n.value.trim());
        const error = !title
          ? 'A title is required.'
          : entries.some((n) => n.validity.badInput)
            ? 'Enter a valid time.'
            : endTime && (!startTime || endTime <= startTime)
              ? 'End must follow start.'
              : '';
        row.querySelector('small').textContent = error;
        row.classList.toggle('invalid', !!error);
        if (error) errors++;
        const patch = Object.fromEntries(
          Object.entries({ title, location, startTime, endTime }).filter(
            ([k, v]) => (it.event[k] || '') !== v,
          ),
        );
        if (Object.keys(patch).length) changes.push({ it, patch });
      });
      el('tableError').textContent = errors ? errors + ' rows need attention' : changes.length + ' changed';
      el('tableCommit').disabled = !!errors || !changes.length;
      return changes;
    }
    rows.forEach((row, i) => {
      row.oninput = collect;
      row.onkeydown = (e) => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        const col = [...row.querySelectorAll('input')].indexOf(e.target);
        rows[i + (e.shiftKey ? -1 : 1)]?.querySelectorAll('input')[col]?.focus();
      };
    });
    cellTools(state,rows,items,collect);collect();
    set('tableCommit', () => apply(collect()));
  };
  api.replaceFields = (items) => {
    if (!allowed(items)) return;
    sheet(
      'Find and replace',
      `<div class="deskGrid"><label>Field<select id="replaceColumn"><option value="location">Venue</option><option value="title">Title</option></select></label><label>Find<input id="findText" maxlength="200"></label><label>Replace with<input id="newText" maxlength="200"></label></div><div id="matches"></div>`,
      'Replace checked',
    );
    let changes = [];
    const render = () => {
      const k = el('replaceColumn').value,
        from = el('findText').value,
        to = el('newText').value;
      changes = [];
      if (from) {
        const pattern = new RegExp(from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
        for (const it of items) {
          const raw = it.event[k] || '',
            v = raw.replace(pattern, () => to).trim();
          if (v === raw) continue;
          const bad = (k === 'title' && !v) || v.length > 200;
          const label = raw
            .split(new RegExp('(' + pattern.source + ')', 'gi'))
            .map((part, i) => (i % 2 ? '<mark>' + esc(part) + '</mark>' : esc(part)))
            .join('');
          changes.push({ it, patch: { [k]: v }, label, bad });
        }
      }
      el('matches').innerHTML =
        changes
          .map(
            ({ it, label, bad, patch }, i) =>
              `<label class="studioLine"><input type="checkbox" data-match="${i}" ${bad ? 'disabled' : 'checked'}><b>${shortDate(it.occurrenceDate)}</b><span>${label} → ${bad ? 'Invalid length' : esc(patch[k]) || 'Blank'}</span></label>`,
          )
          .join('') || '<p>Enter a matching spelling and its replacement.</p>';
      el('tableCommit').disabled = !changes.some((c) => !c.bad);
    };
    for (const k of ['replaceColumn', 'findText', 'newText']) el(k).oninput = render;
    render();
    set('tableCommit', () =>
      apply([...document.querySelectorAll('[data-match]:checked')].map((c) => changes[+c.dataset.match])),
    );
  };
  api.shiftTimes = (items) => {
    if (!allowed(items)) return;
    sheet(
      'Shift times together',
      `<div class="deskGrid"><label>Direction<select id="direction"><option value="1">Later</option><option value="-1">Earlier</option></select></label><label>Minutes<input type="number" value="30" id="minuteShift" min="1" max="1439" required></label></div><div id="shiftList"></div><div id="shiftRisk"></div>`,
      'Apply time shift',
    );
    let changes = [];
    function render() {
      const delta = +el('minuteShift').value * Number(el('direction').value),
        simulate = structuredClone(state.doc);
      let invalid = !el('minuteShift').checkValidity();
      const keys = new Map();
      changes = [];
      el('shiftList').innerHTML = items
        .map((it) => {
          const e = it.event,
            patch = { startTime: adjustTime(e.startTime, delta), endTime: adjustTime(e.endTime, delta) };
          const bad = patch.startTime === null || patch.endTime === null;
          if (bad) invalid = true;
          if (!bad && e.startTime) {
            changes.push({ it, patch });
            keys.set(it.seriesKey, patch);
            const copy = simulate.events.find((x) => x.id === e.id);
            if (copy) Object.assign(copy, patch);
            else {
              const type = it.isUsaJamaat ? 'usaJamaatSeries' : 'personal';
              (simulate.settings.hiddenMeta[type] ??= []).push(it.seriesKey);
              simulate.events.push({ ...e, ...patch, id: 'preview-' + it.seriesKey });
            }
          }
          return `<div class="studioLine"><b>${shortDate(it.occurrenceDate)} · ${esc(e.title)}</b>${esc(it.when)} → ${!e.startTime ? 'No time · skipped' : bad ? 'Crosses midnight' : esc(clock({ ...e, ...patch }, it.occurrenceDate))}</div>`;
        })
        .join('');
      const changed = (i) => keys.has(i?.seriesKey) || i?.event.id?.startsWith('preview-');
      const warnings = checks(simulate, api.desk.config).filter(
        (r) => r.other && (changed(r.it) || changed(r.other)),
      );
      el('shiftRisk').innerHTML =
        warnings
          .map(
            (r) =>
              `<p>${shortDate(r.day)} · ${esc(r.reason)} · ${esc(r.it.event.title)} / ${esc(r.other.event.title)}</p>`,
          )
          .join('') || 'No room, travel or duplicate conflicts detected.';
      el('tableError').textContent = invalid
        ? 'Choose whole minutes within the same date.'
        : changes.length + ' timed entries';
      el('tableCommit').disabled = invalid || !changes.length;
    }
    el('direction').oninput = el('minuteShift').oninput = render;
    render();
    set('tableCommit', () => apply(changes));
  };
}
