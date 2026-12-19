import {rebind16} from '../features/month16.js';
import {rememberRemoval} from '../features/month14.js';
import {fitBands} from '../ui/program-view.js';
import {singleDay,sliceInfo} from '../features/program.js';
import {nationalFields,inherited} from '../features/planning.js';
import {hosted,startCloud} from '../storage/cloud.js';
import {originalMonths} from '../storage/indexeddb.js';
import {syncSports} from '../features/sports.js';
import { setup, remember, checkpoint } from './planner.js';
import { el, esc, close } from '../ui/planner.js';
import { makeSchedule, today, clock } from '../features/schedule.js';
import { currentMonths } from '../storage/indexeddb.js';
import { addTahirAcademySchedule } from '../data/tahir-academy-2026-2027.js';
import { MONTH_NAMES, WEEKDAY_NAMES, AUDIENCE_CHOICES, AUDIENCE_COLORS, LEGACY_STORAGE_KEY, TITLE_STORAGE_PREFIX } from './constants.js';
import { appState } from './state.js';
import { firstVisibleMonth, monthIso } from '../utils/dates.js';
import { createDocumentForView } from '../models/document-model.js';
import { normalizeEvent } from '../models/event-model.js';
import { renderCalendar, buildIslamicLabels, simpleUSHolidays } from '../ui/calendar-renderer.js';
import { flash } from '../ui/toasts.js';
import { saveActiveMonth, getActiveMonth, getMeta } from '../storage/local-meta.js';
import { schedulePersist as queueSave, persistDocument, flushed, showSaved } from '../storage/persistence.js';
import { migrateLegacyState } from './migration.js';
import { applyCellTextStylePatch, openCellEditor, saveCellFromPanel, updateCellText } from '../features/cell-editor.js';
import { setCellColor } from '../features/cell-colors.js';
import { addImageToCell, clearImagesFromCell, moveImageBetweenCells, removeImageFromCell } from '../features/attachments.js';
import { exportDocumentJson } from '../features/import-export.js';
import { getSpanDays } from '../features/events.js';
import { bindSidePanel } from '../ui/sidepanel.js';
import { usaJamaatSeriesLookup } from '../features/usa-jamaat.js';

let eventModal;
let activeDateContext = '';
let pendingCellEditorFocus = false;
let activeDraggedCellImage = null;
let calendarFitFrame = 0;
const FONT_PRESETS = {
  system: '"Segoe UI", system-ui, -apple-system, BlinkMacSystemFont, sans-serif',
  trebuchet: '"Trebuchet MS", "Segoe UI", sans-serif',
  georgia: 'Georgia, "Times New Roman", serif',
  palatino: '"Palatino Linotype", "Book Antiqua", Palatino, serif',
  verdana: 'Verdana, Geneva, sans-serif',
};
const LEGACY_REM_TO_PT = 12;
const monthDateFormatter = new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const defaultThemeSettings = {
  outsideMonthColor: '#f5f5f5',
  weekendHolidayColor: '#eef3f6',
  weekdayHeaderColor: '#0f172a',
  lineColor: '#d6deea',
  lineThickness: 1,
  bodyFontPreset: 'system',
  titleFontPreset: 'system',
  bodyFontSize: 11,
  titleFontSize: 14,
  eventFontSize: 8,
};

function fontStackForPreset(preset) {
  return FONT_PRESETS[preset] || FONT_PRESETS.system;
}

function themeNumber(value, fallback) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function normalizeFontPointValue(value, fallback) {
  const parsed = themeNumber(value, fallback);
  if (parsed > 0 && parsed <= 2.5) {
    return Number((Math.round(parsed * LEGACY_REM_TO_PT * 2) / 2).toFixed(1));
  }
  return parsed;
}

function formatPointCssValue(value) {
  return `${normalizeFontPointValue(value, 0)}pt`;
}

function formatFontControlValue(value) {
  return String(Number(normalizeFontPointValue(value, 0).toFixed(1)));
}

function derivedThemeSizes(theme) {
  const bodyFontSize = normalizeFontPointValue(theme.bodyFontSize, defaultThemeSettings.bodyFontSize);
  const titleFontSize = normalizeFontPointValue(theme.titleFontSize, defaultThemeSettings.titleFontSize);
  const eventFontSize = normalizeFontPointValue(theme.eventFontSize, defaultThemeSettings.eventFontSize);

  return {
    bodyFontSize,
    titleFontSize,
    eventFontSize,
    weekdayFontSize: Math.max(8.6, Number((bodyFontSize - 1.6).toFixed(1))),
    dayNumberFontSize: Math.max(9.8, Number((bodyFontSize - 0.6).toFixed(1))),
    metaFontSize: Math.max(6.5, Number((bodyFontSize - 4.3).toFixed(1))),
    noteFontSize: Math.max(6.7, Number((bodyFontSize - 4.2).toFixed(1))),
  };
}

function uuid() {
  return crypto.randomUUID ? crypto.randomUUID() : `doc_${Date.now()}_${Math.random().toString(16).slice(2)}`;
}

function titleStorageKey(year, month) {
  return `${TITLE_STORAGE_PREFIX}.${year}-${String(month).padStart(2, '0')}`;
}

function browserTabTitle(year, month) {
  return `${MONTH_NAMES[month - 1]} ${year}`;
}

function syncTitle() {
  const key = titleStorageKey(appState.view.year, appState.view.month);
  const title = appState.doc.title;
  appState.doc.title = title;
  document.getElementById('calendarTitle').textContent = title;
  document.getElementById('calendarTitleInput').value = title;
  document.title = browserTabTitle(appState.view.year, appState.view.month);
}

function formatMonthDate(iso) {
  if (!iso) return '';
  return monthDateFormatter.format(new Date(`${iso}T00:00:00Z`));
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (error) {
    const fallback = document.createElement('textarea');
    fallback.value = text;
    fallback.setAttribute('readonly', '');
    fallback.style.position = 'fixed';
    fallback.style.opacity = '0';
    document.body.appendChild(fallback);
    fallback.select();
    const copied = document.execCommand('copy');
    document.body.removeChild(fallback);
    return copied;
  }
}

function setEventScopeBanner(message = '') {
  const banner = document.getElementById('eventScopeBanner');
  const text = document.getElementById('eventScopeBannerText');
  if (!banner || !text) return;
  text.textContent = message;
  banner.classList.toggle('d-none', !message);
}

function resetEventScopeState() {
  document.getElementById('editScopeMode').value = 'all';
  document.getElementById('editSourceEventId').value = '';
  document.getElementById('editOccurrenceDate').value = '';
  document.getElementById('editBuiltinSourceType').value = '';
  document.getElementById('editBuiltinHideType').value = '';
  document.getElementById('editBuiltinHideKey').value = '';
  document.getElementById('editBuiltinSeriesKey').value = '';
  document.getElementById('editBuiltinScope').value = '';
  setEventScopeBanner('');
}

function builtinEditState() {
  return {
    sourceType: document.getElementById('editBuiltinSourceType').value || '',
    hideType: document.getElementById('editBuiltinHideType').value || '',
    hideKey: document.getElementById('editBuiltinHideKey').value || '',
    seriesKey: document.getElementById('editBuiltinSeriesKey').value || '',
    scope: document.getElementById('editBuiltinScope').value || '',
  };
}

function setBuiltinEditState({ sourceType = '', hideType = '', hideKey = '', seriesKey = '', scope = '', message = '' } = {}) {
  document.getElementById('editBuiltinSourceType').value = sourceType;
  document.getElementById('editBuiltinHideType').value = hideType;
  document.getElementById('editBuiltinHideKey').value = hideKey;
  document.getElementById('editBuiltinSeriesKey').value = seriesKey;
  document.getElementById('editBuiltinScope').value = scope;
  setEventScopeBanner(message);
}

function setCalendarFitWarning(message = '') {
  const alert = document.getElementById('calendarFitWarning');
  if (!alert) return;
  alert.textContent = message;
  alert.classList.toggle('d-none', !message);
}

function buildTrackTemplate(needs, totalSpace, { minFactor = 0.82, maxFactor = 1.45 } = {}) {
  if (!Array.isArray(needs) || !needs.length || !Number.isFinite(totalSpace) || totalSpace <= 0) return '';
  const base = totalSpace / needs.length;
  const minTrack = Math.max(1, base * minFactor);
  const maxTrack = Math.max(minTrack, base * maxFactor);
  const normalized = needs.map((need) => {
    const numeric = Number.isFinite(need) && need > 0 ? need : base;
    return Math.min(maxTrack, Math.max(minTrack, numeric));
  });
  const total = normalized.reduce((sum, value) => sum + value, 0) || 1;
  return normalized.map((value) => `${((value / total) * 100).toFixed(4)}%`).join(' ');
}

function measureCellHeightRequirement(cell) {
  const measurables = cell.querySelectorAll('.holiday-pill, .event-list, .events, .cell-note-preview, .outside-month-editor, .outside-month-editor-shell, .cell-image-strip');
  let required = Math.max(cell.clientHeight || 0, cell.scrollHeight || 0);
  measurables.forEach((element) => {
    required += Math.max(0, (element.scrollHeight || 0) - (element.clientHeight || 0));
  });
  return required + 4;
}

function measureCellWidthRequirement(cell) {
  const measurables = cell.querySelectorAll('.holiday-pill, .event-list, .events, .cell-note-preview, .outside-month-editor, .outside-month-editor-shell, .cell-image-strip');
  const baseWidth = Math.max(cell.clientWidth || 0, cell.scrollWidth || 0);
  let required = baseWidth;
  measurables.forEach((element) => {
    const overflowWidth = Math.max(0, (element.scrollWidth || 0) - (element.clientWidth || 0));
    required = Math.max(required, (cell.clientWidth || 0) + overflowWidth);
  });
  return required + 2;
}

function syncOutsideMonthEditorHeights() {
  document.querySelectorAll('.outside-month-editor').forEach((textarea) => {
    textarea.style.height = 'auto';
    textarea.style.height = `${Math.max(textarea.scrollHeight, 72)}px`;
  });
}

