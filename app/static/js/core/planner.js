import {bindDesk16} from '../ui/desk16.js';
import {bindDesk15} from '../ui/desk15.js';
import {bindMonthly15} from '../ui/month15.js';
import {bindItineraries} from '../ui/itinerary14.js';
import {bindMonthly} from '../ui/month14.js';
import {bindWorkspace} from '../ui/workspace14.js';
import {bindWorkbench} from '../ui/workbench.js';
import {bindPrograms} from '../ui/program-editor.js';
import {bindDesk} from '../ui/desk.js';
import {bindStudio} from '../ui/studio.js';
import {readPreference,savePreference} from '../storage/cloud.js';
import { bindEditing } from '../ui/editing.js';
import { appState as state } from './state.js';
import { currentMonths } from '../storage/indexeddb.js';
import { flushed } from '../storage/persistence.js';
import { el, esc, close, refreshViews, inspector, dayInfo } from '../ui/planner.js';
import { bindRecovery } from '../ui/recovery.js';
import { bindPublication } from '../ui/publication.js';
import { makeSchedule, today, endOfMonth, shortDate } from '../features/schedule.js';
import { flash } from '../ui/toasts.js';

let baseline,record;
const past = [],
  future = [];
function syncHistory() {
  el('stepBack').disabled = !past.length;
  el('stepForward').disabled = !future.length;
}
export function remember() {
  baseline = structuredClone(state.doc);
  past.length = 0;
  future.length = 0;
  syncHistory();
}
function notify(message) {
  el('undoBanner').querySelector('span').textContent = message;
  el('undoBanner').hidden = false;
  el('undoBtn').disabled = !past.length;
}
export function checkpoint(doc, reason) {
  if (!baseline || baseline.docId !== doc.docId) return;
  const old = baseline;record?.(old,doc,reason);
  const altered=doc.events.find(e=>JSON.stringify(e)!==JSON.stringify(old.events.find(x=>x.id===e.id)))||old.events.find(e=>!doc.events.some(x=>x.id===e.id));
  const cell=Object.keys({...old.cells,...doc.cells}).find(k=>JSON.stringify(old.cells[k])!==JSON.stringify(doc.cells[k]));
  state.lastChanged=state.actionDate||altered?.startDate||cell||state.activeDate||'';
  baseline = structuredClone(doc);
  if(['lock-month','unlock-month','share-edition'].includes(reason)){el('undoBanner').hidden=true;return}
  if (reason === 'undo' || reason === 'redo') return;
  past.push(old);
  if (past.length > 25) past.shift();
  future.length = 0;
  syncHistory();
  el('undoBanner').hidden = true;
  const meta = doc.settings.hiddenMeta || {},
    previous = old.settings.hiddenMeta || {};
  const dateHidden = Object.keys(meta).flatMap((k) =>
    (meta[k] || []).filter((v) => !previous[k]?.includes(v)),
  )[0];
  if (!/^(event|attachment|usa-jamaat-hide|personal-hide)/.test(reason) && !dateHidden) return;
  const changed = old.events.find(
    (a) => JSON.stringify(a) !== JSON.stringify(doc.events.find((b) => b.id === a.id)),
  );
  const before = changed || doc.events.find((e) => !old.events.some((o) => o.id === e.id));
  const date =
    state.actionDate ||
    String(dateHidden || '')
      .split('@')
      .pop();
  state.actionDate = '';
  const day = /^\d{4}-\d\d-\d\d$/.test(date) ? date : before?.startDate || state.activeDate || doc.month;
  const scope = reason.includes('series')
    ? 'series'
    : reason.includes('occurrence')
      ? 'one date'
      : dateHidden
        ? 'one date'
        : before?.endDate > before?.startDate
          ? 'date range'
          : 'one item';
  const action =
    reason === 'event-builtin-override'
      ? 'Edited'
      : reason.includes('move')
        ? 'Moved'
        : reason.includes('delete') || reason.includes('remove')
          ? 'Removed'
          : dateHidden
            ? 'Hidden'
            : 'Updated';
  notify(`${action} · ${day} · ${scope}${before ? ' · ' + before.title : ''}`);
}

