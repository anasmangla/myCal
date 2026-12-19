import {menuSearch} from './desk15.js';
import {scopePreview} from './workspace14.js';
import {mapping,remap,schedules} from './session-tools.js';
import {singleDay} from '../features/program.js';
import { el, esc, panel, close } from './planner.js';
import { endOfMonth, shortDate, longDate, shift, today, clock } from '../features/schedule.js';
import { flash } from './toasts.js';

export const glyph = (name) => `<i aria-hidden="true" class="bi bi-${name}"></i>`;
const fmtMonth = (key) =>
  new Date(key + '-01T12:00Z').toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
const builtin = (it) => it.isUsaJamaat || it.event.league;
const moreThanOne = (it) => it.seriesSpanDays > 1 || it.event.recurrenceType === 'weekly';
const displayed = (state) =>
  Object.keys(state.rows)
    .sort()
    .flatMap((date) => state.rows[date]);
const unique = (state) =>
  [
    ...new Map(
      displayed(state)
        .reverse()
        .map((it) => [it.seriesKey, it]),
    ).values(),
  ].sort((a, b) => a.occurrenceDate.localeCompare(b.occurrenceDate));
const hideKey = (it, all) => [
  it.isUsaJamaat ? (all ? 'usaJamaatSeries' : 'usaJamaatOccurrences') : 'personal',
  all ? it.seriesKey : it.occurrenceKey,
];

function chooseScope(it, verb, run, layout) {
  if (!moreThanOne(it)) return run('single');
  const monthOnly = builtin(it) || verb === 'Hide';
  panel(
    verb + ' which dates?',
    `<p><b>${esc(it.event.title)}</b></p>
  <p class="rangeDates">${shortDate(it.event.startDate)} – ${shortDate(it.event.endDate)} · ${it.event.recurrenceType==='weekly'?'Repeats weekly':Math.round((Date.parse(it.event.endDate)-Date.parse(it.event.startDate))/86400000)+1+' calendar days'}</p>
  <div class="choiceList">
  ${it.program&&verb==='Edit'&&layout?'<button id="pickProgram">'+glyph('palette')+' Multi-day layout &amp; days<small>Color, pattern, day details and cancellations</small></button>':''}
  <button id="justOne">${glyph('calendar-event')} Only ${longDate(it.occurrenceDate)}</button>
  ${verb==='Edit'&&!builtin(it)&&it.event.recurrenceType==='weekly'?'<button id="futureDates">This and future dates · '+shortDate(it.occurrenceDate)+'</button>':''}
  <button id="wholeSeries">${glyph('calendar-range')} ${monthOnly ? 'All dates this month' : 'Entire series'}<small>${shortDate(it.event.startDate)} – ${shortDate(it.event.endDate)}</small></button>
  <button id="noAction">Cancel</button></div>`,
  );
  scopePreview(it,monthOnly);if(el('pickProgram'))el('pickProgram').onclick=layout;
  el('justOne').onclick = () => {
    close();
    run('single');
  };
  if(el('futureDates'))el('futureDates').onclick=()=>{close();run('future')};
  el('wholeSeries').onclick = () => {
    close();
    run('all');
  };
  el('noAction').onclick = close;
}