function cellStillOverflows(cell) {
  const ownOverflow = (cell.scrollHeight || 0) > ((cell.clientHeight || 0) + 2)
    || (cell.scrollWidth || 0) > ((cell.clientWidth || 0) + 2);
  if (ownOverflow) return true;
  return Array.from(
    cell.querySelectorAll('.holiday-pill, .event-list, .events, .cell-note-preview, .outside-month-editor, .outside-month-editor-shell, .cell-image-strip')
  ).some((element) => (
    (element.scrollHeight || 0) > ((element.clientHeight || 0) + 2)
    || (element.scrollWidth || 0) > ((element.clientWidth || 0) + 2)
  ));
}

function summarizeOverflowDates(dates) {
  const ordered = Array.from(new Set(dates)).sort();
  if (!ordered.length) return '';
  const visible = ordered.slice(0, 4).map((iso) => formatMonthDate(iso));
  return ordered.length > 4
    ? `${visible.join(', ')}, and ${ordered.length - 4} more`
    : visible.join(', ');
}

function applyCalendarAutoFit() {
  const monthGrid = document.getElementById('calendarBody');
  const weekdayHeader = document.getElementById('weekdayHeader');
  if (!monthGrid || !weekdayHeader) return;
  const cells = Array.from(monthGrid.children).filter((cell) => cell.classList.contains('calendar-cell'));
  if (!cells.length) {
    setCalendarFitWarning('');
    return;
  }

  syncOutsideMonthEditorHeights();
  monthGrid.style.removeProperty('grid-template-columns');
  monthGrid.style.removeProperty('grid-template-rows');
  weekdayHeader.style.removeProperty('grid-template-columns');
  cells.forEach((cell) => {
    cell.removeAttribute('data-fit-warning');
    cell.removeAttribute('title');
  });

  const availableWidth = monthGrid.clientWidth || monthGrid.offsetWidth || 0;
  const availableHeight = monthGrid.clientHeight || monthGrid.offsetHeight || 0;
  if (!availableWidth || !availableHeight) {
    setCalendarFitWarning('');
    return;
  }

  const columnNeeds = Array.from({ length: 7 }, () => 0);
  cells.forEach((cell, index) => {
    const columnIndex = index % 7;
    columnNeeds[columnIndex] = Math.max(columnNeeds[columnIndex], measureCellWidthRequirement(cell));
  });
  const columnTemplate = buildTrackTemplate(columnNeeds, availableWidth, { minFactor: 0.88, maxFactor: 1.24 });
  if (columnTemplate) {
    monthGrid.style.gridTemplateColumns = columnTemplate;
    weekdayHeader.style.gridTemplateColumns = columnTemplate;
  }

  fitBands(monthGrid,true);
  const rowNeeds = Array.from({ length: Math.ceil(cells.length / 7) }, () => 0);
  cells.forEach((cell, index) => {
    const rowIndex = Math.floor(index / 7);
    rowNeeds[rowIndex] = Math.max(rowNeeds[rowIndex], measureCellHeightRequirement(cell));
  });
  const rowTemplate = buildTrackTemplate(rowNeeds, availableHeight, { minFactor: 0.74, maxFactor: 1.7 });
  if (rowTemplate) monthGrid.style.gridTemplateRows = rowTemplate;

  // Let crowded weeks borrow unused height without growing the printable page.
  if (cells.some(cellStillOverflows)) {
    monthGrid.style.gridTemplateRows = `repeat(${rowNeeds.length}, minmax(max-content, 1fr))`;
    if (monthGrid.scrollHeight > availableHeight + 1) monthGrid.style.gridTemplateRows = rowTemplate;
  }

  fitBands(monthGrid);
  const overflowDates = [];
  cells.forEach((cell) => {
    if (!cellStillOverflows(cell)) return;
    cell.dataset.fitWarning = 'true';
    const iso = cell.dataset.date || '';
    if (iso) overflowDates.push(iso);
    cell.title = 'This cell does not fit the printable page yet.';
  });

  if (overflowDates.length) {
    setCalendarFitWarning(
      `These dates still overflow the printable page: ${summarizeOverflowDates(overflowDates)}. Shorten text, hide items, or split crowded days before printing.`
    );
    return;
  }
  setCalendarFitWarning('');
}

function scheduleCalendarAutoFit() {
  if (calendarFitFrame) window.cancelAnimationFrame(calendarFitFrame);
  calendarFitFrame = window.requestAnimationFrame(() => {
    calendarFitFrame = 0;
    applyCalendarAutoFit();
  });
}

function supportsScopedAction(event, occurrenceDate) {
  if (!event || !occurrenceDate) return false;
  const isRecurring = event.recurrenceType && event.recurrenceType !== 'none';
  const isMultiDay = eventSpanDays(event) > 1;
  return (isRecurring || isMultiDay) && eventOccursOnDate(event, occurrenceDate);
}

function buildSingleOccurrenceDraft(event, occurrenceDate) {
  return normalizeEvent({
    ...singleDay(event,occurrenceDate),
    id: '',
    startDate: occurrenceDate,
    endDate: occurrenceDate,
    recurrenceType: 'none',
    recurrenceWeekdays: [],
    labels: {},
    updatedAt: new Date().toISOString(),
  });
}

function hiddenItemEntries() {
  const hiddenMeta = appState.doc.settings.hiddenMeta || {};
  const holidayMap = simpleUSHolidays(appState.view.year, appState.view.month);
  const entries = [];

  (hiddenMeta.holidays || []).forEach((iso) => {
    entries.push({
      type: 'holidays',
      key: iso,
      sortKey: `0-${iso}`,
      title: holidayMap.get(iso) || 'U.S. holiday',
      meta: `Hidden U.S. holiday on ${formatMonthDate(iso)}`,
    });
  });

  (hiddenMeta.islamic || []).forEach((iso) => {
    const islamicLabel = buildIslamicLabels(iso)[0]?.text || 'Islamic date';
    entries.push({
      type: 'islamic',
      key: iso,
      sortKey: `1-${iso}`,
      title: islamicLabel,
      meta: `Hidden Islamic date on ${formatMonthDate(iso)}`,
    });
  });

  (hiddenMeta.usaJamaatOccurrences || []).forEach((occurrenceKey) => {
    const [seriesId, occurrenceDate] = String(occurrenceKey).split('@');
    const series = usaJamaatSeriesLookup.get(seriesId);
    entries.push({
      type: 'usaJamaatOccurrences',
      key: occurrenceKey,
      sortKey: `2-${occurrenceDate || seriesId}-${series?.title || occurrenceKey}`,
      title: series?.title || 'USA Jamaat event',
      meta: `Hidden USA Jamaat occurrence on ${formatMonthDate(occurrenceDate)}${series?.location ? ` • ${series.location}` : ''}`,
    });
  });

  (hiddenMeta.usaJamaatSeries || []).forEach((seriesKey) => {
    const series = usaJamaatSeriesLookup.get(String(seriesKey));
    entries.push({
      type: 'usaJamaatSeries',
      key: String(seriesKey),
      sortKey: `3-${series?.startDate || seriesKey}-${series?.title || seriesKey}`,
      title: series?.title || 'USA Jamaat series',
      meta: `Hidden USA Jamaat series${series?.startDate ? ` starting ${formatMonthDate(series.startDate)}` : ''}${series?.endDate && series.endDate !== series.startDate ? ` through ${formatMonthDate(series.endDate)}` : ''}`,
    });
  });

  for(const key of hiddenMeta.personal||[]){
    const event=appState.doc.events.find(e=>'event-'+e.id===key.split('@')[0]);
    entries.push({type:'personal',key,sortKey:'4-'+key,title:event?.title||'Personal event',meta:key.split('@')[1]||'Whole series this month'});
  }
  return entries.sort((left, right) => left.sortKey.localeCompare(right.sortKey));
}

function removeHiddenItem(type, key) {
  const values = hiddenDateSet(type);
  values.delete(key);
  setHiddenDateSet(type, values);
}

function restoreAllHiddenItems() {
  if (hiddenItemEntries().length === 0) return;
  ['holidays', 'islamic', 'usaJamaatOccurrences', 'usaJamaatSeries', 'personal'].forEach((type) => setHiddenDateSet(type, new Set()));
  schedulePersist(appState.doc, 'hidden-items-restore', setLastSaved);
  rerender();
  flash('Hidden items restored for this month.');
}

function renderHiddenItemsUI() {
  const entries = hiddenItemEntries();
  const summaryText = entries.length
    ? `${entries.length} hidden item${entries.length === 1 ? '' : 's'} in ${browserTabTitle(appState.view.year, appState.view.month)}.`
    : 'Nothing hidden for this month.';
  const summary = document.getElementById('hiddenItemsSummary');
  const modalSummary = document.getElementById('hiddenItemsModalSummary');
  const list = document.getElementById('hiddenItemsList');
  const restoreBtn = document.getElementById('restoreHiddenItemsBtn');
  const restoreAllBtn = document.getElementById('restoreAllHiddenItemsBtn');

  if (summary) summary.textContent = summaryText;
  if (modalSummary) modalSummary.textContent = summaryText;
  if (restoreBtn) restoreBtn.disabled = entries.length === 0;
  if (restoreAllBtn) restoreAllBtn.disabled = entries.length === 0;
  if (!list) return;

  if (!entries.length) {
    list.innerHTML = '<div class="hidden-item-card empty-state">Nothing is hidden for this month.</div>';
    return;
  }

  list.innerHTML = entries.map((entry, index) => `
    <div class="hidden-item-card">
      <div class="hidden-item-body">
        <div class="hidden-item-title">${esc(entry.title)}</div>
        <div class="hidden-item-meta">${esc(entry.meta)}</div>
      </div>
      <button type="button" class="btn btn-outline-primary btn-sm" data-hidden-type="${entry.type}" data-hidden-key="${esc(entry.key)}" aria-label="Restore hidden item ${index + 1}">Restore</button>
    </div>
  `).join('');

  list.querySelectorAll('[data-hidden-type][data-hidden-key]').forEach((button) => {
    button.addEventListener('click', () => {
      removeHiddenItem(button.dataset.hiddenType, button.dataset.hiddenKey);
      schedulePersist(appState.doc, 'hidden-item-restore', setLastSaved);
      rerender();
      flash('Hidden item restored.');
    });
  });
}

