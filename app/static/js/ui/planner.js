import {gameLabel,matchup} from '../features/team-marks.js';
import {swatch} from './swatch.js';
import {drawBands} from './program-view.js';
import {enableEventDrag} from './drag.js';
import { isoDate } from '../utils/dates.js';
import {
  longDate,
  shortDate,
  contactFor,
  directory,
  addresses,
  today,
  labelFor,
  localBreak,
  revision,
  changes,
  islamicNote,
  endOfMonth,
} from '../features/schedule.js';
import { escapeHtml } from '../utils/text.js';
export const el = (id) => document.getElementById(id);
export const esc = (v) => escapeHtml(String(v ?? ''));
export function panel(title, content, wide = false) {
  const dialog = el('plannerDialog');
  dialog.classList.toggle('wide', wide);
  dialog.innerHTML = `<header><h2 id="panelTitle">${esc(title)}</h2><button id="closePanel" aria-label="Close" class="btn-close"></button></header><div class="panelBody">${content}</div>`;
  el('closePanel').onclick = () => dialog.close();
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
  return dialog;
}
export const close = () => el('plannerDialog').close();
export const symbol = (kind) =>
  ({ 'No classes': 'Ⅱ', 'National schedule': '◇', 'Buffalo class': '◆', 'USA Jama’at': '●' })[kind] || '';
const tone = (it) =>
  it.event.league ||
  { 'No classes': 'break', 'National schedule': 'national', 'Buffalo class': 'class', 'USA Jama’at': 'feed' }[
    it.kind
  ] ||
  'mine';
const warnings = (it) =>
  (it.cancelled ? '<b class="cancelTag">Cancelled</b> ' : '') +
  (it.isTentative ? '<b class="flag">Tentative</b> ' : '') +
  (it.review ? '<b class="flag">Review</b> ' : '') +
  (it.event.visibility === 'private'||it.session?.private ? '<b class="flag">Private</b> ' : '');