function datePicker(state, api, it, scope, duplicate) {
  const day = it.occurrenceDate;
  const minDay = state.doc.month + '-01',
    maxDay = endOfMonth(state.doc.month);
  const verb = duplicate ? 'Duplicate' : 'Move';
  const option = (delta) => {
    const candidate = shift(day, delta);
    if (!duplicate && (candidate < minDay || candidate > maxDay)) return '';
    return `<button data-when="${candidate}">${delta === 1 ? 'Tomorrow' : delta === 7 ? 'Next week' : 'Previous week'} · ${shortDate(candidate)}</button>`;
  };
  panel(
    verb + ' event',
    `<p class="eyebrow">${esc(it.event.title)}</p>
    <p>${longDate(day)} · ${esc(it.when)}</p>
    <label class="pickDate">${duplicate ? 'Date for the new copy' : 'Move this date to'}
    <input type="date" id="pickDay" ${duplicate ? '' : `min="${minDay}" max="${maxDay}"`} value="${day}" required></label>
    <div class="panelActions pickShortcuts">${option(1)}${option(7)}${option(-7)}</div>
    <p id="targetSummary"></p>
    <div class="panelActions"><button id="commitDate" class="primary">${glyph(duplicate ? 'copy' : 'calendar2-check')} ${duplicate ? 'Edit copy' : 'Move event'}</button><button id="noAction">Cancel</button></div>`,
  );
  const input = el('pickDay');
  const show = () => {
    const date = input.value;
    el('commitDate').disabled = !input.checkValidity() || (!duplicate && date === day);
    if (!input.checkValidity()) {
      el('targetSummary').textContent = duplicate
        ? 'Pick a destination date.'
        : 'Choose a date in this month.';
      return;
    }
    const matches = (state.rows[date] || []).filter((x) => x.seriesKey !== it.seriesKey);
    el('targetSummary').textContent =
      (duplicate
        ? 'The original stays in place. '
        : scope === 'all'
          ? 'All selected dates shift together. '
          : '') +
      (date.startsWith(state.doc.month)
        ? matches.length
          ? matches.length + ' other events on ' + shortDate(date) + '.'
          : 'No other visible events that day.'
        : 'You’ll open ' + fmtMonth(date.slice(0, 7)) + ' to edit the copy.');
  };
  input.oninput = show;
  show();
  for (const b of document.querySelectorAll('[data-when]'))
    b.onclick = () => {
      input.value = b.dataset.when;
      show();
    };
  el('noAction').onclick = close;
  el('commitDate').onclick = () => {
    const date = input.value;
    close();
    if (duplicate) api.duplicate(it, date);
    else api.reschedule(it, date, scope);
  };
}

