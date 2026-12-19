import {expandDay} from './program.js';
import { shift, endOfMonth, shortDate, makeSchedule } from './schedule.js';
export const ordered = (rows) =>
  Object.keys(rows)
    .sort()
    .flatMap((k) =>
      rows[k].slice().sort((a, b) => (a.session?.startTime || a.event.startTime || '').localeCompare(b.session?.startTime || b.event.startTime || '')),
    );
export const series = (rows) =>
  [
    ...new Map(
      ordered(rows)
        .reverse()
        .map((it) => [it.seriesKey, it]),
    ).values(),
  ].reverse();
export const adjacent = (month, n) =>
  new Date(Date.UTC(+month.slice(0, 4), +month.slice(5) - 1 + n, 1)).toISOString().slice(0, 7);
export const validDay = (d) =>
  typeof d === 'string' &&
  /^[12]\d{3}-\d\d-\d\d$/.test(d) &&
  Number.isFinite(Date.parse(d)) &&
  shift(d, 0) === d;
export const dayDelta = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
export function weekdayDates(start, weekday, positions, count = 6) {
  if (!positions.length || !validDay(start)) return [];
  const result = [];
  for (let d = start, i = 0; i < 800 && result.length < count; i++, d = shift(d, 1)) {
    if (new Date(d + 'T00:00Z').getUTCDay() !== weekday) continue;
    const rank = Math.ceil(Number(d.slice(-2)) / 7);
    if (positions.includes(rank) || (positions.includes(-1) && shift(d, 7).slice(0, 7) !== d.slice(0, 7)))
      result.push(d);
  }
  return result;
}
export function parseLine(line, month) {
  const raw = line.trim();
  const match = raw.match(
    /^(?:(\d{4}-\d\d-\d\d)|(\d{1,2})[\/-](\d{1,2})(?:[\/-](\d{4}))?|([A-Za-z]+)\s+(\d{1,2})(?:,\s*(\d{4}))?)(?:\s*[,|\t]\s*|\s+)(.+)$/,
  );
  if (!match) return { day: '', title: raw, invalid: true };
  const [, iso, m, d, y, name, num, year, rest] = match;
  const index = name
    ? 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ').indexOf(name.toLowerCase().slice(0, 3)) + 1
    : m;
  const pad = (n) => String(n).padStart(2, '0');
  const day = iso || [year || y || month.slice(0, 4), pad(index), pad(num || d)].join('-');
  let title = rest.trim(),
    time = '',
    invalid = !validDay(day);
  const t = title.match(/^(\d{1,2})(?::(\d\d))?\s*(am|pm)?(?:\s*[,|–-]\s*|\s+)(.*)$/i);
  if (t && (t[2] || t[3])) {
    let hour = +t[1];
    if (hour > 23 || +t[2] > 59 || (t[3] && (hour < 1 || hour > 12))) invalid = true;
    else {
      if (t[3]) hour = (hour % 12) + (/p/i.test(t[3]) ? 12 : 0);
      time = pad(hour) + ':' + (t[2] || '00');
      title = t[4].trim();
    }
  } else if (/^\d+[:\d]*\s*(am|pm|:)/i.test(title)) invalid = true;
  return { day, time, title, invalid: invalid || !title };
}
const minutes = (s) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));
const clean = (s) =>
  String(s || '')
    .toLowerCase()
    .replace(/[^a-z0-9\u0600-\u06ff]+/g, '');