export function decorate(chip, it, bar = '') {
  chip.classList.add(tone(it));
  chip.dataset.key = it.occurrenceKey;
  chip.title = [it.event.title, it.when, it.location, it.notes].filter(Boolean).join('\n');
  chip.innerHTML = warnings(it) + esc([it.marker,symbol(it.kind), bar || it.gridText || it.displayText].filter(Boolean).join(' '))+
   (it.urdu?'<span lang="ur" dir="rtl" class="urdu">'+esc(it.urdu)+'</span>':'');
  if(!bar&&it.seriesSpanDays>1&&it.event.recurrenceType!=='weekly'){
    const start=it.event.startDate,end=it.event.endDate;
    chip.title=shortDate(start)+' – '+shortDate(end)+' · Day '+it.dayNumber+' of '+it.seriesSpanDays+'\n'+chip.title;
    if(it.singleSegment&&!localBreak(it.event)){
      const part=document.createElement('small');part.className='segmentInfo';
      part.textContent=(it.dayNumber>1?'← ':'')+'Day '+it.dayNumber+' of '+it.seriesSpanDays+(it.dayNumber<it.seriesSpanDays?' →':'');
      chip.append(part)
    }
  }
  if(it.cancelled)chip.classList.add('cancelled');
  if(it.event.league){
   const time=esc(it.when);
   chip.classList.add('game-'+(it.gameLook||'full'));const label=[it.marker,gameLabel(it)].filter(Boolean).join(' ');
   chip.innerHTML=warnings(it)+(it.gameLook==='quiet'?'':matchup(it.event))+'<span class="matchTime">'+time+'</span>'+(it.gameLook==='full'?'<br>':' · ')+esc(label)+(it.urdu?'<span lang="ur" dir="rtl" class="urdu">'+esc(it.urdu)+'</span>':'');
  }
  if (it.event.league) chip.title = it.event.category + ' · ' + it.when + ' · ' + it.location;
  if(!bar&&it.required15?.includes('room')&&it.event.league)chip.append(' · '+(it.location||it.event.location||''));
  if (!bar && !it.event.info?.timeWait16&&!it.event.info?.roomWait16 && !it.required15?.includes('time')&&it.when === 'Time to be announced' && it.event.startDate === it.event.endDate)
    chip.innerHTML += ' <span class="tba">· Time TBA</span>';
  if (it.kind === 'Personal') chip.style.backgroundColor = it.color;
 if(!bar&&it.paint)swatch(chip,it.paint);
}
export function paintBars(grid,rows,open,context,drop,editable) {
  drawBands(el('calendarBody'),grid.map(week=>week.map(isoDate)),rows,open,context,drop,decorate,editable);
}
export const isBar=it=>!!it.program;
function entry(it) {
  const name = it.session?.title || it.event.title;
  const place = it.location && !it.location.includes('Federal Holiday') ? ' · ' + it.location : '';
  return `<button class="entry ${tone(it)}"><strong>${matchup(it.event)}${warnings(it)}${symbol(it.kind)} ${esc(name)}</strong><small>${esc(it.when + place)}${it.seriesSpanDays > 1 ? ' · Day ' + it.dayNumber : ''}</small></button>`;
}
export function dayInfo(state, date, api) {
  const entries = state.rows[date] || [];
  const note = state.doc.cells[date]?.plainText;
  panel(
    longDate(date),
    `<div class="panelActions"><button class="primary" id="newOnDay">+ Add event</button><button id="editNote">Notes & images</button></div>
    <p>${esc(state.dateNotes[date])}</p>${note ? '<p class="note">' + esc(note) + '</p>' : ''}
    <h3>${entries.length} event${entries.length === 1 ? '' : 's'}</h3>${entries.map(entry).join('')}`,
  );
  el('newOnDay').onclick = () => {
    close();
    api.add(date);
  };
  el('editNote').onclick = () => {
    close();
    api.note(date);
  };
  document
    .querySelectorAll('#plannerDialog .entry')
    .forEach((btn, n) => (btn.onclick = () => api.inspect(entries[n])));
}
export function inspector(it, api, state) {
  const e = it.event;
  const maps = addresses(it.session?{...e,location:it.session.location}:e);
  const contact = contactFor(e);
  const remote = /webinar|zoom|virtual/i.test(e.location + ' ' + e.title);
  const day = it.occurrenceDate;
  const dates = localBreak(e) ? 'Feb 8 – Mar 9, 2027' : shortDate(e.startDate) + ' – ' + shortDate(e.endDate);
  const reminder = state.doc.settings.reviews?.[it.seriesKey] || {};
  const review = it.isTentative || it.review;
  const notes = (e.notes || '')
    .split('\n')
    .filter((l) => !l.startsWith('Venue:') && l !== e.timeLabel && !l.startsWith('Organizer:'))
    .join('\n');
  panel(
    it.session?.title || e.title,
    `<div class="eyebrow">${esc(it.kind)} ${warnings(it)}</div>
    <h3>${esc(longDate(day))}</h3>
    <p>${esc(it.when)}${it.seriesSpanDays > 1 ? ' · Day ' + it.dayNumber + ' · ' + esc(dates) : ''}</p>
    ${it.review ? `<p class="notice">Review this date with the local organizer. It overlaps ${esc(it.review)}, a reserved date. Both events remain on the calendar.</p>` : ''}
    <div class="panelActions eventTools"><button class="primary" id="customize"><i class="bi bi-pencil-square"></i> Edit event</button>
    <button id="moveItem"><i class="bi bi-calendar-event"></i> Move</button>
    <button id="dupeItem"><i class="bi bi-copy"></i> Duplicate</button>
    <button id="hideItem"><i class="bi bi-eye-slash"></i> ${it.seriesSpanDays > 1 ? 'Hide this date' : it.isUsaJamaat || e.league ? 'Remove from my calendar' : 'Hide'}</button>
    ${it.seriesSpanDays > 1 ? '<button id="hideSeries"><i class="bi bi-calendar-x"></i> Hide series this month</button>' : ''}
    ${it.isUsaJamaat || e.league ? '' : '<button id="removeItem" class="text-danger"><i class="bi bi-trash3"></i> Delete</button>'}</div>
    <div class="panelActions">${it.program?'<button id="editLayout">Multi-day layout &amp; days</button>':''}<button id="saveTemplate">Save template</button><button id="cancelEvent">${e.info?.cancelled?'Reinstate event':it.program?'Cancel entire event':'Mark cancelled'}</button></div>
    ${e.info?.source?'<p class="notice">Private source · '+esc(e.info.source)+'</p>':''}
    <div class="info"><small>Venue</small>${esc(it.location||e.location || 'To be announced')}
    ${maps.map((m) => `<a href="${esc(m.url)}" target="_blank" rel="noopener">${esc(m.name)} · ${esc(m.address)} ↗</a>`).join('')}
    ${!maps.length && !remote && !e.federalHoliday && !e.league ? `<a href="${directory}" target="_blank" rel="noopener">Find a local mosque ↗</a>` : ''}
    <small>Organizer</small>${esc(e.category || (it.kind === 'Buffalo class' || it.kind === 'No classes' ? 'Buffalo Tahir Academy' : it.isUsaJamaat ? 'USA Jama’at' : 'Personal calendar'))}
    ${e.league ? `<a href="${e.link}" target="_blank" rel="noopener">Official team schedule ↗</a>` : ''}
    ${it.isUsaJamaat || maps.length ? `<a href="${contact}" target="_blank" rel="noopener">${remote ? 'Request access from the organizer' : 'Contact the organizer'} ↗</a>` : ''}
    ${notes ? '<small>Notes</small><div class="note">' + esc(notes) + '</div>' : ''}</div>
    ${review ? `<div class="reviewForm"><h3>Organizer follow-up</h3><label>Reviewer<input id="owner" value="${esc(reminder.owner || '')}" placeholder="Unassigned"></label><label>Next check<input type="date" id="checkDate" value="${esc(reminder.date || '')}"></label><button id="saveReview">Save follow-up</button></div>` : ''}
    <button class="quiet" id="showDay">All events on ${shortDate(day)} →</button>`,
  );
  if(el('editLayout'))el('editLayout').onclick=()=>api.run('program',it);
  el('saveTemplate').onclick=()=>api.template(e);
  el('cancelEvent').onclick=()=>{close();api.cancelEvent(it)};
  el('showDay').onclick = () => dayInfo(state, day, api);
  el('customize').onclick = () => api.run('edit', it);
  el('moveItem').onclick = () => api.run('move', it);
  el('dupeItem').onclick = () => api.run('duplicate', it);
  el('hideItem').onclick = () => {
    close();
    api.hide(it, false);
  };
  if (el('hideSeries'))
    el('hideSeries').onclick = () => {
      close();
      api.hide(it, true);
    };
  if (el('removeItem'))
    el('removeItem').onclick = () => {
      close();
      api.run('remove', it);
    };
  if (review)
    el('saveReview').onclick = () => {
      state.doc.settings.reviews ||= {};
      state.doc.settings.reviews[it.seriesKey] = {
        owner: el('owner').value.trim(),
        date: el('checkDate').value,
      };
      api.save('review');
      el('saveReview').textContent = 'Saved';
    };
}