function fillSelects() {
  const now = new Date();
  const base = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const monthYearSel = document.getElementById('monthYearSelect');
  for (let offset = -36; offset <= 60; offset += 1) {
    const valueDate = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + offset, 1));
    const year = valueDate.getUTCFullYear();
    const month = valueDate.getUTCMonth() + 1;
    const label = `${MONTH_NAMES[month - 1]} ${year}`;
    monthYearSel.add(new Option(label, `${year}-${String(month).padStart(2, '0')}`));
  }
  AUDIENCE_CHOICES.forEach((v) => document.getElementById('audience').add(new Option(v, v)));
  const wk = document.getElementById('weekdayCheckboxes');
  WEEKDAY_NAMES.forEach((w, i) => {
    const div = document.createElement('div');
    div.className = 'form-check';
    div.innerHTML = `<input class="form-check-input" type="checkbox" value="${i}" id="weekday${i}"><label class="form-check-label" for="weekday${i}">${w}</label>`;
    wk.appendChild(div);
  });
}

function mergedAudienceColors() {
  return { ...AUDIENCE_COLORS, ...(appState.doc.settings?.audienceColors || {}) };
}

function renderAudienceColorSettings() {
  const host = document.getElementById('audienceColorSettings');
  if (!host) return;
  const merged = mergedAudienceColors();
  host.innerHTML = '';
  AUDIENCE_CHOICES.forEach((audience) => {
    const wrap = document.createElement('label');
    wrap.className = 'audience-color-setting';
    wrap.innerHTML = `
      <span class="audience-color-setting-label">
        <span>${audience}</span>
        <span class="text-muted">${AUDIENCE_COLORS[audience] || AUDIENCE_COLORS.Unspecified}</span>
      </span>
        <input type="color" class="form-control form-control-color audience-color-input" data-audience="${audience}" value="${merged[audience] || AUDIENCE_COLORS.Unspecified}">
    `;
    host.appendChild(wrap);
  });
  host.querySelectorAll('.audience-color-input').forEach((input) => {
    input.addEventListener('input', () => {
      const audience = input.dataset.audience;
      if (!audience) return;
      appState.doc.settings.audienceColors = { ...mergedAudienceColors(), [audience]: input.value };
      schedulePersist(appState.doc, 'audience-color', setLastSaved);
      rerender();
    });
  });
}


function renderUnscheduled() {
  const list = document.getElementById('unscheduledList');
  list.innerHTML = appState.doc.unscheduled.map((item) => `<li class="list-group-item py-1 d-flex justify-content-between align-items-start"><span>${esc(item.title || 'Untitled')} <small class="text-muted">(${esc(item.visibility)})</small></span><button class="btn btn-sm btn-link" data-unsched-id="${esc(item.id)}">Assign</button></li>`).join('');
  list.querySelectorAll('[data-unsched-id]').forEach((btn) => btn.addEventListener('click', () => {
    const item = appState.doc.unscheduled.find((x) => x.id === btn.dataset.unschedId);
    if (!item || !appState.activeDate) return;
    const target = appState.doc.cells[appState.activeDate] || (appState.doc.cells[appState.activeDate] = { date: appState.activeDate, plainText: '', richTextHtml: '', contentType: 'plain', backgroundColor: null, textColor: null, attachments: [], visibility: 'public', updatedAt: new Date().toISOString() });
    target.plainText = [target.plainText, item.title, item.plainText].filter(Boolean).join('\n');
    appState.doc.unscheduled = appState.doc.unscheduled.filter((x) => x.id !== item.id);
    schedulePersist(appState.doc, 'unscheduled-assign', setLastSaved);
    rerender();
  }));
}

function rerender() {
  syncTitle();
  syncSports(appState,api);
  const viewDoc=api.editorDoc?.(appState.doc)||appState.doc;appState.rows=makeSchedule(viewDoc,viewDoc.solo?'All':appState.filter);
  renderHiddenItemsUI();
  syncDateInputsToMonth();
  document.getElementById('monthYearSelect').value = `${appState.view.year}-${String(appState.view.month).padStart(2, '0')}`;
  document.getElementById('islamicToggle').checked = appState.doc.settings.showIslamicDates;
  document.getElementById('holidaysToggle').checked = appState.doc.settings.showUSHolidays;
  document.getElementById('usaJamaatToggle').checked = appState.doc.settings.showUsaJamaat !== false;
  renderCalendar({
    state: viewDoc===appState.doc?appState:{...appState,doc:viewDoc,filter:viewDoc.solo?'All':appState.filter},
    onDay: api.day, onInspect: api.openFromGrid||api.inspect,
    audienceColors: mergedAudienceColors(),
    onSelectDate: ({ date, inMonth }) => {
      appState.activeDate = date;
      if (appState.editingCell && appState.editingCell !== date) appState.editingCell = null;
      if (!inMonth) openCellEditor({ state: appState, date });
      else document.getElementById('sidePanel').classList.add('d-none');
      rerender();
    },
    onOpenEvent: (payload) => openEventModal(payload),
    onOpenActions: (date) => openEventModal({ startDate: date, endDate: date }),
    onEditCellText: (date) => {
      appState.activeDate = date;
      appState.editingCell = date;
      pendingCellEditorFocus = true;
      document.getElementById('sidePanel').classList.add('d-none');
      rerender();
    },
    onStopCellEdit: (date) => {
      if (appState.editingCell !== date) return;
      appState.editingCell = null;
      rerender();
    },
    onCellTextInput: ({ date, value }) => {
      updateCellText({ state: appState, date, value });
      schedulePersist(appState.doc, 'cell-note-inline', setLastSaved);
      scheduleCalendarAutoFit();
    },
    onCellTextStyleChange: ({ date, patch }) => {
      applyCellTextStylePatch({ state: appState, date, patch });
      schedulePersist(appState.doc, 'cell-text-style', setLastSaved);
      scheduleCalendarAutoFit();
    },
    onDateContext: ({ date, x, y }) => {
      activeDateContext = date;
      updateDateContextLabels(date);
      api.dateMenu(date,x,y);
    },
    onEventContext: (it,x,y)=>api.eventMenu(it,x,y),
    onMoveEvent: (it,date)=>api.drop(it,date),
    onMoveCellImage: async ({ fromDate, toDate, attachmentId }) => {
      await moveImageBetweenCells({ state: appState, fromDate, toDate, attachmentId });
      if (appState.editingCell === fromDate || appState.editingCell === toDate) pendingCellEditorFocus = true;
      schedulePersist(appState.doc, 'attachment-move', setLastSaved);
      rerender();
    },
    onDropImage: async (date, files) => {
      const file = Array.from(files)[0];
      if (!file) return;
      try {
        appState.activeDate = date;
        if (appState.editingCell === date) pendingCellEditorFocus = true;
        await addImageToCell({ state: appState, date, file });
        schedulePersist(appState.doc, 'attachment', setLastSaved);
        rerender();
      }
      catch (error) { flash(error.message, 'danger'); }
    },
    onRemoveImage: async ({ date, attachmentId }) => {
      const confirmed = window.confirm('Remove this image from the selected field?');
      if (!confirmed) return;
      await removeImageFromCell({ state: appState, date, attachmentId });
      if (appState.editingCell === date) pendingCellEditorFocus = true;
      schedulePersist(appState.doc, 'attachment-remove', setLastSaved);
      rerender();
    },
    onStartCellImageDrag: ({ date, attachmentId }) => {
      activeDraggedCellImage = { date, attachmentId };
      toggleImageTrash(true);
    },
    onEndCellImageDrag: () => {
      activeDraggedCellImage = null;
      toggleImageTrash(false);
    },
  });
  api.refresh();
  renderUnscheduled();
  renderAudienceColorSettings();
  if (pendingCellEditorFocus && appState.editingCell) {
    const editor = document.querySelector(`[data-cell-editor="${appState.editingCell}"]`);
    if (editor) {
      editor.focus();
      editor.setSelectionRange(editor.value.length, editor.value.length);
    }
  }
  pendingCellEditorFocus = false;
  scheduleCalendarAutoFit();
}

function getThemeSettings() {
  const existing = appState.doc.settings?.theme || {};
  return {
    ...defaultThemeSettings,
    ...existing,
    bodyFontSize: normalizeFontPointValue(existing.bodyFontSize, defaultThemeSettings.bodyFontSize),
    titleFontSize: normalizeFontPointValue(existing.titleFontSize, defaultThemeSettings.titleFontSize),
    eventFontSize: normalizeFontPointValue(existing.eventFontSize, defaultThemeSettings.eventFontSize),
  };
}

function applyThemeSettings() {
  const theme = getThemeSettings();
  const sizes = derivedThemeSizes(theme);
  const root = document.documentElement;
  root.style.setProperty('--outside-month-color', theme.outsideMonthColor);
  root.style.setProperty('--weekend-color', theme.weekendHolidayColor);
  root.style.setProperty('--weekday-header-color', theme.weekdayHeaderColor);
  root.style.setProperty('--grid-line-color', theme.lineColor);
  root.style.setProperty('--grid-line-width', `${theme.lineThickness}px`);
  root.style.setProperty('--calendar-font-family', fontStackForPreset(theme.bodyFontPreset));
  root.style.setProperty('--calendar-title-font-family', fontStackForPreset(theme.titleFontPreset));
  root.style.setProperty('--calendar-body-font-size', formatPointCssValue(sizes.bodyFontSize));
  root.style.setProperty('--calendar-title-font-size', formatPointCssValue(sizes.titleFontSize));
  root.style.setProperty('--calendar-weekday-font-size', formatPointCssValue(sizes.weekdayFontSize));
  root.style.setProperty('--calendar-day-number-font-size', formatPointCssValue(sizes.dayNumberFontSize));
  root.style.setProperty('--calendar-meta-font-size', formatPointCssValue(sizes.metaFontSize));
  root.style.setProperty('--calendar-event-font-size', formatPointCssValue(sizes.eventFontSize));
  root.style.setProperty('--calendar-note-font-size', formatPointCssValue(sizes.noteFontSize));
}

