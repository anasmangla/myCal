import { esc } from './planner.js';
import { shift, shortDate } from '../features/schedule.js';
import { offsetOf, shiftedDays } from '../features/program.js';
export function extraInputs(d, i, field) {
  return (
    (d.more || [])
      .map(
        (x, j) =>
          `<section class="extraSession" data-extra="${j}"><div class="programLine"><b>Session ${j + 2}</b>${['private', 'cancelled'].map((k) => `<label><input type="checkbox" data-offset="${i}" data-prop="${k}" ${x[k] ? 'checked' : ''}> ${k}</label>`).join('')}<button type="button" data-remove="${i}">Remove</button></div><div class="sessionInputs">${field(i, 'activity', 'Activity', x.activity, 'maxlength="120"')}${field(i, 'venue', 'Venue', x.venue, 'maxlength="150"')}<label>Start ${field(i, 'start', 'Start', x.start, 'type="time"')}</label><label>End ${field(i, 'end', 'End', x.end, 'type="time"')}</label></div></section>`,
      )
      .join('') +
    `<div class="programLine"><button type="button" data-add="${i}">+ Add session</button><button type="button" data-fill="${i}">Copy day…</button></div>`
  );
}
const brief = (d) =>
  [
    d.gap ? 'Break' : '',
    d.start,
    d.activity,
    d.venue,
    d.private ? 'Private' : '',
    d.cancelled ? 'Cancelled' : '',
  ]
    .filter(Boolean)
    .join(' · ');
const dayTitle = (d) => [d, ...(d.more || [])].map(brief).join(' / ');
export function schedules(days, labels) {
  const src = structuredClone(days);
  for (const [k, v] of Object.entries(labels || {})) if (v) (src[k] ??= {}).activity ||= v;
  return src;
}
export function fillRows(root, first, count, days, i, done) {
  const box = root.querySelector('[data-fill="' + i + '"]').closest('.sessionRow');
  box.querySelector('.copyRows')?.remove();
  const guard = (d) =>
    d && (d.gap || [d, ...(d.more || [])].some((x) => x.cancelled || x.sessionCancelled || x.private));
  box.insertAdjacentHTML(
    'beforeend',
    `<section class="copyRows"><strong>Copy ${shortDate(shift(first, i))} to</strong><p>Private, cancelled and break dates are protected. Other existing schedules need Replace enabled.</p><label><input type="checkbox" data-replace> Replace existing schedules</label><div class="mapRows">${Array.from({ length: count }, (_, k) => (k === i ? '' : `<label><input type="checkbox" data-dest="${k}" ${days[k] ? 'disabled' : ''}> ${shortDate(shift(first, k))} · ${days[k] ? esc(dayTitle(days[k]) || 'Custom') + (guard(days[k]) ? ' 🔒' : '') : 'Blank'}</label>`)).join('')}</div><button type="button" data-apply>Copy checked dates</button></section>`,
  );
  const inputs = box.querySelectorAll('[data-dest]');
  box.querySelector('[data-replace]').onchange = (e) => {
    for (const t of inputs) {
      const d = days[t.dataset.dest];
      t.disabled = !!(d && (!e.target.checked || guard(d)));
      if (t.disabled) t.checked = false;
    }
  };
  box.querySelector('[data-apply]').onclick = () => {
    for (const t of inputs)
      if (t.checked && !t.disabled) days[t.dataset.dest] = structuredClone(days[i] || {});
    done(days);
  };
}
export function mapping(old, first, last, days, move = false) {
  if (!Object.keys(days).length) return '';
  const n = offsetOf(first, last) + 1;
  return `<section class="remap"><strong>Review custom dates before applying</strong><select aria-label="Date handling" data-mode><option value="fixed">Keep calendar dates</option><option value="move" ${move ? 'selected' : ''}>Move with program</option></select><div class="mapRows">${Object.entries(
    days,
  )
    .map(
      ([k, d]) =>
        `<label>${shortDate(shift(old, +k))} · ${esc(dayTitle(d) || 'Custom hours')} <input aria-label="Reassign ${shift(old, +k)}" type="date" min="${first}" max="${last}" data-map="${k}" value="${shift(move ? first : old, +k)}"><span><input type="checkbox" data-omit="${k}"> Drop</span></label>`,
    )
    .join('')}</div><span role="alert"></span></section>`;
}
export function remap(root, old, first, last, days) {
  const q = (s) => root.querySelector(s),
    mode = q('[data-mode]');
  if (!mode) return () => days;
  const fields = root.querySelectorAll('[data-map]');
  function check() {
    for (const t of fields) {
      const drop = q('[data-omit="' + t.dataset.map + '"]').checked;
      t.disabled = drop;
      t.classList.toggle('outRange', !drop && (!t.value || !t.validity.valid));
    }
  }
  mode.onchange = () => {
    for (const t of fields) t.value = shift(mode.value === 'move' ? first : old, +t.dataset.map);
    check();
  };
  root.querySelector('.remap').oninput = check;
  check();
  return () => {
    const targets = {};
    for (const t of fields) targets[t.dataset.map] = t.disabled ? 'drop' : offsetOf(first, t.value);
    try {
      const r = shiftedDays(days, 0, offsetOf(first, last) + 1, targets);
      if (r.lost.length) throw Error('Reassign the highlighted dates or explicitly choose Drop.');
      return r.rows;
    } catch (err) {
      q('.remap [role=alert]').textContent = err.message;
      return null;
    }
  };
}