export function setup(api) {
  api.resetHistory=remember;
  api.revertLocked=()=>{if(baseline){state.doc=structuredClone(baseline);api.applyAppearance();api.draw()}flash('Unlock this approved month before editing.','warning')};
  state.mode = 'grid';
  const filter = el('audienceFilter');
  for (const opt of el('audience').options)
    if (opt.value !== 'All') filter.add(new Option(opt.text, opt.value));
  filter.value = readPreference('audience','All') || 'All';
  state.filter = filter.value || 'All';
  api.inspect = (it) => inspector(it, api, state);
  api.day = (date) => dayInfo(state, date, api);
  api.refresh = () => {
    refreshViews(state, api);
    api.syncEditButtons();api.studioRefresh?.();api.refresh14?.();api.refresh15?.();api.refresh16?.();
  };
  api.notice = notify;
  bindEditing(state, api);
  bindRecovery(state, api);
  bindPublication(state, api);bindStudio(state,api);bindDesk(state,api);bindPrograms(state,api);bindWorkbench(state,api);record=api.track13;bindItineraries(state,api);bindMonthly(state,api);bindWorkspace(state,api);bindDesk15(state,api);bindMonthly15(state,api);bindDesk16(state,api);
  el('closeSide').onclick = () => el('sidePanel').classList.add('d-none');
  el('dismissUndo').onclick = () => (el('undoBanner').hidden = true);
  const step = (redo) => {
    const from = redo ? future : past,
      to = redo ? past : future;
    if (!from.length||!api.editable()) return;
    to.push(structuredClone(state.doc));
    state.doc = from.pop();
    state.editingCell = null;
    el('sidePanel').classList.add('d-none');
    api.applyAppearance();
    api.save(redo ? 'redo' : 'undo');
    syncHistory();
    el('undoBanner').hidden = true;
    flash(redo ? 'Change reapplied' : 'Change undone');
  };
  el('stepBack').onclick = el('undoBtn').onclick = () => step(false);
  el('stepForward').onclick = () => step(true);
  document.addEventListener('keydown', (ev) => {
    if (
      !(ev.ctrlKey || ev.metaKey) ||
      ev.target.closest('input,textarea,select,[contenteditable]') ||
      document.querySelector('dialog[open]') ||
      document.querySelector('.modal.show')
    )
      return;
    const key = ev.key.toLowerCase();
    if (key === 'z' || key === 'y') {
      ev.preventDefault();
      step(key === 'y' || ev.shiftKey);
    }
  });
  filter.onchange = () => {
    state.filter = filter.value;
    el('saveFilter').textContent = 'Save view';
    api.draw();
  };
  el('saveFilter').onclick = () => {
    savePreference('audience',state.filter);
    el('saveFilter').textContent = 'Saved ✓';
  };
  el('addBtn').onclick = () =>
    api.add(
      state.activeDate?.startsWith(state.doc.month)
        ? state.activeDate
        : today().startsWith(state.doc.month)
          ? today()
          : state.doc.month + '-01',
    );
  for (const mode of ['agenda', 'grid'])
    el(mode + 'Btn').onclick = () => {
      state.mode = mode;
      api.draw();
    };
  const adjacent = (n) => {
    const { year, month } = state.view;
    api.go(new Date(Date.UTC(year, month - 1 + n, 1)).toISOString().slice(0, 7));
  };
  el('prevMonth').onclick = () => adjacent(-1);
  el('nextMonth').onclick = () => adjacent(1);
  el('todayBtn').onclick = async () => {
    const date = today();
    await api.go(date.slice(0, 7));
    state.activeDate = date;
    api.draw();
    document
      .querySelector(state.mode === 'agenda' ? '#agenda .current' : '#calendarBody .current')
      ?.scrollIntoView({ block: 'center' });
  };
  const input = el('searchInput'),
    results = el('searchResults');
  let serial = 0;
  const stop = () => {
    ++serial;
    results.hidden = true;
    input.value = '';
  };
  input.oninput = async () => {
    const q = input.value.trim().toLowerCase(),
      token = ++serial;
    if (!q) {
      stop();
      return;
    }
    await flushed();
    const docs = await currentMonths();
    const found = [],
      seen = new Set(),
      year = state.view.year;
    for (let i = 1; i <= 12; i++) {
      const month = year + '-' + String(i).padStart(2, '0');
      const doc = docs.get(month) || api.empty(month);
      api.seed(doc);
      for (const [date, items] of Object.entries(makeSchedule(doc, state.filter)).sort()) {
        for (const it of items) {
          const e = it.event;
          if (
            seen.has(it.seriesKey) ||
            ![e.title, e.location, e.notes, e.category, it.kind].some((v) => v?.toLowerCase().includes(q))
          )
            continue;
          seen.add(it.seriesKey);
          found.push({ date, it, text: e.title, sub: e.location });
        }
      }
      for (const [date, c] of Object.entries(doc.cells))
        if (c.plainText?.toLowerCase().includes(q)) found.push({ date, month, text: c.plainText, sub: 'Note' });
    }
    if (token !== serial) return;
    results.hidden = false;
    results.innerHTML = `<small>${found.length} results · ${year} · ${esc(state.filter)}</small>`;
    for (const match of found) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = [shortDate(match.date), match.text, match.sub].filter(Boolean).join(' · ');
      b.onclick = async () => {
        stop();
        await api.go(match.month || match.date.slice(0, 7));
        if (!match.it) {
          api.note(match.date);
          return;
        }
        const item = state.rows[match.date]?.find((it) => it.seriesKey === match.it.seriesKey);
        if (item) api.inspect(item);
      };
      results.append(b);
    }
  };
  input.onkeydown = (e) => {
    if (e.key === 'Escape') stop();
    if (e.key === 'Enter') {
      e.preventDefault();
      results.querySelector('button')?.click();
    }
  };
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.query')) stop();
  });
  el('startDate').onchange = () => {
    if (el('startDate').dataset.previous === el('endDate').value) el('endDate').value = el('startDate').value;
    el('startDate').dataset.previous = el('startDate').value;
    if (el('endDate').value < el('startDate').value) el('endDate').value = el('startDate').value;
  };
  el('eventForm').addEventListener('input', () => el('eventValidation').classList.add('d-none'));
  el('monthYearSelect').onchange = () => api.go(el('monthYearSelect').value);
  el('calendarControls').onsubmit = (e) => e.preventDefault();
}