function bindThemeControls() {
  const nonDateColorInput = document.getElementById('nonDateColorInput');
  const weekendHolidayColorInput = document.getElementById('weekendHolidayColorInput');
  const weekdayColorInput = document.getElementById('weekdayColorInput');
  const lineColorInput = document.getElementById('lineColorInput');
  const lineThicknessInput = document.getElementById('lineThicknessInput');
  const lineThicknessValue = document.getElementById('lineThicknessValue');
  const bodyFontPresetSelect = document.getElementById('bodyFontPresetSelect');
  const titleFontPresetSelect = document.getElementById('titleFontPresetSelect');
  const bodyFontSizeInput = document.getElementById('bodyFontSizeInput');
  const bodyFontSizeValue = document.getElementById('bodyFontSizeValue');
  const titleFontSizeInput = document.getElementById('titleFontSizeInput');
  const titleFontSizeValue = document.getElementById('titleFontSizeValue');
  const eventFontSizeInput = document.getElementById('eventFontSizeInput');
  const eventFontSizeValue = document.getElementById('eventFontSizeValue');
  const resetSettingsBtn = document.getElementById('resetSettingsBtn');

  if (!nonDateColorInput) return;

  const syncControls = () => {
    const theme = getThemeSettings();
    nonDateColorInput.value = theme.outsideMonthColor;
    weekendHolidayColorInput.value = theme.weekendHolidayColor;
    weekdayColorInput.value = theme.weekdayHeaderColor;
    lineColorInput.value = theme.lineColor;
    lineThicknessInput.value = String(theme.lineThickness);
    lineThicknessValue.textContent = `${theme.lineThickness}px`;
    bodyFontPresetSelect.value = theme.bodyFontPreset;
    titleFontPresetSelect.value = theme.titleFontPreset;
    bodyFontSizeInput.value = String(theme.bodyFontSize);
    bodyFontSizeValue.textContent = formatFontControlValue(theme.bodyFontSize);
    titleFontSizeInput.value = String(theme.titleFontSize);
    titleFontSizeValue.textContent = formatFontControlValue(theme.titleFontSize);
    eventFontSizeInput.value = String(theme.eventFontSize);
    eventFontSizeValue.textContent = formatFontControlValue(theme.eventFontSize);
  };

  const updateTheme = (patch) => {
    appState.doc.settings.theme = { ...getThemeSettings(), ...patch };
    applyThemeSettings();
    syncControls();
    schedulePersist(appState.doc, 'theme', setLastSaved);
    rerender();
  };

  nonDateColorInput.addEventListener('input', () => updateTheme({ outsideMonthColor: nonDateColorInput.value }));
  weekendHolidayColorInput.addEventListener('input', () => updateTheme({ weekendHolidayColor: weekendHolidayColorInput.value }));
  weekdayColorInput.addEventListener('input', () => updateTheme({ weekdayHeaderColor: weekdayColorInput.value }));
  lineColorInput.addEventListener('input', () => updateTheme({ lineColor: lineColorInput.value }));
  lineThicknessInput.addEventListener('input', () => updateTheme({ lineThickness: Number(lineThicknessInput.value) }));
  bodyFontPresetSelect.addEventListener('change', () => updateTheme({ bodyFontPreset: bodyFontPresetSelect.value }));
  titleFontPresetSelect.addEventListener('change', () => updateTheme({ titleFontPreset: titleFontPresetSelect.value }));
  bodyFontSizeInput.addEventListener('input', () => updateTheme({ bodyFontSize: Number(bodyFontSizeInput.value) }));
  titleFontSizeInput.addEventListener('input', () => updateTheme({ titleFontSize: Number(titleFontSizeInput.value) }));
  eventFontSizeInput.addEventListener('input', () => updateTheme({ eventFontSize: Number(eventFontSizeInput.value) }));
  resetSettingsBtn.addEventListener('click', () => updateTheme({ ...defaultThemeSettings }));

  api.syncControls = syncControls;
  syncControls();
}

function hideMenus() {
  document.querySelectorAll('.context-menu').forEach((menu) => menu.classList.add('d-none'));
}

function toggleImageTrash(visible, active = false) {
  const dropzone = document.getElementById('imageTrashDropzone');
  if (!dropzone) return;
  dropzone.classList.toggle('d-none', !visible);
  dropzone.classList.toggle('is-active', Boolean(visible && active));
}

function parseDragPayload(value) {
  if (!value) return null;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

function hiddenDateSet(type) {
  const hiddenMeta = appState.doc.settings.hiddenMeta || (appState.doc.settings.hiddenMeta = {
    holidays: [],
    islamic: [],
    usaJamaatOccurrences: [],
    usaJamaatSeries: [],
  });
  const values = Array.isArray(hiddenMeta[type]) ? hiddenMeta[type] : [];
  return new Set(values);
}

function setHiddenDateSet(type, values) {
  const hiddenMeta = appState.doc.settings.hiddenMeta || (appState.doc.settings.hiddenMeta = {
    holidays: [],
    islamic: [],
    usaJamaatOccurrences: [],
    usaJamaatSeries: [],
  });
  hiddenMeta[type] = Array.from(values);
}

function ensureHiddenDate(type, value) {
  if (!value) return;
  const values = hiddenDateSet(type);
  if (values.has(value)) return;
  values.add(value);
  setHiddenDateSet(type, values);
}

function visibleHolidayLabelForDate(date) {
  if (!date || !appState.doc.settings.showUSHolidays || hiddenDateSet('holidays').has(date)) return '';
  return simpleUSHolidays(appState.view.year, appState.view.month).get(date) || '';
}

function visibleIslamicLabelForDate(date) {
  if (!date || !appState.doc.settings.showIslamicDates || hiddenDateSet('islamic').has(date)) return '';
  return buildIslamicLabels(date).map((item) => item.text).join(' / ');
}

function holidayOverrideDraft(date) {
  const title = visibleHolidayLabelForDate(date);
  if (!title) return null;
  return {
    title,
    startDate: date,
    endDate: date,
    startTime: '',
    allDay: true,
    audience: 'All',
    location: '',
    notes: 'Customized from the built-in U.S. holiday feed.',
    color: '#7c3aed',
    labels: {},
    builtinOverride: {
      sourceType: 'holiday',
      hideType: 'holidays',
      hideKey: date,
      scope: 'single',
      message: `Saving will create a custom event and hide the built-in U.S. holiday on ${formatMonthDate(date)}.`,
    },
  };
}

function islamicOverrideDraft(date) {
  const title = visibleIslamicLabelForDate(date);
  if (!title) return null;
  return {
    title,
    startDate: date,
    endDate: date,
    startTime: '',
    allDay: true,
    audience: 'All',
    location: '',
    notes: 'Customized from the built-in Islamic date label.',
    color: '#166534',
    labels: {},
    builtinOverride: {
      sourceType: 'islamic',
      hideType: 'islamic',
      hideKey: date,
      scope: 'single',
      message: `Saving will create a custom event and hide the built-in Islamic label on ${formatMonthDate(date)}.`,
    },
  };
}

function usaJamaatOverrideDraft({ occurrenceDate, seriesKey, occurrenceKey, scope }) {
  const source = usaJamaatSeriesLookup.get(seriesKey || '');
  const { start, end } = monthBoundsIso();
  const isWholeSeries = scope === 'all' && source;
  const startDate = isWholeSeries
    ? (source.startDate < start ? start : source.startDate)
    : occurrenceDate;
  const endDate = isWholeSeries
    ? (source.endDate > end ? end : source.endDate)
    : occurrenceDate;
  return {
    info:{...sliceInfo({...source,info:appState.doc.settings.presentation?.[seriesKey]},startDate,endDate),national:seriesKey,base:nationalFields(source),origin:seriesKey},
    title: source?.title || 'USA Jamaat event',
    startDate,
    endDate,
    startTime: source?.startTime || '',
    endTime: source?.endTime || '',
    allDay: source?.allDay ?? true,
    audience: source?.audience || 'All',
    location: source?.location || '',
    notes: api.editNotes(source),
    timePending:clock(source)==='Time to be announced',
    color: '#0f766e',
    labels: {},
    builtinOverride: {
      sourceType: 'usa-jamaat',
      hideType: scope === 'all' ? 'usaJamaatSeries' : 'usaJamaatOccurrences',
      hideKey: scope === 'all' ? (seriesKey || '') : (occurrenceKey || ''),
      seriesKey: seriesKey || '',
      scope,
      message: scope === 'all'
        ? 'Saving will create a custom event and hide the built-in USA Jamaat series for this month.'
        : `Saving will create a custom event and hide the built-in USA Jamaat event on ${formatMonthDate(occurrenceDate)}.`,
    },
  };
}

function openBuiltinOverrideEditor(draft) {
  if (!draft) return;
  openEventModal(draft);
}

function updateDateContextLabels(date) {
  const addEventBtn = document.getElementById('contextAddEvent');
  const addCellImageBtn = document.getElementById('contextAddCellImage');
  const removeCellImagesBtn = document.getElementById('contextRemoveCellImages');
  const modifyHolidayBtn = document.getElementById('contextModifyHoliday');
  const modifyIslamicBtn = document.getElementById('contextModifyIslamic');
  const holidayBtn = document.getElementById('contextToggleHoliday');
  const islamicBtn = document.getElementById('contextToggleIslamic');
  const inVisibleMonth = !isOutsideVisibleMonth(date);
  const holidayHidden = hiddenDateSet('holidays').has(date);
  const islamicHidden = hiddenDateSet('islamic').has(date);
  const holidayLabel = visibleHolidayLabelForDate(date);
  const islamicLabel = visibleIslamicLabelForDate(date);
  const activeCell = appState.doc.cells[date];
  const imageCount = activeCell?.attachments?.length || 0;
  addEventBtn.classList.toggle('d-none', !inVisibleMonth);
  addCellImageBtn.classList.remove('d-none');
  removeCellImagesBtn.classList.toggle('d-none',!imageCount);
  modifyHolidayBtn.classList.toggle('d-none', !inVisibleMonth);
  modifyIslamicBtn.classList.toggle('d-none', !inVisibleMonth);
  holidayBtn.classList.toggle('d-none', !inVisibleMonth);
  islamicBtn.classList.toggle('d-none', !inVisibleMonth);
  addCellImageBtn.disabled = false;
  removeCellImagesBtn.disabled = imageCount === 0;
  removeCellImagesBtn.textContent = imageCount > 1 ? 'Remove all box images' : 'Remove box image';
  modifyHolidayBtn.disabled = !holidayLabel;
  modifyIslamicBtn.disabled = !islamicLabel;
  holidayBtn.textContent = holidayHidden ? 'Show U.S. holiday on this day' : 'Hide U.S. holiday on this day';
  islamicBtn.textContent = islamicHidden ? 'Show Islamic date on this day' : 'Hide Islamic date on this day';
  holidayBtn.disabled = !inVisibleMonth || !appState.doc.settings.showUSHolidays || (!holidayLabel&&!holidayHidden);
  islamicBtn.disabled = !inVisibleMonth || !appState.doc.settings.showIslamicDates || (!islamicLabel&&!islamicHidden);
}

function toggleHiddenDate(type, date) {
  if (!date) return;
  const values = hiddenDateSet(type);
  if (values.has(date)) values.delete(date);
  else values.add(date);
  setHiddenDateSet(type, values);
}

function shiftIsoDate(iso, deltaDays) {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + deltaDays);
  return date.toISOString().slice(0, 10);
}

