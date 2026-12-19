import {sessionTools16} from './session16.js';
import {recalc16} from '../features/session16.js';
import {laneFields,scheduleTools} from './program15.js';
import { timelineTools } from './timeline14.js';
import { el, esc } from './planner.js';
import { shift, shortDate, makeSchedule } from '../features/schedule.js';
import {
  splitRows,
  joinRows,
  sessionIssue,
  repeated,
  transfer,
  insertPaste,
} from '../features/program-tools.js';
import { expandDay } from '../features/program.js';
import { appState as state } from '../core/state.js';
export function gridOptions(data,e) {
  const select = (k, values) =>
    `<select data-choice="${k}">${values.map(([v, t]) => `<option value="${v}" ${data[k] === v ? 'selected' : ''}>${t}</option>`).join('')}</select>`;
  return `<button type="button" class="openGrid13 primary"><i class="bi bi-table"></i> All sessions · table, paste & repeat</button>
 <details class="programPrint"><summary>Day count, titles & printed details</summary>
 <label>Numbering ${select('numbering', [
   ['calendar', 'Calendar days'],
   ['active', 'Program days'],
   ['none', 'No numbering'],
 ])}</label>
 <label>Later weeks <input data-choice="continuation" placeholder="Short title" maxlength="60" value="${esc(data.continuation)}"></label>
 <label><input type="checkbox" data-choice="once" ${data.once ? 'checked' : ''}> Print usual hours & venue once</label>
 <label><input type="checkbox" data-choice="strip" ${data.strip ? 'checked' : ''}> Date strip above grid</label><small>Frees a banner lane in each occupied week. Daily sessions stay in their cells.</small>
 ${laneFields(data,e)}</details>`;
}
export function openSessions(e, days, apply) {
  const d = document.createElement('dialog');
  d.className = 'matrix13';
  const first = e.startDate,
    n = Math.round((Date.parse(e.endDate) - Date.parse(first)) / 86400000) + 1;
  const date = (k) => shift(first, +k),
    audiences = [...new Set(['All', ...[...el('audience').options].map((o) => o.value).filter(Boolean)])];
  const sel = (v) =>
    ['', ...audiences]
      .map(
        (a) =>
          `<option value="${esc(a)}" ${a === v ? 'selected' : ''}>${a === 'All' ? 'Everyone' : esc(a || 'Program')}</option>`,
      )
      .join('');
  let rows = structuredClone(days),
    source,
    undo = [],
    queued;
  d.innerHTML = `<header><div><h2>${esc(e.title || 'Program')} · All sessions</h2><small>${esc(first)} – ${esc(e.endDate)} · Buffalo time · Blank fields follow the program. Drag a grip to another date.</small></div><button id="cancel13">Cancel</button></header>
 <div class="matrixBar"><button id="stages16">Phases</button><button id="agenda16">Swap days</button><button id="links16">Timing, groups &amp; makeups</button><button id="windows16">Arrival &amp; pickup</button><button id="edge16">Mark dates</button><button id="timeline14">Timeline</button><button id="block15">Move / copy block</button><button id="linkDays15">Link schedules</button><button id="markers15">Milestones</button><button id="rotate14">Weeks A / B</button><button id="paste13">Paste rows</button><button id="repeat13">Repeat hours</button><button id="undo13">Undo table change</button><span id="default13"></span></div>
 <section id="tools13" hidden></section><div id="warn13" role="alert"></div>
 <div class="tableScroll"><table><thead><tr><th>Date</th><th>Start</th><th>End</th><th>Next day</th><th>Activity</th><th>Venue</th><th>Audience</th><th>Track</th><th>Fixed</th><th>Private</th><th>Cancel</th><th>Highlight</th><th></th></tr></thead><tbody></tbody></table></div>
 <footer><small>Use Tab to advance. Apply, then save the event to publish your edits to the calendar.</small><button class="primary" id="use13">Apply sessions</button></footer>`;
  document.body.append(d);
  const focus = (ev) => {
    if (d.contains(ev.target)) ev.stopPropagation();
  };
  document.addEventListener('focusin', focus, true);
  d.onclose = () => {
    document.removeEventListener('focusin', focus, true);
    d.remove();
  };
  d.showModal();
  const q = (s) => d.querySelector(s),
    body = q('tbody'),
    tools = q('#tools13'),
    warn = q('#warn13');
  const hide = () => {
    tools.hidden = true;
    tools.replaceChildren();
    queued = null;
    warn.textContent = '';
    q('#use13').disabled = false;
  };
  const show = (html) => {
    tools.innerHTML = html;
    tools.hidden = false;
    warn.textContent = '';
    q('#use13').disabled = true;
    tools.insertAdjacentHTML('beforeend', '<button id="closeTools13">Cancel step</button>');
    q('#closeTools13').onclick = hide;
  };
  const remember = () => {
    undo.push(structuredClone(rows));
    if (undo.length > 20) undo.shift();
    q('#undo13').disabled = false;
  };
  const commit = (next) => {
    remember();
    rows = next;
    hide();
    draw();
  };
  sessionTools16(q,show,()=>rows,e,date,n,commit);
  scheduleTools(q,show,()=>rows,e,date,n,commit);
  timelineTools(q, show, () => rows, e, date, n, commit);
  const time = (k, x) => `<input type="time" data-field="${k}" aria-label="${k}" value="${esc(x[k])}">`;
  function draw() {
    const y = q('.tableScroll').scrollTop;
    let count = 0;
    body.innerHTML = Array.from({ length: n }, (_, i) => {
      const day = rows[i] || {};
      if (day.gap)
        return `<tr data-i="${i}" class="dateBreak"><td>${shortDate(date(i))}</td><td colspan="11">Planned break</td><td><button data-action="restore">Resume</button></td></tr>`;
      return splitRows(day)
        .map((x, j) => {
          const text = (k, base) =>
            `<input data-field="${k}" aria-label="${k}" value="${esc(x[k])}" maxlength="150" placeholder="${esc(base || '')}">`;
          const check = (k) =>
            `<td><input data-field="${k}" aria-label="${k === 'overnight' ? 'Ends next day' : k}" type="checkbox" ${x[k] ? 'checked' : ''}></td>`;
          const linked = (k) =>
            `<button class="inherit13" data-clear="${k}" title="Clear override • use default">${x[k] ? 'Use default' : 'Default' + (k !== 'venue' && e[k + 'Time'] && !(k === 'end' && x.start) ? ' ' + esc(e[k + 'Time']) : '')}</button>`;
          if (!x.venue) count++;
          return `<tr data-i="${i}" data-j="${j}" class="${day.cancelled ? 'dayCancelled' : ''}"><td><span class="grab13" title="Drag session" draggable="true">⠿</span> ${shortDate(date(i))}${day.cancelled ? '<small>Day cancelled</small>' : ''}</td>
 <td>${time('start', x)}${linked('start')}</td><td>${time('end', x)}${linked('end')}</td>${check('overnight')}
 <td>${text('activity', 'Program title')}</td><td>${text('venue', e.location)}${linked('venue')}</td>
 <td><select aria-label="Session audience" data-field="audience">${sel(x.audience)}</select></td><td>${text('track', 'Shared')}</td>${check('fixed')}${check('private')}${check('cancelled')}${check('special')}
 <td><button data-action="add" aria-label="Add session">+</button><button data-action="remove" aria-label="Remove session">−</button></td></tr>`;
        })
        .join('');
    }).join('');
    q('#default13').textContent =
      count + ' sessions follow the venue · ' + (e.location || 'No default venue');
    q('.tableScroll').scrollTop = y;
    q('#undo13').disabled = !undo.length;
  }
  const clearScope = () =>
    document.querySelectorAll('.scopeDate14').forEach((n) => n.classList.remove('scopeDate14'));
  body.onmouseover = (ev) => {
    const row = ev.target.closest('tr');
    if (!row) return;
    clearScope();
    document
      .querySelector('#calendarBody [data-date="' + date(+row.dataset.i) + '"]')
      ?.classList.add('scopeDate14');
  };
  body.onmouseleave = clearScope;
  d.addEventListener('close', clearScope);
  body.onfocusin = (ev) => {
    if (ev.target.dataset.field) ev.target.dataset.before = ev.target.value;
  };
  body.onchange = (ev) => {
    const t = ev.target,
      k = t.dataset.field;
    if (!k) return;
    const { i, j } = t.closest('tr').dataset;
    const parts = splitRows(rows[i]);
    remember();
    const value = t.type === 'checkbox' ? t.checked : t.value.trim();
    if (value) parts[j][k] = value;
    else delete parts[j][k];
    rows[i] = joinRows(parts, rows[i]);
    hide();
    if(['start','end','overnight'].includes(k)&&parts.some(x=>x.after16)){
      try{rows=recalc16(rows,e).next;for(const [j,r] of splitRows(rows[i]).entries()){
        const tr=q('tr[data-i="'+i+'"][data-j="'+j+'"]');if(!tr)continue;
        for(const key of ['start','end'])tr.querySelector('[data-field="'+key+'"]').value=r[key]||'';
        tr.querySelector('[data-field=overnight]').checked=!!r.overnight
      }}catch(err){warn.textContent=err.message}
    }
    if (['start', 'end', 'venue'].includes(k)) {
      const b = t.parentElement.querySelector('button');
      b.textContent = value ? 'Use default' : 'Default';
    }
    q('#default13').textContent =
      'Defaults · ' + (e.startTime || 'All day') + ' · ' + (e.location || 'No default venue');
  };
  body.onclick = (ev) => {
    const b = ev.target.closest('button');
    if (!b) return;
    const { i, j } = b.closest('tr').dataset;
    const a = b.dataset.action,
      k = b.dataset.clear;
    const next = structuredClone(rows),
      parts = splitRows(next[i]);
    if (a === 'restore') {
      delete next[i].gap;
    } else {
      if (a === 'add') parts.push({});
      else if (a === 'remove') {
        if (!confirm('Remove this session? An empty date becomes a break.')) return;
        parts.splice(j, 1);
      } else if (k) delete parts[j][k];
      next[i] = joinRows(parts, next[i]);
    }
    commit(next);
  };
  q('#undo13').onclick = () => {
    rows = undo.pop();
    hide();
    draw();
  };
  body.ondragstart = (ev) => {
    if (!ev.target.matches('.grab13')) return;
    source = ev.target.closest('tr').dataset;
    ev.dataTransfer.setData('text/plain', 'Session');
  };
  body.ondragover = (ev) => {
    if (source) ev.preventDefault();
  };
  body.ondragend = () => (source = null);
  body.ondrop = (ev) => {
    ev.preventDefault();
    if (!source) return;
    const i = +source.i,
      j = +source.j,
      to = +ev.target.closest('tr').dataset.i;
    try {
      const moved = transfer(rows, i, j, to, false),
        copied = transfer(rows, i, j, to, true);
      const target = date(to),
        row = splitRows(rows[i])[j];
      const others = Object.values(makeSchedule(state.doc))
        .flat()
        .filter((x) => x.event.id !== e.id && x.occurrenceDate === target)
        .flatMap(expandDay)
        .filter((x) => !x.cancelled)
        .map((x) => ({
          start: x.session?.startTime || x.event.startTime,
          end: x.session?.endTime || x.event.endTime,
          venue: x.location,
          activity: x.event.title,
        }));
      const conflicts = [...(rows[to] ? splitRows(rows[to]) : []), ...others].filter((x) => {
        const a = row.start || e.startTime,
          b = x.start || e.startTime;
        return (
          !x.cancelled &&
          a &&
          b &&
          a < (x.overnight ? '24:00' : x.end || '23:59') &&
          b < (row.overnight ? '24:00' : row.end || '23:59')
        );
      });
      show(
        `<strong>${esc(row.activity || 'Session')} · ${shortDate(date(i))} → ${shortDate(target)}</strong> ${conflicts.length ? 'Check overlap · ' + esc(conflicts.map((x) => [x.activity, x.venue || e.location].filter(Boolean).join(' at ')).join(', ')) : 'No time conflict found on this date.'} <button id="moveSession">Move</button><button id="copySession">Copy</button>`,
      );
      q('#moveSession').onclick = () => commit(moved);
      q('#copySession').onclick = () => commit(copied);
    } catch (error) {
      warn.textContent = error.message;
    }
  };
  q('#paste13').onclick = () => {
    show(
      `<p>Paste spreadsheet columns in this order. Date (YYYY-MM-DD), start, end, activity, venue, audience and next day (yes). The last three are optional. Existing sessions are kept.</p><textarea rows="3" id="pasteRows13" placeholder="${first}&#9;09:00&#9;10:30&#9;Welcome"></textarea><button id="readPaste13">Preview rows</button>`,
    );
    q('#readPaste13').onclick = () => {
      try {
        const { next, changes } = insertPaste(q('textarea').value, rows, first, n, audiences);
        show(
          '<div class="previewLines">' +
            changes
              .map(
                ({ date, row, append }) =>
                  '<div>' +
                  esc(
                    [
                      date,
                      append ? 'Add session' : 'Fill default',
                      row.start,
                      row.end,
                      row.overnight ? 'Next day' : '',
                      row.activity,
                      row.venue,
                      row.audience,
                    ]
                      .filter(Boolean)
                      .join(' · '),
                  ) +
                  '</div>',
              )
              .join('') +
            '</div><button id="applyPaste13">Apply ' +
            changes.length +
            ' rows</button>',
        );
        q('#applyPaste13').onclick = () => commit(next);
      } catch (err) {
        warn.textContent = err.message;
      }
    };
  };
  q('#repeat13').onclick = () => {
    show(
      `<select id="repeatMode"><option value="weekday">Weekdays</option><option value="weekend">Weekends</option><option value="all">Every day</option></select> <input placeholder="Activity" maxlength="120" id="repeatWhat"><input type="time" id="repeatStart"><input type="time" id="repeatEnd"><input id="repeatPlace" placeholder="Venue"><button id="previewRepeat">Preview dates</button>`,
    );
    q('#previewRepeat').onclick = () => {
      const t = {
        activity: q('#repeatWhat').value.trim(),
        start: q('#repeatStart').value,
        end: q('#repeatEnd').value,
        venue: q('#repeatPlace').value.trim(),
      };
      if (!t.activity || sessionIssue(t, e.startTime)) {
        warn.textContent = 'Enter an activity and check the hours.';
        return;
      }
      const { next, changed, protectedDates } = repeated(rows, first, n, t, q('#repeatMode').value);
      show(
        `<div class="previewLines">${esc(t.activity)} · ${changed.map(shortDate).join(', ') || 'No blank dates'}<p>Protected · ${protectedDates.map(shortDate).join(', ') || 'None'}</p></div><button id="applyRepeat" ${changed.length ? '' : 'disabled'}>Apply to ${changed.length} dates</button>`,
      );
      q('#applyRepeat').onclick = () => commit(next);
    };
  };
  q('#cancel13').onclick = () => d.close();
  q('#use13').onclick = () => {
    try{const result=recalc16(rows,e);if(result.notes.length&&!confirm(result.notes.join('\n')+'\nApply these overlapping sessions?'))return;rows=result.next}catch(err){warn.textContent=err.message;return}
    for (const [i, day] of Object.entries(rows))
      if (!day.gap && !day.cancelled)
        for (const r of splitRows(day)) {
          const msg = sessionIssue(r, e.startTime);
          if (msg && !r.cancelled) {
            warn.textContent = shortDate(date(i)) + ' · ' + msg;
            return;
          }
        }
    apply(rows);
    d.close();
  };
  draw();
}
