// Day numbers are offsets from the first date. A move keeps the offsets, a trim keeps the dates.
export const themes = [
  ['lagoon', 'Lagoon', '#006858', '#e4f5ee', 'solid'],
  ['denim', 'Denim', '#214f88', '#eaf1fb', 'stripes'],
  ['plum', 'Plum', '#6d4187', '#f4ebfa', 'dots'],
  ['cedar', 'Cedar', '#805022', '#fcf0da', 'double'],
  ['berry', 'Berry', '#9a3156', '#fcecf1', 'stripes'],
  ['slate', 'Slate', '#354557', '#eef1f6', 'solid'],
];
export const patterns = ['solid', 'stripes', 'dots', 'double'];
export const layouts = ['banner', 'daily', 'key'];
export const isRange = (e) => !!(e?.startDate && e.endDate > e.startDate && e.recurrenceType !== 'weekly');
export const offsetOf = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
export function programFor(e) {
  const p = e.info?.program || {};
  const theme = themes.find((t) => t[0] === p.theme) || themes[e.source === 'usa-jamaat' ? 1 : 0];
  return {
    layout: layouts.includes(p.layout)
      ? p.layout
      : e.startTime || Object.keys(e.labels || {}).length
        ? 'daily'
        : 'banner',
    theme: theme[0],
    pattern: patterns.includes(p.pattern) ? p.pattern : 'solid',
    days: p.days && typeof p.days === 'object' ? p.days : {},
  };
}
export function sliceItems(days, first, last) {
  const result = {};
  for (const [key, row] of Object.entries(days || {})) {
    if (Number.isInteger(+key) && +key >= first && +key <= last) result[+key - first] = structuredClone(row);
  }
  return result;
}
export function sliceInfo(e, start, end) {
  const info = { ...e.info };
  if (info.program)
    info.program = {
      ...info.program,
      days: sliceItems(info.program.days, offsetOf(e.startDate, start), offsetOf(e.startDate, end)),
    };
  return info;
}
export function sessionFor(e, offset, community = false) {
  const r = programFor(e).days[offset] || {},
    hidden = community && r.private;
  const day = hidden ? {} : r;
  const startTime = day.start || e.startTime || '',
    endTime = day.end || (!day.start ? e.endTime : '') || '';
  const activity = hidden ? '' : String(day.activity || e.labels?.[offset] || '').trim();
  const location = day.venue || e.location || '';
  return {
    activity,
    startTime,
    endTime,
    location,
    private: !!day.private,
    hidden: !!hidden,
    cancelled: !!(day.cancelled || e.info?.cancelled),
    dayOff: !!day.cancelled,
    title: activity && activity !== e.title ? e.title + ' · ' + activity : e.title,
  };
}
export function singleDay(e, date) {
  if (!isRange(e)) return e;
  const s = sessionFor(e, offsetOf(e.startDate, date)),
    { program, ...info } = e.info || {};
  const detail = program?.days?.[offsetOf(e.startDate, date)];
  if (!detail) return { ...e, info };
  return {
    ...e,
    info: { ...info, cancelled: s.cancelled, short: '' },
    title: s.title,
    startTime: s.startTime,
    endTime: s.endTime,
    allDay: !s.startTime,
    location: s.location,
    visibility: s.private ? 'private' : e.visibility,
  };
}
export function planDay(it, offset, community, clock) {
  const e = it.event,
    p = programFor(e),
    s = sessionFor(e, offset, community);
  it.program = { layout: p.layout, theme: p.theme, pattern: p.pattern };
  it.session = s;
  it.cancelled = s.cancelled;
  it.location = s.location;
  it.when = clock({ ...e, ...s }, it.occurrenceDate);
  it.detail = [s.startTime ? it.when : '', s.activity, s.location].filter(Boolean).join(' · ');
  if (!it.detail && !s.hidden && p.layout === 'daily') it.detail = it.when;
  it.displayText = [s.startTime ? it.when : '', s.title, s.location].filter(Boolean).join(' · ');
  it.gridText = it.short || it.displayText;
}
export function numberKeys(rows) {
  const numbers = new Map();
  for (const date of Object.keys(rows).sort())
    for (const it of rows[date]) {
      if (it.program?.layout !== 'key') continue;
      if (!numbers.has(it.seriesKey)) numbers.set(it.seriesKey, numbers.size + 1);
      it.keyNumber = numbers.get(it.seriesKey);
    }
}
// Longest runs starting on the same date take the uppermost available track.
export function packWeek(runs) {
  const occupied = [];
  for (const run of runs.sort(
    (a, b) => a.col - b.col || b.last - a.last || a.item.seriesKey.localeCompare(b.item.seriesKey),
  )) {
    let lane = occupied.findIndex((last) => last < run.col);
    if (lane === -1) lane = occupied.length;
    occupied[lane] = run.last;
    run.lane = lane;
  }
  return runs;
}