function isOutsideVisibleMonth(iso) {
  if (!iso) return false;
  const monthPrefix = `${appState.view.year}-${String(appState.view.month).padStart(2, '0')}`;
  return !iso.startsWith(monthPrefix);
}

function moveEvent(eventId, targetDate, anchorDate, moveMode) {
  const existing = appState.doc.events.find((item) => item.id === eventId);
  if (!existing || !targetDate || !anchorDate) return;
  const { start: monthStart, end: monthEnd } = monthBoundsIso();
  appState.actionDate=targetDate;
  if (targetDate < monthStart || targetDate > monthEnd) {
    flash('Moved event must stay within the current month.', 'danger');
    return;
  }

  if (supportsScopedAction(existing, anchorDate)) {

    if (!moveMode) return;
    if (moveMode === 'single') {
      if (!eventOccursOnDate(existing, anchorDate)) {
        flash('Could not move the selected event date.', 'danger');
        return;
      }
      const standalone = normalizeEvent({
        ...singleDay(existing,anchorDate),
        id: uuid(),
        startDate: targetDate,
        endDate: targetDate,
        recurrenceType: 'none',
        recurrenceWeekdays: [],
        labels: {},
        updatedAt: new Date().toISOString(),
      });

      if (!deleteSingleEventOccurrence(existing, anchorDate)) {
        flash('Could not move the selected event date.', 'danger');
        return;
      }
      appState.doc.events.push(standalone);
      schedulePersist(appState.doc, 'event-move-occurrence', setLastSaved);
      rerender();
      flash('Selected event date moved as a standalone event.');
      return;
    }
  }

  const source = new Date(`${anchorDate}T00:00:00Z`);
  const target = new Date(`${targetDate}T00:00:00Z`);
  const delta = Math.round((target - source) / 86400000);
  if (!Number.isFinite(delta) || delta === 0) return;
  const nextStart = shiftIsoDate(existing.startDate, delta);
  const nextEnd = shiftIsoDate(existing.endDate, delta);
  if(nextStart<monthStart||nextEnd>monthEnd){
    flash('Moving the entire range would change another month. Edit the start and end dates instead.', 'warning');
    return;
  }
  const updated = {
    ...existing,
    recurrenceWeekdays: (existing.recurrenceWeekdays||[]).map(day=>String(((Number(day)+delta)%7+7)%7)),
    startDate: nextStart,
    endDate: nextEnd,
  };
  const index = appState.doc.events.findIndex((item) => item.id === eventId);
  if (index < 0) return;
  if(!rebind16(existing,updated,appState.doc))return;api.shiftLinked(existing,updated);appState.doc.events[index] = updated;
  schedulePersist(appState.doc, 'event-move', setLastSaved);
  rerender();
}

function eventSpanDays(event) {
  return getSpanDays(event.startDate, event.endDate);
}

function labelsForSegment(event, segmentStart, segmentEnd) {
  const labels = event.labels || {};
  const startOffset = getSpanDays(event.startDate, segmentStart) - 1;
  const endOffset = getSpanDays(event.startDate, segmentEnd) - 1;
  const nextLabels = {};
  Object.entries(labels).forEach(([offsetKey, label]) => {
    const offset = Number(offsetKey);
    if (!Number.isFinite(offset) || offset < startOffset || offset > endOffset) return;
    nextLabels[String(offset - startOffset)] = label;
  });
  return nextLabels;
}

function eventSegment(event, segmentStart, segmentEnd, id = event.id) {
  return {
    ...(segmentStart===segmentEnd?singleDay(event,segmentStart):{...event,info:sliceInfo(event,segmentStart,segmentEnd)}),
    id,
    startDate: segmentStart,
    endDate: segmentEnd,
    labels: labelsForSegment(event, segmentStart, segmentEnd),
    updatedAt: new Date().toISOString(),
  };
}

function eventOccursOnDate(event, occurrenceDate) {
  if (!event || !occurrenceDate || occurrenceDate < event.startDate || occurrenceDate > event.endDate) return false;
  if (event.recurrenceType === 'daily') return true;
  if (event.recurrenceType === 'weekly') {
    const weekday = String(new Date(`${occurrenceDate}T00:00:00Z`).getUTCDay());
    const weekdays = new Set((event.recurrenceWeekdays || []).map(String));
    return weekdays.has(weekday);
  }
  return true;
}

function deleteSingleEventOccurrence(event, occurrenceDate) {
  const index = appState.doc.events.findIndex((item) => item.id === event.id);
  if (index < 0) return false;

  const originalEnd = event.endDate;
  const beforeEnd = shiftIsoDate(occurrenceDate, -1);
  const afterStart = shiftIsoDate(occurrenceDate, 1);
  const keepBefore = beforeEnd >= event.startDate;
  const keepAfter = afterStart <= originalEnd;

  if (keepBefore && keepAfter) {
    appState.doc.events[index] = eventSegment(event, event.startDate, beforeEnd, event.id);
    appState.doc.events.splice(index + 1, 0, eventSegment(event, afterStart, originalEnd, uuid()));
    return true;
  }
  if (keepBefore) {
    appState.doc.events[index] = eventSegment(event, event.startDate, beforeEnd, event.id);
    return true;
  }
  if (keepAfter) {
    appState.doc.events[index] = eventSegment(event, afterStart, originalEnd, event.id);
    return true;
  }

  appState.doc.events.splice(index, 1);
  return true;
}

function deleteUserEvent(eventId, occurrenceDate = '', deleteMode='single') {
  const index = appState.doc.events.findIndex((item) => item.id === eventId);
  if (index < 0) return false;

  const event = appState.doc.events[index];
  const isRecurring = event.recurrenceType && event.recurrenceType !== 'none';
  const isMultiDay = eventSpanDays(event) > 1;
  const targetOccurrenceDate = occurrenceDate || event.startDate;
  appState.actionDate=targetOccurrenceDate;

  if (!isRecurring && !isMultiDay) {
    rememberRemoval(appState.doc,event);
    appState.doc.events.splice(index, 1);
    schedulePersist(appState.doc, 'event-delete', setLastSaved);
    rerender();
    return true;
  }

  if (!deleteMode) return false;


  if (deleteMode === 'all') {
    rememberRemoval(appState.doc,event);
    appState.doc.events.splice(index, 1);
    schedulePersist(appState.doc, 'event-delete-series', setLastSaved);
    rerender();
    return true;
  }

  if (!eventOccursOnDate(event, targetOccurrenceDate) || !deleteSingleEventOccurrence(event, targetOccurrenceDate)) {
    flash('Could not delete the selected event date.', 'danger');
    return false;
  }

  rememberRemoval(appState.doc,eventSegment(event,targetOccurrenceDate,targetOccurrenceDate,uuid()));
  schedulePersist(appState.doc, 'event-delete-occurrence', setLastSaved);
  rerender();
  return true;
}

function setLastSaved(ts) {appState.lastSavedAt=ts; showSaved()}
function schedulePersist(doc,reason,cb){
  if(doc.settings.approved && reason!=='lock-month' && reason!=='share-edition'&&reason!=='promote-correction'){
    api.revertLocked();return;
  }
  checkpoint(doc,reason);
  queueSave(doc,reason,cb);
}