export function refreshViews(state, api) {
  const month = state.doc.month;
  const agenda = el('agenda');
  const list = state.mode === 'agenda';
  el('sheetPreviewWrapper').hidden = list;
  agenda.hidden = !list;
  for (const id of ['grid', 'agenda']) el(id + 'Btn').setAttribute('aria-pressed', String(id === state.mode));
  el('calendarFitWarning').hidden = list;
  el('printFilter').textContent = state.filter === 'All' ? '' : state.filter;
  document.querySelector('.calendar-sheet .legend span:first-child')?.toggleAttribute(
    'hidden',
    !Object.values(state.rows)
      .flat()
      .some((entry) => entry.kind === 'Buffalo class'),
  );
  el('sourceLine').textContent = month.startsWith('2027')
    ? revision
    : month.startsWith('2026')
      ? 'USA Jama’at · 2026'
      : 'Local calendar';
  if (!el('revisions').children.length)
    el('revisions').innerHTML =
      '<h3 class="h6">Schedule revisions</h3>' + changes.map((s) => '<p>' + esc(s) + '</p>').join('');
  const alerts = el('alerts');
  alerts.replaceChildren();
  agenda.innerHTML = `<h2>${esc(state.doc.title)}</h2><small>${esc(el('sourceLine').textContent)}</small>`;
  for (let i = 1; i <= Number(endOfMonth(month).slice(-2)); i++) {
    const date = month + '-' + String(i).padStart(2, '0');
    const rows = state.rows[date] || [];
    for (const it of rows) {
      const check = state.doc.settings.reviews?.[it.seriesKey];
      if (it.review || (check?.date && check.date <= today() && it.dayNumber === 1)) {
        const btn = document.createElement('button');
        btn.textContent =
          (it.review ? 'Review overlap · ' : 'Follow-up due · ') +
          shortDate(date) +
          ' · ' +
          it.event.title +
          (it.review ? ' and ' + it.review : '') +
          ' →';
        btn.onclick = () => api.inspect(it);
        alerts.append(btn);
      }
    }
    if (!list) continue;
    const isToday = date === today();
    const section = document.createElement('section');
    section.className = isToday ? 'current' : '';
    section.dataset.day = date;
    const note = state.doc.cells[date]?.plainText;
    section.innerHTML = `<header><button class="daylink">${isToday ? 'Today · ' : ''}${esc(longDate(date))}</button><button class="addHere" aria-label="Add event on ${date}">+ Add</button></header>
    ${state.dateNotes[date] ? '<small>' + esc(state.dateNotes[date]) + '</small>' : ''}
    ${rows.map(entry).join('')}${note ? '<p class="note">' + esc(note) + '</p>' : ''}`;
    section.querySelector('.daylink').onclick = () => dayInfo(state, date, api);
    section.querySelector('.addHere').onclick = () => api.add(date);
    section.querySelectorAll('.entry').forEach((btn, n) => {
        enableEventDrag(btn,()=>rows[n],api.drop);
      btn.onclick = () => api.inspect(rows[n]);
      btn.oncontextmenu = (ev) => {
        ev.preventDefault();
        api.eventMenu(rows[n], ev.clientX, ev.clientY);
      };
    });
    agenda.append(section);
  }
}