function venue(s) {
  const v = clean(s);
  return /baitulmaje+?d|baitulmajid/.test(v) ? 'majeed' : /masjidmahdi|mahdimosque/.test(v) ? 'mahdi' : v;
}
export function checks(doc, config = {}) {
  const results = [],
    rows = makeSchedule(doc),
    once = new Set();
  const add = (reason, it, other = null) => {
    const k = it.seriesKey + '|' + reason;
    if (!other && once.has(k)) return;
    once.add(k);
    results.push({ reason, it, other, day: it.occurrenceDate });
  };
  for (const [day, items] of Object.entries(rows)) {
    const busy = [],
      seen = new Map();
    for (const it of items.flatMap(expandDay)) {
      const e = it.session ? {...it.event,...it.session} : it.event;
      if (it.cancelled) continue;
      const k = clean(e.title) + '|' + (e.startTime || '');
      if (seen.has(k)) add('Possible duplicate', it, seen.get(k));
      seen.set(k, it);
      if (
        !e.location?.trim() &&
        !e.federalHoliday &&
        !/no classes|no national|holiday|begins|ends|daylight saving/i.test(e.title)
      )
        add('Missing venue', it);
      if (it.when === 'Time to be announced') add('Missing time', it);
      if (it.isTentative || it.review) add('Confirm date', it);
      if (!e.startTime || !e.location) continue;
      const start = minutes(e.startTime),
        end = e.endTime && minutes(e.endTime) > start ? minutes(e.endTime) : start + 60;
      const place = venue(e.location),
        room = clean(e.info?.room);
      busy.push({
        it,
        start,
        end,
        place,
        room,
        from: start - (e.info?.before ?? config.before ?? 0),
        until: end + Number(e.info?.after ?? config.after ?? 0),
      });
    }
    busy.sort((a, b) => a.start - b.start);
    for (let i = 0; i < busy.length; i++)
      for (let j = i + 1; j < busy.length; j++) {
        const a = busy[i],
          b = busy[j];
        if (
          a.place === b.place &&
          a.place &&
          a.room === b.room &&
          !/zoom|webinar|virtual|online/.test(a.place) &&
          a.until > b.from &&
          b.until > a.from
        )
          add('Room overlap' + (a.room ? ' · ' + a.it.event.info.room : ''), a.it, b.it);
        if (
          i + 1 === j &&
          [a.place, b.place].sort().join(' ') === 'mahdi majeed' &&
          b.from - a.until < (config.travel ?? 30)
        )
          add('Travel · ' + Math.max(0, b.from - a.until) + ' min available', a.it, b.it);
      }
  }
  for (const parked of doc.unscheduled || []) results.push({ reason: 'Needs a date', parked });
  return results;
}
export function publicList(doc, filter) {
  const out = [];
  for (const it of ordered(makeSchedule({...doc,community:true}, filter)).flatMap(expandDay)) {
    const e = it.event;
    if (e.visibility === 'private') continue;
    out.push({
      key: (e.info?.origin || it.seriesKey)+(it.sessionId?'~'+it.sessionId:''),
      day: it.occurrenceDate,
      title: it.session?.title || e.title,
      when: it.when,
      place: it.session?.location || e.location || '',
      cancelled: !!it.cancelled,
    });
  }
  return out;
}
export const describe = (r) =>
  [shortDate(r.day), r.cancelled ? 'Cancelled' : '', r.title, r.when, r.place].filter(Boolean).join(' · ');
export function changesSince(past, now) {
  const remaining = now.slice(),
    diff = [];
  for (const a of past) {
    let i = remaining.findIndex((b) => b.key === a.key && b.day === a.day);
    if (i < 0 && now.some((b) => b.key === a.key && b.day !== a.day))
      i = remaining.findIndex(
        (b) => b.key === a.key && !past.some((p) => p.key === b.key && p.day === b.day),
      );
    const b = i < 0 ? null : remaining.splice(i, 1)[0];
    if (!b) diff.push({ kind: 'Removed', a });
    else if (describe(a) !== describe(b))
      diff.push({
        kind:
          b.cancelled && !a.cancelled
            ? 'Cancelled'
            : a.day !== b.day || a.when !== b.when
              ? 'Rescheduled'
              : 'Updated',
        a,
        b,
      });
  }
  return [...diff, ...remaining.map((b) => ({ kind: 'Added', b }))];
}
export const nationalFields = (e) =>
  Object.fromEntries(
    ['title', 'startDate', 'endDate', 'startTime', 'endTime', 'location', 'audience'].map((k) => [
      k,
      String(e?.[k] || ''),
    ]),
  );
export function inherited(info = {}) {
  const { lastImport15,holds14,importKey,list14,origin, national, base, parent, cancelled, log, grouped,...copy } = info;
  return structuredClone(copy);
}
export function rangeFits(e, month) {
  return e.startDate >= month + '-01' && e.endDate <= endOfMonth(month);
}