function openEventModal(payload) {
  if(!api.editable())return;
  const builtinOverride = typeof payload === 'object' ? (payload?.builtinOverride || null) : null;
  const requestedOccurrenceDate = typeof payload === 'object'
    ? (payload.occurrenceDate || payload.occurrence_date || '')
    : '';
  const sourceEvent = typeof payload === 'string'
    ? appState.doc.events.find((e) => e.id === payload)
    : (payload?.eventId ? appState.doc.events.find((e) => e.id === payload.eventId) : payload);
  if (!sourceEvent) return;

  resetEventScopeState();
  let occurrenceDate = requestedOccurrenceDate || sourceEvent.startDate || sourceEvent.start_date || '';
  let modalEvent = sourceEvent;
  if (builtinOverride?.sourceType) setBuiltinEditState(builtinOverride);

  if (sourceEvent.id && supportsScopedAction(sourceEvent, occurrenceDate)) {
    const editMode = payload.scope||'all';
    if (!editMode) return;
    if(editMode==='future'){
      modalEvent={...sourceEvent,id:'',startDate:occurrenceDate};
      el('editScopeMode').value='future';el('editSourceEventId').value=sourceEvent.id;
      el('editOccurrenceDate').value=occurrenceDate;
      setEventScopeBanner('This and future dates from '+formatMonthDate(occurrenceDate)+'. Earlier dates stay unchanged.');
    }
    if (editMode === 'single') {
      modalEvent = buildSingleOccurrenceDraft(sourceEvent, occurrenceDate);
      document.getElementById('editScopeMode').value = 'single';
      document.getElementById('editSourceEventId').value = sourceEvent.id;
      document.getElementById('editOccurrenceDate').value = occurrenceDate;
      setEventScopeBanner(`Editing only ${formatMonthDate(occurrenceDate)}. Saving will create a standalone event and remove that date from the original series.`);
    }
  }

  syncDateInputsToMonth();
  document.getElementById('eventId').value = modalEvent.id || '';
  document.getElementById('title').value = modalEvent.title || '';
  document.getElementById('startDate').value = modalEvent.startDate || modalEvent.start_date || '';
  document.getElementById('endDate').value = modalEvent.endDate || modalEvent.end_date || modalEvent.startDate || modalEvent.start_date || '';
  document.getElementById('startTime').value = modalEvent.startTime || modalEvent.start_time || '';
  el('weeklyOptions').open=modalEvent.recurrenceType==='weekly';
  el('endTime').value=modalEvent.endTime||'';
  el('eventVisibility').value=modalEvent.visibility||'public';
  el('timing').value=modalEvent.timePending===false || (modalEvent.allDay && modalEvent.timePending==null)?'day':'pending';
  el('eventValidation').classList.add('d-none');
  document.getElementById('location').value = modalEvent.location || '';
  document.getElementById('audience').value = modalEvent.audience || 'Unspecified';
  document.getElementById('notes').value = modalEvent.notes || '';
  document.getElementById('eventColor').value = modalEvent.color || '';
  document.querySelectorAll('#weekdayCheckboxes input').forEach((cb) => { cb.checked = (modalEvent.recurrenceWeekdays || []).includes(cb.value); });
  syncRecurrenceTypeFromWeekdays();
  document.getElementById('deleteEventBtn').classList.toggle('d-none', !modalEvent.id);
  document.getElementById('deleteEventBtn').dataset.occurrenceDate = occurrenceDate || modalEvent.startDate || '';
  el('startDate').dataset.previous=el('startDate').value;
  el('timing').disabled=!!el('startTime').value;
  el('editorTitle').textContent=payload.copy?'Duplicate event':sourceEvent.id||builtinOverride?'Edit event':'Add event';
  if(payload.copy)setEventScopeBanner('This is a new event. The original stays in place.');
  el('deleteEventBtn').dataset.scope=payload.scope||'all';
  el('deleteEventBtn').textContent=supportsScopedAction(sourceEvent,occurrenceDate)?'Delete entire series':'Delete event';
  api.eventExtras(modalEvent,payload.copy);
  el('eventForm').dataset.park=payload.parkId||'';
  api.start16(modalEvent);api.startDrawer?.(sourceEvent,occurrenceDate,payload);api.startProgram(modalEvent.recovered&&modalEvent.anchor?{...modalEvent,startDate:modalEvent.anchor}:modalEvent,occurrenceDate);eventModal.show();
}

function monthBoundsIso() {
  const month = String(appState.view.month).padStart(2, '0');
  const start = `${appState.view.year}-${month}-01`;
  const lastDay = new Date(Date.UTC(appState.view.year, appState.view.month, 0)).getUTCDate();
  const end = `${appState.view.year}-${month}-${String(lastDay).padStart(2, '0')}`;
  return { start, end };
}

function syncDateInputsToMonth() {
  const { start, end } = monthBoundsIso();
  el('startDate').max=end;
  el('endDate').min=start;
}

function syncRecurrenceTypeFromWeekdays() {
  const selected = document.querySelectorAll('#weekdayCheckboxes input:checked').length;
  document.getElementById('recurrenceType').value = selected ? 'weekly' : 'none';
}

function addQuranClassSchedule(doc) {
  const marker = 'quranClassZoomSepNov2026';
  const monthRanges = {
    '2026-09': ['2026-09-01', '2026-09-29'],
    '2026-10': ['2026-10-06', '2026-10-27'],
    '2026-11': ['2026-11-03', '2026-11-24'],
  };
  const range = monthRanges[doc.month];
  if (!range || doc.settings?.[marker]) return false;
  const id = 'quran-class-zoom-' + doc.month;
  if (!doc.events.some(event => event.id === id)) {
    doc.events.push(normalizeEvent({
      id,
      title: 'Quran Class',
      startDate: range[0],
      endDate: range[1],
      startTime: '18:45',
      allDay: false,
      location: 'Zoom',
      notes: 'Every Tuesday at 6:45 PM, September–November 2026. Local time: America/New_York. Zoom link and end time not provided.',
      color: '#003366',
      recurrenceType: 'weekly',
      recurrenceWeekdays: ['2'],
    }));
  }
  doc.settings ||= {};
  doc.settings[marker] = true;
  return true;
}

function empty(key){
  const [year,month]=key.split('-').map(Number);
  return createDocumentForView({year,month,docId:uuid()});
}
function seed(doc){
  if(doc.settings.approved)return false;
  const ta=addTahirAcademySchedule(doc);
  const quran=addQuranClassSchedule(doc);
  return ta || quran;
}
async function loadOrCreateDoc(year,month) {
  const key=monthIso(year,month);
  const saved=(await currentMonths()).get(key);
  const legacy=hosted?null:localStorage.getItem(LEGACY_STORAGE_KEY);
  const doc=saved || (legacy && !getMeta().migrationDone ?
    migrateLegacyState({legacyRaw:legacy,month:key,docId:uuid(),title:browserTabTitle(year,month)}) : empty(key));
  if(!doc.settings.approved&&(seed(doc)||!saved))await persistDocument(doc,saved?'local schedule':'initial');
  return doc;
}
let navId=0;
async function go(key){
  api.exitDesk?.();
  const id=++navId;
  const [year,month]=key.split('-').map(Number);
  try{
    await flushed();
    const next=await loadOrCreateDoc(year,month);
    if(id!==navId)return;
    appState.lastChanged='';appState.doc=next;
    appState.view={year,month};
    appState.activeDate=null; appState.editingCell=null;
    el('sidePanel').classList.add('d-none');
    el('undoBanner').hidden=true;
    if(!Array.from(el('monthYearSelect').options).some(o=>o.value===key))el('monthYearSelect').add(new Option(browserTabTitle(year,month),key));
    saveActiveMonth(key);
    remember();applyThemeSettings();api.syncControls();rerender();
  }catch(err){el('monthYearSelect').value=appState.doc.month;flash('Could not open month. Check your save status and retry.','danger');console.error(err)}
}

