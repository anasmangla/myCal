import {bindSelection} from './selection.js';
import { el, esc, panel, close } from './planner.js';
import { shortDate, shift } from '../features/schedule.js';
import { offsetOf, programFor } from '../features/program.js';
import { normalizeEvent } from '../models/event-model.js';
import { readPreference, savePreference } from '../storage/cloud.js';
import { bindStyles } from './styles.js';
import { corrections } from './corrections.js';
import { prepareSports } from '../features/sports.js';

function createRange(grid, api) {
  const cells = '.day-cell[data-in-month="true"]';
  grid.addEventListener('pointerdown', (e) => {
    const from = e.target.closest(cells);
    if (
      !from ||
      e.button ||
      e.ctrlKey ||
      e.shiftKey ||
      e.target.closest(
        'button,a,input,select,textarea,img,.day-number,.cell-note-preview,[contenteditable=true]',
      ) ||
      el('addBtn').disabled
    )
      return;
    const hint = el('dragHint'),
      start = from.dataset.date,
      items = [...grid.querySelectorAll(cells)];
    let a,
      b,
      moved = false;
    function move(ev) {
      const dest = document.elementsFromPoint(ev.clientX, ev.clientY).find((x) => items.includes(x));
      if (!dest) return;
      [a, b] = [start, dest.dataset.date].sort();
      moved ||= a !== b;
      if (!moved) return;
      grid.classList.add('rangeDrawing');
      for (const n of items) n.classList.toggle('resizePreview', n.dataset.date >= a && n.dataset.date <= b);
      hint.hidden = false;
      hint.textContent = shortDate(a) + ' – ' + shortDate(b) + ' · ' + (offsetOf(a, b) + 1) + ' days';
      Object.assign(hint.style, {
        top: Math.max(6, ev.clientY - 50) + 'px',
        left: Math.min(innerWidth - 250, ev.clientX + 10) + 'px',
      });
    }
    function stop(ev) {
      for (const [k, v] of Object.entries(listeners)) window.removeEventListener(k, v, true);
      grid.classList.remove('rangeDrawing');
      items.forEach((n) => n.classList.remove('resizePreview'));
      hint.hidden = true;
      if (moved && a !== b && ev.type === 'pointerup') {
        const block = (e) => e.stopImmediatePropagation();
        window.addEventListener('click', block, true);
        setTimeout(() => window.removeEventListener('click', block, true), 50);
        api.draft({ startDate: a, endDate: b });
      }
    }
    const listeners = {
      pointermove: move,
      pointerup: stop,
      pointercancel: stop,
      blur: stop,
      keydown: (e) => {
        if (e.key === 'Escape') stop(e);
      },
    };
    for (const [k, v] of Object.entries(listeners)) window.addEventListener(k, v, true);
  });
}
function quick(it, api) {
  if (!api.editable()) return;
  const e = it.event,
    box = document.createElement('dialog');
  const label =
    e.startDate === e.endDate
      ? shortDate(e.startDate)
      : 'Whole event · ' + shortDate(e.startDate) + ' – ' + shortDate(e.endDate);
  box.className = 'quickBox';
  box.innerHTML = `<form><strong>${label}</strong>${it.isUsaJamaat || e.league ? '<small>Creates a local copy</small>' : ''}<label>Title<input id="quickName" required maxlength="240" value="${esc(e.title)}"></label><div class="programLine"><label>Start<input type="time" value="${esc(e.startTime)}" id="quickStart"></label><label>End<input type="time" value="${esc(e.endTime)}" id="quickEnd"></label></div>${it.program ? '<small>Custom session times stay in place.</small>' : ''}<div class="programLine"><button type="button">Cancel · Esc</button><button class="primary">Save · Enter</button></div><small role="alert"></small></form>`;
  document.body.append(box);
  box.onclose = () => box.remove();
  box.showModal();
  const pos = [...el('calendarSheet').querySelectorAll('[data-key]')]
    .find((x) => x.dataset.key === it.occurrenceKey || x.dataset.series === it.seriesKey)
    ?.getBoundingClientRect();
  if (pos)
    Object.assign(box.style, {
      left: Math.max(10, Math.min(innerWidth - box.offsetWidth - 16, pos.left)) + 'px',
      top: Math.max(6, Math.min(innerHeight - box.offsetHeight - 10, pos.bottom + 3)) + 'px',
    });
  el('quickName').select();
  box.querySelector('button').onclick = () => box.close();
  box.querySelector('form').onsubmit = (ev) => {
    ev.preventDefault();
    const title = el('quickName').value.trim(),
      startTime = el('quickStart').value,
      endTime = el('quickEnd').value;
    if (
      !title ||
      (endTime && (!startTime || (endTime <= startTime && e.info?.program?.timing !== 'continuous')))
    ) {
      box.querySelector('[role=alert]').textContent = 'Check the title and hours.';
      return;
    }
    const target = api.desk.personalize(it);
    if (!target) return;
    Object.assign(target, {
      title,
      startTime,
      endTime,
      allDay: !startTime,
      timePending: !startTime && e.timePending,
    });
    if (e.title !== title) {
      target.labels = {};
      target.info.short = '';
    }
    box.close();
    api.save('event-inline');
  };
}
function drafts(state, api) {
  const form = el('eventForm'),
    modal = el('eventModal'),
    key = () => 'unfinished-' + state.doc.month + (state.doc.workingOn ? '-revision' : '');
  let original, dirty, resuming;
  const get = () => {
    try {
      return JSON.parse(readPreference(key(), 'null'));
    } catch {
      return null;
    }
  };
  const refresh = () => (el('draftResume').hidden = !get() || state.doc.settings.approved);
  const start = api.startDrawer;
  api.startDrawer = (s, d, p) => {
    start(s, d, p);
    original = { ...s, ...p };
    dirty = false;
    resuming = p.recovered;
  };
  form.addEventListener('input', () => (dirty = true));
  form.addEventListener('click', (e) => {
    if (e.target.closest('#programEdit button')) dirty = true;
  });
  modal.addEventListener('hide.bs.modal', () => {
    if (form.dataset.saved === 'true') {
      if (resuming) savePreference(key(), '');
      refresh();
      return;
    }
    if (!dirty) return;
    const f = Object.fromEntries(
      [
        'title',
        'startDate',
        'endDate',
        'startTime',
        'endTime',
        'location',
        'audience',
        'notes',
        'eventColor',
      ].map((id) => [id, el(id).value]),
    );
    const draft = api.draftProgram(),
      info = api.readExtras();
    if (!el('programEdit').hidden) info.program = draft.program;
    const data = {
      ...f,
      info,
      labels: draft.labels,
      color: f.eventColor,
      id: el('eventId').value,
      visibility: el('eventVisibility').value,
      timePending: el('timing').value === 'pending',
      recurrenceWeekdays: [...form.querySelectorAll('#weekdayCheckboxes :checked')].map((x) => x.value),
      builtinOverride: original.builtinOverride,
      parkId: original.parkId,
      recovered: true,
      anchor: draft.anchor,
      occurrenceDate: original.occurrenceDate,
    };
    data.mode = el('editScopeMode').value;
    data.sourceId = el('editSourceEventId').value;
    data.scopeDate = el('editOccurrenceDate').value;
    const old = state.doc.events.find((x) => x.id === (data.id || data.sourceId));
    if (old) data.previous = JSON.stringify(old);
    savePreference(key(), JSON.stringify(data));
    refresh();
  });
  el('draftResume').onclick = () => {
    const d = get();
    if (!d) return;
    panel(
      'Unfinished event',
      `<h3>${esc(d.title || 'Untitled event')}</h3><p>${esc(d.startDate)} ${d.sourceId ? esc(d.mode === 'single' ? '· This occurrence only' : '· This and future occurrences') : ''} · Only you can see this draft. Closing another unfinished form will replace it.</p><div class="panelActions"><button id="dropForm">Discard</button><button id="recoverForm" class="primary">Resume</button></div>`,
    );
    el('dropForm').onclick = () => {
      savePreference(key(), '');
      refresh();
      close();
    };
    el('recoverForm').onclick = () => {
      if (
        (d.id || d.sourceId) &&
        d.previous !== JSON.stringify(state.doc.events.find((x) => x.id === (d.id || d.sourceId)))
      ) {
        if (!confirm('The original changed. Resume as a new event?')) return;
        d.id = '';
        d.sourceId = '';
      }
      close();
      api.draft(d);
      if (d.sourceId) {
        el('editScopeMode').value = d.mode;
        el('editSourceEventId').value = d.sourceId;
        el('editOccurrenceDate').value = d.scopeDate;
      }
    };
  };
  return refresh;
}
function group(state, api, items) {
  if (!api.editable()) return;
  const src = items.map((i) => i.event),
    vis = new Set(src.map((e) => e.visibility || 'public')),
    aud = new Set(src.map((e) => e.audience || 'Unspecified'));
  if (
    items.length < 2 ||
    src.some((e) => e.startDate !== e.endDate || e.info?.program || e.recurrenceType === 'weekly') ||
    aud.size > 1
  )
    return api.notice('Choose single dates with the same audience.');
  const dates = src.map((e) => e.startDate).sort(),
    startDate = dates[0],
    endDate = dates.at(-1),
    days = {};
  panel(
    'Group as program',
    `<label>Program name <input id="groupName" maxlength="120" value="${esc((src.find((e) => e.visibility !== 'private') || src[0]).title)}"></label><p>${esc([...aud][0])} · ${esc([...vis].join(' + '))} · Unused dates become breaks. Ungroup restores the originals.</p>${items.map((i) => `<p>${esc([shortDate(i.occurrenceDate), i.event.title, i.when, i.event.location, i.event.visibility, i.cancelled ? 'Cancelled' : ''].filter(Boolean).join(' · '))}</p>`).join('')}<div class="panelActions"><button class="primary" id="groupNow">Group ${items.length} events</button></div>`,
  );
  el('groupNow').onclick = () => {
    const title = el('groupName').value.trim();
    if (!title) return;
    const grouped = items.map((it) => {
      const e = it.event,
        k = offsetOf(startDate, e.startDate),
        d = {
          private: e.visibility === 'private',
          activity: e.title,
          venue: e.location,
          start: e.startTime,
          end: e.endTime,
          cancelled: !!it.cancelled,
        };
      if (days[k]) {
        const first = days[k];
        if (first.cancelled) {
          first.sessionCancelled = true;
          delete first.cancelled;
        }
        (first.more ??= []).push(d);
      } else days[k] = d;
      const kind = it.isUsaJamaat ? 'usaJamaatSeries' : 'personal';
      api.markHidden(kind, it.seriesKey);
      return [kind, it.seriesKey];
    });
    for (let i = 0; i <= offsetOf(startDate, endDate); i++) days[i] ??= { gap: true };
    state.doc.events.push(
      normalizeEvent({
        id: crypto.randomUUID(),
        title,
        startDate,
        endDate,
        visibility: vis.size > 1 ? 'public' : src[0].visibility,
        audience: src[0].audience,
        info: { grouped, program: { days, layout: 'daily', single: startDate === endDate } },
      }),
    );
    close();
    api.save('event-group');
  };
}
export function bindWorkbench(state, api) {
  const grid = el('calendarSheet'),
    filters = document.querySelector('.filters');
  let current,
    solo = '',
    local = true;
  const find = (k) =>
    Object.values(state.rows || {})
      .flat()
      .find((i) => i.occurrenceKey === k);
  function hit(e) {
    const n = e.target.closest('[data-key]');
    if (n) current = n.dataset.key;
  }
  grid.addEventListener('pointerover', hit);
  grid.addEventListener('focusin', hit);
  grid.addEventListener('contextmenu', hit, true);
  const selected = () => find(current) || find(grid.querySelector('.picked')?.dataset.key);
  createRange(el('calendarBody'), api);
  const refreshDraft = drafts(state, api);
  corrections(state, api);
  bindStyles(state, api, selected);bindSelection(state,api,selected);
  api.combine = (items) => group(state, api, items);
  api.quickEdit = (it) => quick(it, api);
  api.ungroup = (it) => {
    if (
      !api.editable() ||
      !confirm('Restore the original events? Edits to the combined program will be removed.')
    )
      return;
    const meta = state.doc.settings.hiddenMeta;
    for (const [kind, k] of it.event.info.grouped) meta[kind] = (meta[kind] || []).filter((x) => x !== k);
    state.doc.events = state.doc.events.filter((e) => e.id !== it.event.id);
    api.save('event-ungroup');
  };
  api.editorDoc = (d) => {
    if (!solo && local) return d;
    const settings = { ...d.settings };
    if (solo)
      Object.assign(settings, {
        showUSHolidays: solo === 'holidays',
        showIslamicDates: solo === 'islamic',
        showUsaJamaat: solo === 'usaJamaat',
      });
    return {
      ...d,
      settings,
      solo,
      events: solo === 'local' || (!solo && local) ? d.events : [],
      proofLeagues: solo ? (['nhl', 'nfl'].includes(solo) ? [solo] : []) : undefined,
    };
  };
  const exit = () => {
    solo = '';
    el('exitSolo').hidden = true;
    filters.querySelectorAll('.soloed').forEach((n) => n.classList.remove('soloed'));
    api.draw();
  };
  el('exitSolo').onclick = exit;
  el('localToggle').onchange = (e) => {
    local = e.target.checked;
    api.draw();
  };
  for (const label of filters.querySelectorAll('.sport')) {
    label.title = 'Alt-click to view this layer alone';
    label.addEventListener(
      'click',
      (e) => {
        if (!e.altKey) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        const k = label.querySelector('input').id.replace('Toggle', '');
        if (k === solo) return exit();
        solo = k;
        filters.querySelectorAll('.sport').forEach((n) => n.classList.toggle('soloed', n === label));
        el('exitSolo').hidden = false;
        if (['nfl', 'nhl'].includes(k))
          prepareSports(state.doc.month, [k])
            .then(() => api.draw())
            .catch(() => {});
        api.draw();
      },
      true,
    );
  }
  api.workRefresh = () => {
    refreshDraft();
    api.revisionRefresh();
    api.styleRefresh?.();api.selectionRefresh?.();
  };
  const commands = () => {
    const it = selected();
    const entries = [
 ['Two months · Drag between months','Toolbar → Two months',()=>el('twoMonths').click()],
 ['Restore one field · Edit history','Toolbar → Edits',()=>el('timeline13').click()],
 ...(it?[['Select similar events','Right-click → Select similar',()=>api.similar(it)]]:[]),
      ['Styles · Colors, stripes, dots and rules', 'Toolbar → Styles', () => api.styles(it)],
      ['Order banners and parallel headings', 'Styles → Banners', () => api.styles(it, 'bands')],
      [
        'Review & export · key, fit and image size',
        'Export → Proof tools',
        () => el('communityBtn')?.click(),
      ],
      ['Create an event', 'Toolbar → Add event', () => el('addBtn').click()],
      ['Find hidden entries · reinstate', 'Review → Hidden items', () => el('hiddenBtn').click()],
      ['Review file history', 'Toolbar → Files', () => el('fileArchive').click()],
      ...(!el('draftResume').hidden
        ? [['Recover unsaved changes', 'Toolbar → Resume', () => el('draftResume').click()]]
        : []),
    ];
    if (it)
      for (const [act, label] of [
        ['inline', 'Edit title or time · F2'],
        ['paint', 'Copy color and pattern'],
        ['edit', 'Edit event'],
        ['cancel', it.event.info?.cancelled ? 'Reinstate event' : 'Cancel event'],
        ['duplicate', 'Duplicate event'],
        ['remove', 'Remove or hide event'],
        ...(it.program
          ? [
              ['program', 'Numbered key · layout and days'],
              ['cancelDay', it.session.dayOff ? 'Reinstate day' : 'Cancel day'],
            ]
          : []),
      ]) {
        entries.unshift([label, 'Right-click → ' + label, () => api.run(act, it)]);
      }
    panel(
      'Find a command',
      `<p>${esc(it?.event.title || 'Hover over an event first for event actions.')}</p><input id="findCommand" class="form-control" placeholder="Try stripe, reinstate or key"><div class="commandList"></div>`,
    );
    const f = el('findCommand'),
      list = document.querySelector('.commandList');
    function render() {
      list.replaceChildren();
      for (const [name, path, run] of entries)
        if ((name + ' ' + path).toLowerCase().includes(f.value.toLowerCase().trim())) {
          const b = document.createElement('button');
          b.innerHTML = esc(name) + '<small>' + esc(path) + '</small>';
          b.onclick = () => {
            close();
            run();
          };
          list.append(b);
        }
      if (!list.children.length) list.textContent = 'No matching command. Try a shorter phrase.';
    }
    f.oninput = render;
    render();
    f.focus();
    list.parentElement.onkeydown = (e) => {
      if (e.key === 'Enter' && e.target === f) {
        e.preventDefault();
        e.stopImmediatePropagation();
        list.firstElementChild?.click();
        return;
      }
      if (['ArrowUp', 'ArrowDown'].includes(e.key)) {
        e.preventDefault();
        const a = [f, ...list.children];
        a[(a.indexOf(e.target) + (e.key === 'ArrowDown' ? 1 : a.length - 1)) % a.length].focus();
      }
    };
  };
  el('commands').onclick = commands;
  window.addEventListener(
    'keydown',
    (e) => {
      if (document.querySelector('dialog[open],.modal.show')) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        e.stopImmediatePropagation();
        commands();
      }
      if (e.key === 'F2' && selected()) {
        e.preventDefault();
        api.run('inline', selected());
      }
      if (e.key === 'Escape' && solo) exit();
    },
    true,
  );
}
