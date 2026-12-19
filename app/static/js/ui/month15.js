import {rebind16} from '../features/month16.js';
import { el, esc, close, panel } from './planner.js';
import { shortDate, shift, clock, today, makeSchedule } from '../features/schedule.js';
import { ordered, series, validDay } from '../features/planning.js';
import { comparison, parseBlock, swapPlan } from '../features/month15.js';
import { shiftClashes } from '../features/workflow.js';
import { expandDay } from '../features/program.js';
export function compareFields(box, e, r, i) {
  const list = comparison(e, r);
  box.innerHTML = list.length
    ? `<table class="diff15"><thead><tr><th>Field</th><th>Last import</th><th>Local</th><th>Use new value</th></tr></thead><tbody>${list.map(({ key, first, local, incoming, conflict, accept }) => `<tr class="${conflict ? 'dispute15' : ''}"><th>${key}${conflict ? ' · both changed' : ''}</th><td>${first === undefined ? 'Unknown' : esc(first || 'Blank')}</td><td>${esc(local || 'Blank')}</td><td><label><input type="checkbox" data-incoming="${i}" value="${key}" ${accept ? 'checked' : ''}> ${esc(incoming || 'Blank')}</label></td></tr>`).join('')}</tbody></table>`
    : 'No field changes';
}
export function cellTools(state, rows, items, collect) {
  const table = rows[0].parentElement;
  table.insertAdjacentHTML(
    'beforebegin',
    `<div class="tools14"><button id="undoFill15" disabled>Undo fill or paste</button><label><input id="overwrite15" type="checkbox"> Fill over existing values</label><span>Paste cells or drag a corner down. Review before saving.</span></div><div id="paste15" role="status"></div>`,
  );
  const allCount = series(
    makeSchedule(
      {
        ...state.doc,
        settings: { ...state.doc.settings, showUsaJamaat: true },
        proofLeagues: ['nhl', 'nfl'],
      },
      'All',
    ),
  ).length;
  const hidden = Math.max(0, allCount - items.length);
  const inputs = rows.map((r) => [...r.querySelectorAll('input')]),
    status = el('paste15'),
    undo = [];
  const at = ({ i, j }) => inputs[i][j];
  const highlight = (cells) => {
    table.querySelectorAll('.block15').forEach((n) => n.classList.remove('block15'));
    cells.forEach((c) => at(c).classList.add('block15'));
  };
  const write = (cells) => {
    for (const cell of cells) at(cell).value = cell.v;
    highlight([]);
    collect();
    status.replaceChildren();
  };
  el('undoFill15').onclick = (e) => {
    write(undo.pop());
    e.target.disabled = !undo.length;
  };
  function preview(cells, skipped = 0) {
    highlight(cells);
    collect();
    el('tableCommit').disabled = true;
    const targets = [...new Set(cells.map((c) => c.i))];
    status.innerHTML = `<p>${cells.length} cells · ${skipped} protected · Visible rows only. ${hidden ? hidden + ' rows outside this table will be skipped. ' : ''}Confirm this mapping before applying.</p><div class="clip15">${targets
      .map(
        (i) =>
          '<p>' +
          shortDate(items[i].occurrenceDate) +
          ' · ' +
          esc(items[i].event.title) +
          ' → ' +
          cells
            .filter((c) => c.i === i)
            .map((c) => ['Title', 'Venue', 'Start', 'End'][c.j] + ' ' + esc(c.v || '(clear)'))
            .join(' / ') +
          '</p>',
      )
      .join(
        '',
      )}</div><button id="applyPaste15" ${cells.length ? '' : 'disabled'}>Apply to table</button> <button id="cancelPaste15">Cancel</button>`;
    el('cancelPaste15').onclick = () => {
      highlight([]);
      status.replaceChildren();
      collect();
    };
    el('applyPaste15').onclick = () => {
      undo.push(cells.map((c) => ({ ...c, v: at(c).value })));
      el('undoFill15').disabled = false;
      write(cells);
    };
    status.scrollIntoView({ block: 'nearest' });
  }
  table.addEventListener('input', () => {
    highlight([]);
    status.replaceChildren();
  });
  inputs.forEach((line, i) =>
    line.forEach((input, j) => {
      input.onpaste = (ev) => {
        const raw = ev.clipboardData.getData('text/plain');
        if (!/[\t\n]/.test(raw) && j < 2) return;
        ev.preventDefault();
        try {
          preview(parseBlock(raw, i, j, rows.length));
        } catch (err) {
          highlight([]);
          status.textContent = err.message;
          collect();
        }
      };
      const frame = document.createElement('span');
      frame.className = 'fillCell15';
      input.replaceWith(frame);
      frame.append(input);
      const grip = document.createElement('span');
      grip.className = 'grip15';
      grip.title = 'Drag down to fill this column';
      frame.append(grip);
      grip.onpointerdown = (e) => {
        e.preventDefault();
        let end = i;
        grip.setPointerCapture(e.pointerId);
        const range = () => Array.from({ length: end - i }, (_, k) => ({ i: k + i + 1, j, v: input.value }));
        grip.onpointermove = (m) => {
          if (m.clientY > table.getBoundingClientRect().bottom - 30) table.scrollTop += 18;
          end = Math.max(
            i,
            rows.findLastIndex((r) => r.getBoundingClientRect().top <= m.clientY),
          );
          highlight(range());
        };
        grip.onpointercancel = () => {
          grip.onpointermove = null;
          highlight([]);
        };
        grip.onpointerup = () => {
          grip.onpointermove = null;
          if (end <= i) return;
          const all = range(),
            take = all.filter((c) => el('overwrite15').checked || !at(c).value);
          preview(take, all.length - take.length);
        };
      };
    }),
  );
}
export function bulk15(state, api, items) {
  if (!items.length || !api.editable()) return;
  const fields = [
    ['location', 'Venue', 'bulkPlace'],
    ['audience', 'Audience', 'bulkAudience'],
    ['startTime', 'Hours', 'bulkTime'],
    ['short', 'Print title', 'bulkShort15'],
  ];
  panel(
    'Edit ' + items.length + ' selected events',
    `<p>Changes apply to the whole series. National events and games become local copies. Clearing hours removes the end time too.</p>${fields.map(([k, label, id]) => `<div class="bulk15"><b>${label}</b><select id="mode-${id}" aria-label="${label} action"><option>Keep</option><option>Replace</option><option>Clear</option></select>${k === 'audience' ? '<select id="' + id + '">' + el('audience').innerHTML + '</select>' : '<input type="' + (k === 'startTime' ? 'time' : 'text') + '" maxlength="160" id="' + id + '" placeholder="New ' + label + '">'}</div>`).join('')}<div id="bulkChanges"></div><div class="panelActions"><button class="primary" id="bulkApply">Apply changes</button></div>`,
    true,
  );
  const go = el('bulkApply');
  function render() {
    let error = '';
    const jobs = items
      .map((it) => {
        const e = it.event,
          patch = {},
          out = [];
        for (const [k, label, id] of fields) {
          const mode = el('mode-' + id).value,
            prior = k === 'short' ? e.info?.short : e[k];
          if (mode === 'Keep') continue;
          const v = mode === 'Clear' ? (k === 'audience' ? 'Unspecified' : '') : el(id).value.trim();
          if (mode === 'Replace' && !v) error = 'Enter a replacement for ' + label;
          if (k === 'startTime' && v && e.endTime && e.endTime <= v) error = 'Check end time · ' + e.title;
          if ((prior || '') === v && !(k === 'startTime' && e.endTime && !v)) continue;
          if (k === 'short') patch.info = { ...e.info, short: v };
          else patch[k] = v;
          if (k === 'startTime')
            Object.assign(patch, { allDay: !v, timePending: !v, endTime: v ? e.endTime : '' });
          out.push(
            label +
              ' · ' +
              (prior || 'Blank') +
              (k === 'startTime' && e.endTime ? ' – ' + e.endTime : '') +
              ' → ' +
              (v || 'Clear'),
          );
        }
        return { it, patch, out };
      })
      .filter((x) => x.out.length);
    el('bulkChanges').innerHTML =
      '<p>' +
      esc(error || jobs.length + ' affected') +
      '</p>' +
      jobs
        .map(
          ({ it, out }) =>
            '<div class="line14"><b>' +
            shortDate(it.occurrenceDate) +
            ' · ' +
            esc(it.event.title) +
            '</b>' +
            esc(out.join(' / ')) +
            '</div>',
        )
        .join('');
    go.disabled = !!error || !jobs.length;
    go.onclick = () => {
      if (!api.editable()) return;
      for (const { it, patch } of jobs) {
        const e = api.desk.personalize(it);
        if (patch.info) patch.info = { ...e.info, short: patch.info.short };
        Object.assign(e, patch);
      }
      close();
      api.save('event-bulk');
    };
  }
  fields.forEach(([, label, id]) => {
    el(id).oninput = () => {
      el('mode-' + id).value = 'Replace';
      render();
    };
    el('mode-' + id).onchange = render;
  });
  render();
}
export function bindMonthly15(state, api) {
  const due = () =>
    Object.entries(state.doc.settings.follow15 || {}).sort((a, b) => a[1].date.localeCompare(b[1].date));
  api.followCount15 = () => {
    const count = due().filter(([, x]) => x.date <= today()).length;
    el('due15').innerHTML =
      '<i class="bi bi-bell"></i> Replies' +
      (count ? ' · ' + count + ' due' : due().length ? ' · ' + due().length : '');
    el('due15').classList.toggle('late15', !!count);
  };
  function show(key, x) {
    panel(
      'Private confirmation',
      `<h3>${esc(x.title)}</h3><p>Owner reminders stay off community copies.</p><div class="fields14"><label>Waiting for<input maxlength="120" id="contact15" value="${esc(x.contact)}"></label><label>Reply due<input type="date" id="replyDay15" value="${esc(x.date)}"></label></div><div class="panelActions"><button id="done15">Clear reminder</button><button class="primary" id="saveReply15">Save reminder</button></div>`,
    );
    const save = (done) => {
      if (!api.editable()) return;
      const date = el('replyDay15').value;
      if (!done && !validDay(date)) return alert('Choose a valid date.');
      const entries = (state.doc.settings.follow15 ??= {});
      if (done) delete entries[key];
      else entries[key] = { title: x.title, date, contact: el('contact15').value };
      close();
      api.save('confirmation-reminder');
    };
    el('done15').onclick = () => save(true);
    el('saveReply15').onclick = () => save(false);
  }
  api.deadline15 = (it) =>
    show(it.seriesKey, {
      date: it.occurrenceDate,
      ...state.doc.settings.follow15?.[it.seriesKey],
      title: it.event.title,
    });
  el('due15').onclick = () => {
    const rows = due();
    panel(
      'Private replies · ' + state.doc.month,
      rows
        .map(
          ([key, x], i) =>
            `<div class="line14"><div><b>${esc(x.title)}</b><small>${esc(x.contact)}</small></div><button class="${x.date <= today() ? 'late15' : ''}" data-reply15="${i}">${x.date <= today() ? 'Due · ' : ''}${esc(x.date)}</button></div>`,
        )
        .join('') ||
        '<p>Right-click an event and choose Private confirmation deadline to add a reminder.</p>',
    );
    document
      .querySelectorAll('[data-reply15]')
      .forEach((b) => (b.onclick = () => show(...rows[+b.dataset.reply15])));
  };
  api.swap15 = (a, others) => {
    const doc = state.doc;
    panel(
      'Swap whole events',
      `<p>Exchange the two selected dates. Each program keeps its length and hours. National events and games become local copies.</p><select id="other15">${others.map((x, i) => `<option value="${i}">${esc(x.event.title)}</option>`).join('')}</select><label class="pick14"><input type="checkbox" id="links15" checked> Move linked deadlines</label><div id="swapPreview15"></div><div class="panelActions"><button id="commitSwap15" class="primary">Swap dates</button></div>`,
      true,
    );
    const btn = el('commitSwap15'),
      out = el('swapPreview15');
    function preview() {
      btn.disabled = true;
      try {
        const b = others[+el('other15').value],
          { targets, linked } = swapPlan(a, b, doc.month, doc.events),
          move = el('links15').checked;
        const plan = targets.map(({ it, next }, i) => ({ ...next, id: 'swap-' + i }));
        const ids = new Set([a.seriesKey, b.seriesKey]);
        const sim = {
          ...doc,
          events: [
            ...doc.events
              .filter((e) => !targets.some((t) => t.it.event.id === e.id))
              .map((e) => (move ? linked.find((l) => l.x === e)?.next || e : e)),
            ...plan,
          ],
        };
        const map = makeSchedule(sim);
        for (const [d, rows] of Object.entries(map))
          map[d] = rows.filter((i) => !ids.has(i.seriesKey)).flatMap(expandDay);
        const clashes = new Set();
        for (const it of ordered(map))
          if (plan.some((e) => it.event.id === e.id))
            for (const other of shiftClashes(map, it, it.occurrenceDate, api.desk.config)) {
              const room = (x) =>
                [x.session?.location || x.location || x.event.location, x.event.info?.room]
                  .filter(Boolean)
                  .join(' ')
                  .toLowerCase()
                  .trim();
              if (room(it) && room(it) === room(other))
                clashes.add(shortDate(it.occurrenceDate) + ' · ' + other.event.title + ' at ' + room(it));
            }
        out.innerHTML =
          targets
            .map(
              ({ it, next }) =>
                `<div class="line14"><b>${esc(next.title)}</b> ${it.event.startDate} → ${next.startDate}${next.startDate !== next.endDate ? ' through ' + next.endDate : ''} · ${esc(clock(next))}</div>`,
            )
            .join('') +
          linked
            .map(
              (l) =>
                '<p>Linked · ' +
                esc(l.x.title) +
                ' · ' +
                l.x.startDate +
                (move ? ' → ' + l.next.startDate : ' · unchanged') +
                '</p>',
            )
            .join('') +
          '<p>' +
          esc(
            clashes.size
              ? 'Possible room overlap · ' + [...clashes].join(' / ')
              : 'No timed room overlaps found.',
          ) +
          '</p>';
        if (move && linked.some((l) => !l.fits)) {
          out.append('Uncheck linked deadlines to keep them in their current month.');
          return;
        }
        btn.disabled = false;
        btn.onclick = () => {
          if (!api.editable() || (clashes.size && !confirm('Swap despite the possible room overlap?')))
            return;
          const trial=structuredClone(doc);
          if(!targets.every(({it,next})=>rebind16(it.event,next,trial)))return;
          doc.settings.hiddenMeta=trial.settings.hiddenMeta;
          for (const { it, next } of targets) {
            const e = api.desk.personalize(it);if(next.info?.skip16)e.info={...e.info,skip16:next.info.skip16};
            Object.assign(e, {
              startDate: next.startDate,
              endDate: next.endDate,
              recurrenceWeekdays: next.recurrenceWeekdays,
            });
          }
          if (move) for (const l of linked) Object.assign(l.x, l.next);
          close();
          api.save('event-swap');
        };
      } catch (err) {
        out.textContent = err.message;
      }
    }
    el('other15').onchange = el('links15').onchange = preview;
    preview();
  };
}