function snapshot(doc,filter=appState.filter){
  const body=el('calendarBody'),original=Array.from(body.childNodes);
  const strips=body.parentElement.querySelector('.stripList13');strips?.remove();const key=body.parentElement.querySelector('.programKey');key?.remove();
  const style=body.style.cssText, header=el('weekdayHeader').style.cssText;
  const wrapper=el('sheetPreviewWrapper'),hidden=wrapper.hidden;
  const warning=el('calendarFitWarning'),message=warning.textContent;
  wrapper.hidden=false;
  el('calendarSheet').classList.add('sizing');
  const [year,month]=doc.month.split('-').map(Number); const state={...appState,view:{year,month},doc,filter,rows:makeSchedule(doc,filter),editingCell:null,activeDate:null};
  try{
    renderCalendar({state,audienceColors:mergedAudienceColors()});
    applyCalendarAutoFit();
    const sheet=el('calendarSheet').cloneNode(true);
    sheet.querySelector('#calendarTitle').textContent=doc.title;sheet.querySelector('#sourceLine').classList.add('stamp');
    sheet.querySelectorAll('.no-print, input, .date-action-btn').forEach(n=>n.remove());
    sheet.querySelectorAll('[id]').forEach(n=>n.removeAttribute('id'));
    sheet.removeAttribute('id');
    sheet.classList.remove('sizing');
    sheet.classList.add('copy');api.brandSheet?.(sheet);
    const filterLabel=sheet.querySelector('.legend span:last-child');
    if(filterLabel)filterLabel.textContent=filter==='All'?'':filter;
    sheet.inert=true;
    return sheet;
  }finally{
    el('calendarSheet').classList.remove('sizing');
    body.parentElement.querySelector('.stripList13')?.remove();if(strips)el('weekdayHeader').before(strips);body.parentElement.querySelector('.programKey')?.remove();if(key)body.after(key);
    wrapper.hidden=hidden;body.replaceChildren(...original);body.style.cssText=style;
    el('weekdayHeader').style.cssText=header;
    setCalendarFitWarning(message);
  }
}
const api={
  go,empty,seed,snapshot,draw:rerender,copy:copyText,
  add:date=>openEventModal({startDate:date,endDate:date}),
  note:date=>openCellEditor({state:appState,date}),
  draft:openEventModal,
  applyAppearance(){applyThemeSettings();api.syncControls()},
  hiddenCount:()=>hiddenItemEntries().length,
  markHidden:ensureHiddenDate,
  editNotes:e=>(e?.notes||'').split('\n').filter(line=>!e.source||line!==e.timeLabel&&!line.startsWith('Venue:')).join('\n'),
  original(it,scope){
    if(it.event.league)return {...it.event,id:'',info:{...it.event.info,origin:it.seriesKey},builtinOverride:{sourceType:'sports',hideKey:it.occurrenceKey,hideType:'personal',message:'Your edit replaces the game in this month only.'}};
    const draft=usaJamaatOverrideDraft({...it,scope});
    if(scope==='single' && it.program){
      const d=singleDay(it.event,it.occurrenceDate);
      Object.assign(draft,{title:d.title,startTime:d.startTime,endTime:d.endTime,location:d.location,visibility:d.visibility,allDay:d.allDay});
      if(d.info?.program?.single)draft.info.program=d.info.program;else delete draft.info.program;
      if(d.info?.cancelled)draft.info.cancelled=true;
    }
    return draft;
  },
  edit(it,scope){
    if(it.isUsaJamaat||it.event.league)return openBuiltinOverrideEditor(api.original(it,scope));
    openEventModal({eventId:it.sourceEventId,occurrenceDate:it.occurrenceDate,scope});
  },
  copyDrop(it,target,scope,mapped){
    const source=mapped||(it.isUsaJamaat||it.event.league?api.original(it,scope):it.event);
    const src=scope==='all'?source:singleDay(source,it.occurrenceDate);
    const shift=getSpanDays(it.occurrenceDate,target)-1;
    const whole=scope==='all';
    const startDate=whole?shiftIsoDate(src.startDate,shift):target;
    const endDate=whole?shiftIsoDate(src.endDate,shift):target;
    const copy=normalizeEvent({...src,info:inherited(src.info),id:uuid(),startDate,endDate,
      title:!whole && src.labels?.[it.dayNumber-1] || src.title,
      notes:api.editNotes(src),timePending:it.when==='Time to be announced',
      recurrenceType:whole?src.recurrenceType:'none',
      recurrenceWeekdays:whole?(src.recurrenceWeekdays||[]).map(day=>String(((+day+shift)%7+7)%7)):[],
      labels:whole?src.labels:{},updatedAt:new Date().toISOString()});
    appState.doc.events.push(copy);
    appState.actionDate=target;api.save('event-duplicate');
    api.notice('Duplicated · '+copy.title+' · '+formatMonthDate(target));
  },
  reschedule(it,target,scope){
    const day=it.occurrenceDate;
    if(!it.isUsaJamaat&&!it.event.league)return moveEvent(it.sourceEventId,target,day,scope);
    const draft=api.original(it,scope);
    const offset=getSpanDays(day,target)-1;
    const startDate=shiftIsoDate(draft.startDate,offset),endDate=shiftIsoDate(draft.endDate,offset);
    if(isOutsideVisibleMonth(startDate)||isOutsideVisibleMonth(endDate)){
      flash('That range extends beyond this month. Edit its dates instead.', 'warning');return;
    }
    const {hideKey,hideType}=draft.builtinOverride;
    ensureHiddenDate(hideType,hideKey);
    appState.doc.events.push(normalizeEvent({...draft,id:uuid(),startDate,endDate}));
    appState.actionDate=target;
    api.save('event-move');
  },
  segment14:eventSegment,remove:(it,scope)=>deleteUserEvent(it.sourceEventId,it.occurrenceDate,scope),
  hide(it,series){
    appState.actionDate=it.occurrenceDate;
    const target=it.isUsaJamaat?(series?'usaJamaatSeries':'usaJamaatOccurrences'):'personal';
    ensureHiddenDate(target,series?it.seriesKey:it.occurrenceKey);
    api.save((it.isUsaJamaat?'usa-jamaat':'personal')+(series?'-hide-series':'-hide'));
    api.notice('Hidden · '+it.event.title+' · '+(series?'This month':formatMonthDate(it.occurrenceDate)));
  },
  save(reason){schedulePersist(appState.doc,reason,setLastSaved);rerender()},
  async replace(source,reason){
    if(!api.editable())return;
    const doc=structuredClone(source);
    // Restoring an older draft does not roll back the last distributed edition.
    if(doc.month===appState.doc.month&&appState.doc.settings.shared)
      doc.settings.shared=structuredClone(appState.doc.settings.shared);
    doc.docId=uuid();
    try{
      await flushed();
      await persistDocument(doc,reason);
      close();await go(doc.month);
      flash('Saved as a new copy. Previous versions are available in Settings.');
    }catch(err){flash('Could not save the new copy. Check available storage.','danger')}
  },
};