// Every menu works with the same occurrence used to render the grid and agenda.
export function bindEditing(state, api) {
  const dateMenu = el('dateContextMenu'),
    menu = el('eventContextMenu');
  let copied, returnTo;api.pasted=()=>copied;
  const dismiss = () => [dateMenu, menu].forEach((m) => m.classList.add('d-none'));
  const place = (m, x, y) => {
    dismiss();
    returnTo = document.activeElement;
    m.classList.remove('d-none');
    m.style.left = Math.max(6, Math.min(x, innerWidth - m.offsetWidth - 9)) + 'px';
    m.style.top = Math.max(6, Math.min(y, innerHeight - m.offsetHeight - 9)) + 'px';
    m.scrollTop = 0;
    m.querySelector('button:not(.d-none):not(:disabled)')?.focus({ preventScroll: true });
  };
  for (const m of [menu, dateMenu]) {
    m.onkeydown = (ev) => {
      const opts = [...m.querySelectorAll('button')].filter((b) => !b.disabled && b.offsetHeight);
      if (ev.key === 'Escape') {
        ev.preventDefault();
        dismiss();
        returnTo?.focus({ preventScroll: true });
      }
      if (ev.key === 'Tab') dismiss();
      if (['ArrowDown', 'ArrowUp'].includes(ev.key)) {
        ev.preventDefault();
        opts[
          (opts.indexOf(ev.target) + (ev.key === 'ArrowDown' ? 1 : -1) + opts.length) % opts.length
        ]?.focus();
      }
    };
  }
  window.addEventListener(
    'wheel',
    (e) => {
      if (!e.target.closest('.context-menu')) dismiss();
    },
    { passive: true },
  );
  document.addEventListener('pointerdown', (e) => {
    if (!e.target.closest('.context-menu')) dismiss();
  });
  api.run = (action, it, dropDate) => {
    dismiss();
    close();
    if(action==='comment16'||action==='compare16')return api.workspace16(action==='comment16'?5:0,it);
    if(action==='deadline15')return api.deadline15(it);
    if(action==='moveOne15'||action==='moveAll15'){if(api.editable())datePicker(state,api,it,action==='moveOne15'?'single':'all',false);return}
    if(action==='session15'){if(!api.editable())return;api.programDialog(it);el('programQuick')?.querySelector('.openGrid13')?.click();document.querySelector('.matrix13 [data-i="'+Math.round((Date.parse(it.occurrenceDate)-Date.parse(it.event.startDate))/86400000)+'"] [data-field=start]')?.focus();return}
    if(action==='special14')return api.special14(it,copied);
    if(action==='hold14')return api.hold14(it);
    if(action==='exclude14')return api.tools.exclusions14(it);
    if(action==='split14')return api.split14(it);
    if(action==='itinerary14')return api.itinerary14(it);
    if(action==='similar')return api.similar(it);if(action==='inline')return api.quickEdit(it);if(action==='paint')return api.paint(it);if(action==='style')return api.styles(it);if(action==='ungroup')return api.ungroup(it);if(action==='template')return api.template(it.event);
    if(action==='cancel')return api.cancelEvent(it);
    if(action==='program')return api.programDialog(it);
    if(action==='cancelDay')return api.cancelDay(it);
    if(!['details','copy'].includes(action)&&!api.editable())return;
    if (action === 'details') return api.inspect(it);
    if (action === 'note') return api.note(it.occurrenceDate);
    if (action === 'add') return api.add(it.occurrenceDate);
    if (action === 'copy') {
      copied = structuredClone(it);
      flash('Copied ' + it.event.title + '. Right-click a date and choose Paste event.');
      return;
    }
    if (action === 'duplicate') return datePicker(state, api, it, 'single', true);
    if (action === 'private') {
      if (builtin(it)) return api.edit(it, 'single', true);
      it.event.visibility = it.event.visibility === 'private' ? 'public' : 'private';
      return api.save('event-visibility');
    }
    chooseScope(
      it,
      { edit: 'Edit', remove: builtin(it) ? 'Hide' : 'Remove', hide: 'Hide', move: 'Move' }[action],
      (scope) => {
        if (action === 'edit') return api.edit(it, scope);
        if (action === 'hide' || (action === 'remove' && builtin(it))) return api.hide(it, scope === 'all');
        if (action === 'remove') return api.remove(it, scope);
        if (action === 'move') {
          if (dropDate) return api.reschedule(it, dropDate, scope);
          datePicker(state, api, it, scope, false);
        }
      },
      ()=>api.programDialog(it),
    );
  };
  api.drop = (it, target) => {
    if(!api.editable())return;
    if(target==='next')return api.toNext(it);
    if (it.occurrenceDate === target || !target.startsWith(state.doc.month)) return;
    dismiss();
    const others = (state.rows[target] || []).filter((x) => x.seriesKey !== it.seriesKey).sort((a,b)=>Number(!!a.program)-Number(!!b.program));
    const repeated = moreThanOne(it);
    const src = builtin(it) ? api.original(it, 'all') : it.event;
    const delta = (Date.parse(target) - Date.parse(it.occurrenceDate)) / 86400000;
    const from = shift(src.startDate, delta),
      to = shift(src.endDate, delta);
    const within = from.startsWith(state.doc.month) && to.startsWith(state.doc.month);
    panel(
      'Move or duplicate?',
      `<div class="dropReview"><h3>${esc(it.event.title)}</h3>
      <div class="dropDates"><span>${shortDate(it.occurrenceDate)}</span>${glyph('arrow-right')}<strong>${longDate(target)}</strong></div>
      <p>${esc(it.when)}${it.event.visibility === 'private' ? ' · Private' : ''}</p>
      ${others.length ? '<p class="dropOther">Also scheduled • ' + esc(others.map((x) => x.event.title).join(', ')) + '</p>' : ''}
      ${
        repeated
          ? `<label class="dropRange"><input type="checkbox" id="dropSeries" ${within ? '' : 'disabled'}> ${builtin(it) ? 'All dates this month' : 'Entire series'} · ${shortDate(from)} – ${shortDate(to)}</label>
      <small>${within ? 'Leave unchecked to change only ' + shortDate(it.occurrenceDate) + '.' : 'The series would cross the month boundary. Only this date will change.'}</small>`
          : ''
      }
      <div id="dropMapping" hidden></div><p>Move changes the date. Duplicate keeps the original and adds a copy.</p>
      <div class="panelActions"><button id="dropCancel">${glyph('x-lg')} Cancel</button>${others.length?'<button id="dropSwap15">Swap…</button>':''}<button id="dropDuplicate">${glyph('copy')} Duplicate</button><button id="dropMove" class="primary">${glyph('calendar-event')} Move</button></div></div>`,
    );
    const dropMap=el('dropMapping'),srcDays=it.program?schedules(src.info?.program?.days||{},src.labels):{};
 dropMap.innerHTML=mapping(src.startDate,from,to,srcDays,true);
 const getDays=remap(dropMap,src.startDate,from,to,srcDays);
 if(el('dropSeries'))el('dropSeries').onchange=e=>dropMap.hidden=!e.target.checked;
 if(el('dropSwap15'))el('dropSwap15').onclick=()=>api.swap15(it,others);el('dropCancel').onclick = close;
    el('dropCancel').focus({ preventScroll: true });
    for (const id of ['dropDuplicate', 'dropMove'])
      el(id).onclick = () => {
        const scope = el('dropSeries')?.checked ? 'all' : 'single';
        let chosen=it;
 if(scope==='all'&&it.program&&Object.keys(srcDays).length){
 const nextDays=getDays();if(!nextDays)return;
 const next={...src,labels:{},info:{...src.info,program:{...src.info?.program,days:nextDays}}};
 if(id==='dropDuplicate'){close();api.copyDrop(it,target,scope,next);return}
 const e=api.desk.personalize(it);if(!e)return;
 Object.assign(e,{info:{...e.info,...next.info},labels:{}});
 chosen={...it,event:e,isUsaJamaat:false,sourceEventId:e.id};
 }
 close();
 if (id === 'dropDuplicate') api.copyDrop(chosen, target, scope);
 else api.reschedule(chosen, target, scope);
      };
  };
  api.eventMenu = (it, x, y) => {
    const n=Object.values(state.rows).flat().filter(row=>row.seriesKey===it.seriesKey).length;
    const item = (action, icon, label) =>
      `<button class="dropdown-item${action === 'remove' ? ' removeAction' : ''}" data-act="${action}">${glyph(icon)} ${label}</button>`;
    menu.innerHTML = `<div class="menuTitle"><strong>${esc(it.event.title)}</strong><small>${shortDate(it.occurrenceDate)} · ${esc(it.when)}</small></div>
      ${item('edit', 'pencil-square', 'Edit event · E')}
      ${item('inline','input-cursor-text','Quick edit · F2')}
      ${item('similar','ui-checks','Select similar…')}${item('style','palette2','Event style…')}${item('paint','brush','Copy style · Paintbrush')}
      ${it.event.info?.grouped?item('ungroup','collection','Ungroup · Restore originals'):''}
      ${it.program?item('program','palette','Multi-day layout &amp; days'):''}
      ${it.program&&!it.event.info?.cancelled?item('cancelDay','calendar-minus',(it.session.dayOff?'Reinstate ':'Cancel ')+shortDate(it.occurrenceDate)+' only'):''}
      ${item('move', 'calendar-event', 'Move to another date')}
      ${n>1?item('moveOne15','calendar-day','Move this date · 1 date')+item('moveAll15','calendar-range','Move series · '+n+' dates this month'):''}
      ${it.program?item('session15','clock','Move a session · 1 session'):''}
      ${item('comment16','chat','Pin a private comment')}${item('compare16','columns','Compare dates')}${item('deadline15','bell','Private confirmation deadline')}
      ${item('duplicate', 'copy', 'Duplicate on a date')}
      ${item('copy', 'clipboard', 'Copy for pasting')}${copied?item('special14','clipboard-check','Paste selected fields…'):''}
      ${it.program?item('itinerary14','file-pdf','Program itinerary…'):''}${it.program&&it.event.endDate>it.event.startDate?item('split14','scissors','Split before a date…'):''}
      ${!builtin(it)&&it.event.recurrenceType!=='weekly'?item('hold14','calendar2-plus','Alternative dates…'):''}
      ${builtin(it)||it.event.info?.importKey?item('exclude14','slash-circle','Exclude on future imports…'):''}
      ${item('details', 'info-circle', 'View details')}
      ${item('template','collection','Save as template')}

      <hr>${item('add', 'plus-circle', 'Add another event · N')}
      ${item('note', 'journal-text', 'Day notes & images')}
      ${!builtin(it) ? item('private', it.event.visibility === 'private' ? 'unlock' : 'lock', it.event.visibility === 'private' ? 'Include in community copy' : 'Make private' + (moreThanOne(it) ? ' · series' : '')) : ''}
      <hr>${item('cancel','calendar-x',it.event.info?.cancelled?'Reinstate event':it.program?'Cancel entire event · Print “Cancelled”':'Cancel publicly · Print “Cancelled”')}
      ${!builtin(it) ? item('hide', 'eye-slash', n>1?'Hide from copy · choose dates…':'Hide from copy · omit entry') : ''}
      ${item('remove', builtin(it) ? 'eye-slash' : 'trash3', builtin(it) ? (n>1?'Hide from copy · choose dates…':'Hide from copy · omit entry') : n>1?'Delete one date or series ('+n+' here)…':'Delete local event')}
      <small class="scopeHint">Hide omits the entry. Restore in Hidden items.${builtin(it)?'':' Delete moves a local entry to Deleted events.'}</small>`;
    menu.querySelectorAll('[data-act$="15"]:not([data-act="deadline15"])').forEach(n=>n.dataset.find15='yes');
    api.pinMenu(menu);menuSearch(menu,it,n);menu.querySelectorAll('[data-act]').forEach((b) => (b.onclick = () => api.run(b.dataset.act, it)));
    if(it.program)for(const b of menu.querySelectorAll('[data-act="cancelDay"],[data-act="cancel"],[data-act="program"]')){
      const clear=()=>document.querySelectorAll('.scopeDate14').forEach(n=>n.classList.remove('scopeDate14'));
      b.onmouseleave=b.onblur=clear;
      b.onmouseenter=b.onfocus=()=>{clear();for(const c of document.querySelectorAll('#calendarBody .day-cell')){
      const day=c.dataset.date;
      if(b.dataset.act==='cancelDay'?day===it.occurrenceDate:state.rows[day]?.some(row=>row.seriesKey===it.seriesKey))c.classList.add('scopeDate14')
      }};
      b.addEventListener('click',clear,true)
    }
    place(menu, x, y);
  };
  api.dateMenu = (date, x, y) => {
    const inside = date.startsWith(state.doc.month);
    el('dateActionsTitle').textContent = longDate(date);
    for (const [id, icon, action, condition] of [
      ['contextShowDay', 'calendar-day', () => api.day(date), inside],
      ['contextNote', 'journal-text', () => api.note(date), inside],
      ['contextPaste', 'clipboard-plus', () => api.duplicate(copied, date), inside && copied],
      ['contextAddEvent', 'plus-circle'],
      ['contextChangeColor', 'palette'],
      ['contextClearColor', 'eraser'],
      ['contextAddCellImage', 'image'],
      ['contextRemoveCellImages', 'trash3'],
      ['contextModifyHoliday', 'pencil'],
      ['contextModifyIslamic', 'pencil'],
      ['contextToggleHoliday', 'calendar-minus'],
      ['contextToggleIslamic', 'moon-stars'],
    ]) {
      const b = el(id);
      if (action) {
        b.classList.toggle('d-none', !condition);
        b.onclick = () => {
          dismiss();
          action();
        };
      }
      const count = state.rows[date]?.length || 0;
      const name =
        id === 'contextShowDay'
          ? 'Day details · ' + count + (count === 1 ? ' event' : ' events')
          : b.textContent.trim();
      b.innerHTML = glyph(icon) + ' ' + esc(name);
    }
    el('contextClearColor').classList.toggle('d-none', !state.doc.cells[date]?.backgroundColor);
    for (const id of [
      'contextModifyHoliday',
      'contextModifyIslamic',
      'contextToggleHoliday',
      'contextToggleIslamic',
      'contextRemoveCellImages',
    ]) {
      const b = el(id);
      if (b.disabled) b.classList.add('d-none');
    }
    place(dateMenu, x, y);
  };
  api.duplicate = async (it, date) => {
    if (!it) return;
    const key = date.slice(0, 7);
    if (key !== state.doc.month) await api.go(key);
    if (key !== state.doc.month) return;
    api.draft({
      ...singleDay(it.event,it.occurrenceDate),
      id: '',
      startDate: date,
      endDate: date,
      recurrenceType: 'none',
      recurrenceWeekdays: [],
      labels: {},
      copy: true,
      timePending: it.when === 'Time to be announced',
      notes: api.editNotes(it.event),
    });
  };
  const target = shift(endOfMonth(today().slice(0, 7)), 1).slice(0, 7);
  el('planNext').onclick = async () => {
    if (state.doc.month !== target) await api.go(target);
    if (state.doc.month === target) reviewMonth(state, api);
  };
  el('reviewBtn').onclick = () => reviewMonth(state, api);
  el('hiddenBtn').onclick = () => el('openHiddenItemsBtn').click();
  api.syncEditButtons = () => {
    const n = api.hiddenCount();
    el('hiddenBtn').hidden = !n;
    el('hiddenBtn').innerHTML = glyph('eye-slash') + ' ' + n + ' hidden';
    el('reviewCount').textContent = unique(state).length;
    el('planNext').title = 'Prepare ' + fmtMonth(target);
  };
  el('eventModal').addEventListener('shown.bs.modal', () => {
    el('title').focus();
    el('title').select();
  });
  el('startTime').addEventListener('input', () => {
    el('timing').disabled = !!el('startTime').value;
  });
  el('eventForm').addEventListener('keydown', (ev) => {
    if ((ev.ctrlKey || ev.metaKey) && ev.key === 'Enter') {
      ev.preventDefault();
      el('eventForm').requestSubmit();
    }
  });
  document.addEventListener('keydown', (ev) => {
    if (
      document.querySelector('dialog[open]') ||
      document.querySelector('.modal.show') ||
      ev.target.closest('input,textarea,select,[contenteditable]') ||
      ev.metaKey ||
      ev.ctrlKey ||
      ev.altKey
    )
      return;
    if (ev.key.toLowerCase() === 'n') {
      ev.preventDefault();
      el('addBtn').click();
    }
    if (ev.key === '/') {
      ev.preventDefault();
      el('searchInput').focus();
    }
  });
}