function bindMainUI() {
  const dateColorPicker = document.getElementById('dateColorPicker');
  const contextCellImageInput = document.getElementById('contextCellImageInput');
  const imageTrashDropzone = document.getElementById('imageTrashDropzone');
  document.querySelectorAll('#weekdayCheckboxes input').forEach((checkbox) => {
    checkbox.addEventListener('change', syncRecurrenceTypeFromWeekdays);
  });
  document.getElementById('clearRecurringWeekdays').addEventListener('click', () => {
    document.querySelectorAll('#weekdayCheckboxes input').forEach((checkbox) => { checkbox.checked = false; });
    syncRecurrenceTypeFromWeekdays();
  });

  document.getElementById('eventForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    syncRecurrenceTypeFromWeekdays();
    const { start, end } = monthBoundsIso();
    const startDate = document.getElementById('startDate').value;
    const endDate = document.getElementById('endDate').value;
    const invalid=msg=>{el('eventValidation').textContent=msg;el('eventValidation').classList.remove('d-none')};
    if(!el('title').value.trim())return invalid('Enter an event title.');
    if(!startDate||!endDate||endDate<startDate||endDate<start||startDate>end||Date.parse(endDate)-Date.parse(startDate)>3660*86400000)
      return invalid('Choose dates in order that overlap the open month, up to 10 years.');
    if(el('endTime').value && (!el('startTime').value || (startDate===endDate&&el('endTime').value<=el('startTime').value)))
      return invalid('Enter a start time and a later end time.');
    const editScopeMode = document.getElementById('editScopeMode').value;
    const sourceEventId = document.getElementById('editSourceEventId').value;
    const occurrenceDate = document.getElementById('editOccurrenceDate').value;
    const builtinOverride = builtinEditState();
    const isBuiltinOverride = Boolean(builtinOverride.sourceType && builtinOverride.hideType && builtinOverride.hideKey);
    const original=appState.doc.events.find(e=>e.id===el('eventId').value);
    if(!api.editable())return;
    const {program,labels,error}=api.readProgram();
    if(error)return invalid(error);
    if(program?.timing==='daily'&&el('endTime').value&&el('endTime').value<=el('startTime').value)return invalid('For overnight hours select Continuous timing.');
    const info=api.readExtras();try{api.extra16(info)}catch(err){return invalid(err.message)}
    if(program){info.program=program;if(program.resetPaint){delete info.paint;delete program.resetPaint}}
    else delete info.program;
    const payload = normalizeEvent({
      info,
      labels:labels??(original?.title===el('title').value.trim()?original.labels:{}),
      id: document.getElementById('eventId').value || uuid(),
      title: document.getElementById('title').value.trim(),
      startDate: document.getElementById('startDate').value,
      endDate: document.getElementById('endDate').value,
      startTime: document.getElementById('startTime').value,
      allDay: !el('startTime').value,
      timePending: !el('startTime').value && el('timing').value==='pending',
      endTime:el('endTime').value,
      visibility:el('eventVisibility').value,
      location: document.getElementById('location').value.trim(),
      audience: document.getElementById('audience').value,
      notes: document.getElementById('notes').value.trim(),
      color: document.getElementById('eventColor').value || null,
      recurrenceType: document.getElementById('recurrenceType').value,
      recurrenceWeekdays: Array.from(document.querySelectorAll('#weekdayCheckboxes input:checked')).map((cb) => cb.value),
    });
    if(payload.recurrenceType==='weekly'){
      const startDay=new Date(payload.startDate+'T00:00Z').getUTCDay();
      if(!payload.recurrenceWeekdays.some(d=>(Number(d)-startDay+7)%7<getSpanDays(payload.startDate,payload.endDate)))
        return invalid('Select a weekday inside this date range or extend the end date.');
    }
    if(editScopeMode==='future'){
      const earlier=appState.doc.events.find(e=>e.id===sourceEventId);
      if(!earlier||payload.startDate<occurrenceDate)return invalid('Choose a start on or after the selected date.');
      if(earlier.startDate>=occurrenceDate)Object.assign(earlier,payload,{id:earlier.id});
      else {
        earlier.endDate=shiftIsoDate(occurrenceDate,-1);
        appState.doc.events.push({...payload,id:uuid()});
      }
    } else if (editScopeMode === 'single' && sourceEventId && occurrenceDate) {
      const sourceEvent = appState.doc.events.find((item) => item.id === sourceEventId);
      if (!sourceEvent || !eventOccursOnDate(sourceEvent, occurrenceDate)) {
        flash('The selected event date could not be edited.', 'danger');
        return;
      }

      if (!deleteSingleEventOccurrence(sourceEvent, occurrenceDate)) {
        flash('The selected event date could not be edited.', 'danger');
        return;
      }
      appState.doc.events.push({ ...payload, id: uuid() });
    } else {

      if (isBuiltinOverride) {
        ensureHiddenDate(builtinOverride.hideType, builtinOverride.hideKey);
        appState.doc.events.push({ ...payload, id: uuid() });
      } else {
        const idx = appState.doc.events.findIndex((e) => e.id === payload.id);
        if (idx >= 0) {if(!rebind16(original,payload,appState.doc))return;api.shiftLinked(original,payload);appState.doc.events[idx] = payload;}
        else appState.doc.events.push(payload);
      }
    }
    const trayId=el('eventForm').dataset.park;
    if(trayId)appState.doc.unscheduled=appState.doc.unscheduled.filter(e=>e.id!==trayId);
    schedulePersist(appState.doc, isBuiltinOverride ? 'event-builtin-override' : 'event', setLastSaved);
    resetEventScopeState();
    const more=event.submitter===el('saveMore')||el('eventForm').dataset.again==='yes';
    el('eventForm').dataset.saved='true';
    eventModal.hide();
    rerender();
    if(more)queueMicrotask(()=>openEventModal({startDate:payload.startDate,endDate:payload.startDate,location:el('sameVenue').checked?payload.location:'',visibility:payload.visibility}));
    if(!Object.values(appState.rows).flat().some(it=>it.event.id===payload.id)&&appState.filter!=='All'&&!isBuiltinOverride&&editScopeMode!=='single')
      flash('Event saved outside the current audience. Select All audiences to see it.', 'warning');
  });

  document.getElementById('deleteEventBtn').addEventListener('click', () => {
    const id = document.getElementById('eventId').value;
    const occurrenceDate = document.getElementById('deleteEventBtn').dataset.occurrenceDate || document.getElementById('startDate').value;
    if (deleteUserEvent(id, occurrenceDate,el('deleteEventBtn').dataset.scope)) eventModal.hide();
  });
  document.getElementById('eventModal').addEventListener('hidden.bs.modal', () => {
    resetEventScopeState();
  });

  document.getElementById('holidaysToggle').addEventListener('change', (e) => {
    appState.doc.settings.showUSHolidays = e.target.checked;
    schedulePersist(appState.doc, 'settings', setLastSaved);
    rerender();
  });
  document.getElementById('usaJamaatToggle').addEventListener('change', (e) => {
    appState.doc.settings.showUsaJamaat = e.target.checked;
    schedulePersist(appState.doc, 'settings', setLastSaved);
    rerender();
  });
  document.getElementById('islamicToggle').addEventListener('change', (e) => {
    appState.doc.settings.showIslamicDates = e.target.checked;
    schedulePersist(appState.doc, 'settings', setLastSaved);
    rerender();
  });

  document.getElementById('calendarTitle').addEventListener('click', () => {
    document.getElementById('calendarTitle').classList.add('d-none');
    document.getElementById('calendarTitleInput').classList.remove('d-none');
    document.getElementById('calendarTitleInput').focus();
  });
  document.getElementById('calendarTitleInput').addEventListener('blur', () => {
    const val = document.getElementById('calendarTitleInput').value.trim() || `${MONTH_NAMES[appState.view.month - 1]} ${appState.view.year}`;
    if(!hosted)localStorage.setItem(titleStorageKey(appState.view.year, appState.view.month), val);
    appState.doc.title = val;
    schedulePersist(appState.doc, 'title', setLastSaved);
    document.getElementById('calendarTitleInput').classList.add('d-none');
    document.getElementById('calendarTitle').classList.remove('d-none');
    rerender();
  });

  bindSidePanel({
    onSaveCell: () => {
      if (!appState.activeDate) return;

      saveCellFromPanel({ state: appState });
      el('sidePanel').classList.add('d-none');
      schedulePersist(appState.doc, 'cell-note', setLastSaved);
      rerender();
    },
    onAddImage: async (files) => {
      if (!appState.activeDate || !files.length) return;
      await addImageToCell({ state: appState, date: appState.activeDate, file: files[0] });
      schedulePersist(appState.doc, 'attachment', setLastSaved);
      rerender();
    },
  });

  document.getElementById('cellBgColor').addEventListener('input', (e) => {
    if (!appState.activeDate) return;
    const textColor = document.getElementById('cellTextColor').value;
    setCellColor(appState.doc, appState.activeDate, e.target.value, textColor);
    schedulePersist(appState.doc, 'cell-color', setLastSaved);
    rerender();
  });
  document.getElementById('cellTextColor').addEventListener('input', (e) => {
    if (!appState.activeDate) return;
    const activeCell = appState.doc.cells[appState.activeDate];
    if (!activeCell) return;
    activeCell.textColor = e.target.value || null;
    schedulePersist(appState.doc, 'cell-text-color', setLastSaved);
    rerender();
  });
  document.getElementById('clearCellColorBtn').addEventListener('click', () => {
    if (!appState.activeDate) return;
    setCellColor(appState.doc, appState.activeDate, null);
    schedulePersist(appState.doc, 'cell-color-clear', setLastSaved);
    rerender();
  });
  contextCellImageInput.addEventListener('change', async (event) => {
    const file = event.target.files?.[0];
    if (!file || !activeDateContext) return;
    try {
      appState.activeDate = activeDateContext;
      if (appState.editingCell === activeDateContext) pendingCellEditorFocus = true;
      await addImageToCell({ state: appState, date: activeDateContext, file });
      schedulePersist(appState.doc, 'attachment', setLastSaved);
      rerender();
    } catch (error) {
      flash(error.message, 'danger');
    } finally {
      event.target.value = '';
    }
  });
  imageTrashDropzone.addEventListener('dragover', (event) => {
    if (!activeDraggedCellImage) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    toggleImageTrash(true, true);
  });
  imageTrashDropzone.addEventListener('dragleave', () => {
    if (!activeDraggedCellImage) return;
    toggleImageTrash(true, false);
  });
  imageTrashDropzone.addEventListener('drop', async (event) => {
    const parsed = parseDragPayload(event.dataTransfer?.getData('text/plain'));
    if (!parsed?.attachmentId || !parsed?.sourceDate) return;
    event.preventDefault();
    toggleImageTrash(false);
    activeDraggedCellImage = null;
    await removeImageFromCell({ state: appState, date: parsed.sourceDate, attachmentId: parsed.attachmentId });
    schedulePersist(appState.doc, 'attachment-remove', setLastSaved);
    rerender();
  });

  document.getElementById('exportJsonBtn').addEventListener('click', () => exportDocumentJson(appState.doc));
  document.getElementById('restoreHiddenItemsBtn').addEventListener('click', restoreAllHiddenItems);
  document.getElementById('restoreAllHiddenItemsBtn').addEventListener('click', restoreAllHiddenItems);
  document.getElementById('hiddenItemsModal').addEventListener('show.bs.modal', () => {
    renderHiddenItemsUI();
  });
  document.getElementById('addUnscheduledBtn').addEventListener('click', () => {
    const title = document.getElementById('unscheduledTitleInput').value.trim();
    if (!title) return;
    appState.doc.unscheduled.push({ id: uuid(), title, plainText: '', richTextHtml: '', contentType: 'plain', backgroundColor: null, textColor: null, attachments: [], visibility: 'private', updatedAt: new Date().toISOString() });
    document.getElementById('unscheduledTitleInput').value = '';
    schedulePersist(appState.doc, 'unscheduled-add', setLastSaved);
    rerender();
  });

  document.getElementById('contextAddEvent').addEventListener('click', () => {
    hideMenus();
    if (!activeDateContext) return;
    openEventModal({ startDate: activeDateContext, endDate: activeDateContext });
  });
  document.getElementById('contextAddCellImage').addEventListener('click', () => {
    hideMenus();
    if (!activeDateContext) return;
    contextCellImageInput.click();
  });
  document.getElementById('contextRemoveCellImages').addEventListener('click', async () => {
    hideMenus();
    if (!activeDateContext) return;
    const activeCell = appState.doc.cells[activeDateContext];
    if (!activeCell?.attachments?.length) return;
    const confirmed = window.confirm(activeCell.attachments.length > 1 ? 'Remove all images from this box?' : 'Remove this box image?');
    if (!confirmed) return;
    if (appState.editingCell === activeDateContext) pendingCellEditorFocus = true;
    await clearImagesFromCell({ state: appState, date: activeDateContext });
    schedulePersist(appState.doc, 'attachment-remove-all', setLastSaved);
    rerender();
  });
  document.getElementById('contextChangeColor').addEventListener('click', () => {
    hideMenus();
    if (!activeDateContext) return;
    const activeCell = appState.doc.cells[activeDateContext];
    dateColorPicker.value = activeCell?.backgroundColor || '#fef3c7';
    dateColorPicker.click();
  });
  document.getElementById('contextClearColor').addEventListener('click', () => {
    hideMenus();
    if (!activeDateContext) return;
    setCellColor(appState.doc, activeDateContext, null);
    schedulePersist(appState.doc, 'cell-color-clear', setLastSaved);
    rerender();
  });
  dateColorPicker.addEventListener('input', (event) => {
    if (!activeDateContext) return;
    setCellColor(appState.doc, activeDateContext, event.target.value);
    schedulePersist(appState.doc, 'cell-color', setLastSaved);
    rerender();
  });
  document.getElementById('contextToggleHoliday').addEventListener('click', () => {
    hideMenus();
    if (!activeDateContext) return;
    toggleHiddenDate('holidays', activeDateContext);
    schedulePersist(appState.doc, 'settings', setLastSaved);
    rerender();
  });
  document.getElementById('contextToggleIslamic').addEventListener('click', () => {
    hideMenus();
    if (!activeDateContext) return;
    toggleHiddenDate('islamic', activeDateContext);
    schedulePersist(appState.doc, 'settings', setLastSaved);
    rerender();
  });
  document.getElementById('contextModifyHoliday').addEventListener('click', () => {
    hideMenus();
    if (!activeDateContext) return;
    openBuiltinOverrideEditor(holidayOverrideDraft(activeDateContext));
  });
  document.getElementById('contextModifyIslamic').addEventListener('click', () => {
    hideMenus();
    if (!activeDateContext) return;
    openBuiltinOverrideEditor(islamicOverrideDraft(activeDateContext));
  });
  document.addEventListener('click', (event) => {
    if (!event.target.closest('.context-menu')) hideMenus();
    if (appState.editingCell && !event.target.closest('.outside-month-editor-shell')) {
      appState.editingCell = null;
      rerender();
    }
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      hideMenus();
      if (appState.editingCell) {
        appState.editingCell = null;
        rerender();
      }
    }
  });
  document.querySelectorAll('.context-menu').forEach((menu) => {
    menu.addEventListener('contextmenu', (event) => event.preventDefault());
    menu.addEventListener('click', (event) => event.stopPropagation());
  });
  window.addEventListener('resize', scheduleCalendarAutoFit, { passive: true });
  window.addEventListener('load', scheduleCalendarAutoFit);
  renderUnscheduled();
}

export async function initStaticApp() {
  if(hosted && !await startCloud(appState,api,originalMonths,flushed))return;
  fillSelects();
  const savedMonth = getActiveMonth();
  const defaults = firstVisibleMonth(new Date(today()+'T12:00:00Z'));
  appState.view = savedMonth && /^\d{4}-\d{2}$/.test(savedMonth)
    ? { year: Number(savedMonth.slice(0, 4)), month: Number(savedMonth.slice(5, 7)) }
    : defaults;

  appState.doc = await loadOrCreateDoc(appState.view.year, appState.view.month);
  appState.doc.settings.theme = { ...defaultThemeSettings, ...(appState.doc.settings.theme || {}) };
  applyThemeSettings();
  eventModal = new bootstrap.Modal(document.getElementById('eventModal'),{backdrop:'static'});
  setup(api);
  remember();
  bindMainUI();
  bindThemeControls();
  setLastSaved(getMeta().lastSavedAt || null);
  rerender();
}