function reviewMonth(state, api, previous) {
  const entries = unique(state),
    selected = new Set();
  panel(
    'Review ' + fmtMonth(state.doc.month),
    `<div class="reviewTools">
    <input type="search" id="reviewSearch" placeholder="Find an event or venue" aria-label="Filter the month">
    <select id="reviewFilter" aria-label="Show events"><option value="all">All visible events</option><option value="local">My events</option><option value="pending">Missing times</option><option value="check">Tentative or conflict</option><option value="private">Private</option></select>
    <button id="inlineReview"><i class="bi bi-table"></i> Edit cells</button><button id="replaceReview">Replace</button>
    <button id="addReview">${glyph('plus-lg')} Add event</button></div>
    <p id="reviewSummary"></p><div id="reviewList"></div>
    <footer class="reviewFooter"><button id="timeShift" disabled>Shift times</button><button id="bulkEdit" disabled>Edit selected</button><button id="bulkHide" disabled>Hide selected</button><button class="primary" id="toProof">${glyph('file-earmark-richtext')} Community copy</button></footer>`,
    true,
  );
  const list = el('reviewList'),
    bulk = el('bulkHide');
  const fromList = (fn) => {
    const saved = {
      query: el('reviewSearch').value,
      filter: el('reviewFilter').value,
      scroll: el('plannerDialog').scrollTop,
      keys: new Set([...selected].map((it) => it.seriesKey)),
    };
    const month = state.doc.month;
    const modal = el('eventModal');
    const restore = () =>
      modal.addEventListener(
        'hidden.bs.modal',
        () => {
          if (state.doc.month === month && !el('plannerDialog').open) reviewMonth(state, api, saved);
        },
        { once: true },
      );
    modal.addEventListener('show.bs.modal', restore);
    try {
      fn();
    } finally {
      modal.removeEventListener('show.bs.modal', restore);
    }
  };
  const update = () => {
    el('timeShift').disabled=el('bulkEdit').disabled=bulk.disabled = !selected.size;
    bulk.textContent = selected.size ? 'Hide ' + selected.size + ' selected this month' : 'Hide selected';
  };
  let visibleRows=[];
  const render = () => {
    const q = el('reviewSearch').value.toLowerCase().trim(),
      f = el('reviewFilter').value;
    const filtered = entries.filter((it) => {
      if (
        ![it.event.title, it.location, it.event.category, it.kind].some((a) => a?.toLowerCase().includes(q))
      )
        return false;
      return (
        f === 'all' ||
        (f === 'private' && it.event.visibility === 'private') ||
        (f === 'local' && !builtin(it)) ||
        (f === 'check' && (it.review || it.isTentative)) ||
        (f === 'pending' && it.when === 'Time to be announced')
      );
    });
    visibleRows=filtered;
    el('reviewSummary').textContent =
      filtered.length +
      ' of ' +
      entries.length +
      ' events · ' +
      (state.filter === 'All' ? 'All audiences' : state.filter) +
      ' · Hiding removes all dates of the selection this month. You can undo it.';
    list.innerHTML =
      filtered
        .map((it, i) => {
          const e = it.event;
          const tag = [
            it.cancelled?'Cancelled':'',it.when,
            e.location,
            it.kind,
            e.visibility === 'private' ? 'Private' : '',
            it.isTentative ? 'Tentative' : '',
            it.review ? 'Check overlap' : '',
          ]
            .filter(Boolean)
            .join(' · ');
          return `<div class="reviewRow"><input type="checkbox" aria-label="Select ${esc(e.title)}" ${selected.has(it) ? 'checked' : ''}>
      <button class="rowTitle" data-action="details"><strong>${shortDate(it.occurrenceDate)}${moreThanOne(it) ? ' – ' + shortDate(e.endDate) : ''}</strong><span>${esc(e.title)}<small>${esc(tag)}</small></span></button>
      <div class="rowActions">${[
        ['edit', 'pencil', 'Edit'],
        ['move', 'calendar-event', 'Move'],
        ['duplicate', 'copy', 'Duplicate'],
        ['hide', 'eye-slash', 'Hide'],
      ]
        .map(
          ([cmd, icon, label]) =>
            `<button data-action="${cmd}" title="${label}" aria-label="${label} ${esc(e.title)}">${glyph(icon)} <span>${label}</span></button>`,
        )
        .join('')}</div></div>`;
        })
        .join('') || '<p>No matching events.</p>';
    list.querySelectorAll('.reviewRow').forEach((r, i) => {
      const it = filtered[i];
      r.querySelector('input').onchange = (e) => {
        if (e.target.checked) selected.add(it);
        else selected.delete(it);
        update();
      };
      r.querySelectorAll('[data-action]').forEach(
        (b) => (b.onclick = () => fromList(() => api.run(b.dataset.action, it))),
      );
    });
  };
  el('timeShift').onclick=()=>api.shiftTimes([...selected]);
  el('inlineReview').onclick=()=>api.editCells(selected.size?[...selected]:visibleRows);
  el('replaceReview').onclick=()=>api.replaceFields(selected.size?[...selected]:visibleRows);
  el('bulkEdit').onclick=()=>api.bulk([...selected]);
  bulk.onclick = () => {
    if(!api.editable())return;
    if (!selected.size) return;
    for (const it of selected) {
      const [type, key] = hideKey(it, moreThanOne(it));
      api.markHidden(type, key);
    }
    close();
    api.save('bulk-hide');
    api.notice(selected.size + ' events hidden for ' + fmtMonth(state.doc.month));
  };
  el('reviewSearch').oninput = render;
  el('reviewFilter').onchange = render;
  el('addReview').onclick = () =>
    fromList(() => {
      close();
      el('addBtn').click();
    });
  el('toProof').onclick = () => {
    el('communityBtn').click();
    el('closePanel').focus({ preventScroll: true });
  };
  if (previous) {
    el('reviewSearch').value = previous.query;
    el('reviewFilter').value = previous.filter;
    entries.filter((it) => previous.keys.has(it.seriesKey)).forEach((it) => selected.add(it));
    update();
  }
  render();
  if (previous) el('plannerDialog').scrollTop = previous.scroll;
}
