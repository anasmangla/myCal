import { validDay, parseLine } from './planning.js';
import { shift } from './schedule.js';
export function printOrder(doc, day, rows) {
  const rank = doc.settings.dayOrder?.[day] || [];
  const weight = (x) => (rank.includes(x.seriesKey) ? rank.indexOf(x.seriesKey) : Infinity);
  return rows.slice().sort((a, b) => weight(a) - weight(b));
}
export function rememberRemoval(doc, event) {
  const items = (doc.settings.removed14 ??= []);
  items.unshift({ at: new Date().toISOString(), event: structuredClone(event) });
  if (items.length > 150) items.length = 150;
}
export function conflictDate(day, holidays, blocked) {
  const reason = (d) => holidays.get(d) || blocked.get(d);
  if (!reason(day)) return;
  let next = day;
  for (let i = 0; i < 370; i++) {
    next = shift(next, 1);
    if (![0, 6].includes(new Date(next).getUTCDay()) && !reason(next))
      return { day, next, reason: reason(day) };
  }
  return { day, reason: reason(day) };
}
export function matchesRule(rule, k, d) {
  return (
    !!rule.key &&
    rule.key === k &&
    (!rule.start || rule.start <= d) &&
    (!rule.until || rule.until >= d) &&
    !rule.except?.includes(d)
  );
}
let currentRules = [];
export function configureRules(list) {
  currentRules = list || [];
}
export function rulesFor(doc) {
  return doc.settings.approved ? doc.settings.frozenRules || [] : currentRules;
}
export function excluded(doc, key, day) {
  return rulesFor(doc).some((r) => matchesRule(r, key, day));
}
export function scopeRule(key, name, day, mode, until, except) {
  const start = mode === 'year' ? day.slice(0, 4) + '-01-01' : day;
  const stop = mode === 'year' ? day.slice(0, 4) + '-12-31' : mode === 'day' ? day : until;
  if (
    !key?.trim() ||
    !validDay(day) ||
    (stop && (!validDay(stop) || stop < start)) ||
    except.some((x) => !validDay(x))
  )
    throw Error('Check the source ID, date range and exception dates.');
  return { key: key.trim(), name, start, until: stop, except };
}
export function importRows(raw, doc, source) {
  const lines = raw
      .split(/\r?\n/)
      .filter((r) => r.trim())
      .filter((r, i) => i || !/^(id|date|source id)\t/i.test(r)),
    seen = new Set();
  if (!lines.length) throw Error('Paste at least one row.');
  const matched = new Set();
  const rows = lines.map((line, i) => {
    let key = '',
      day,
      time = '',
      title,
      location;
    const cells = line.split('\t').map((x) => x.trim());
    if (cells.length >= 3) {
      if (!validDay(cells[0])) key = cells.shift() || '';
      [day, time, title, location] = cells;
      if (time) {
        const r = parseLine(day + ' ' + time + ' Event', doc.month);
        if (r.invalid || !r.time || r.title !== 'Event') throw Error('Check the time on row ' + (i + 1));
        time = r.time;
      }
    } else {
      const r = parseLine(line, doc.month);
      if (r.invalid) throw Error('Check row ' + (i + 1));
      ({ day, time, title } = r);
    }
    if (!validDay(day) || !day.startsWith(doc.month) || !title || title.length > 240 || cells.length > 4)
      throw Error('Check the date, title and columns on row ' + (i + 1) + ' for ' + doc.month);
    const id = key ? source + ' / ' + key : '',
      unique = id || day + ' ' + time + ' ' + title;
    if (seen.has(unique)) throw Error('Repeated source row ' + (i + 1) + ' · ' + unique);
    seen.add(unique);
    const same = doc.events.filter((e) => e.info?.list14 === source);
    const exact = id ? same.find((e) => e.info?.importKey === id) : null;
    const norm = (t) => t.toLowerCase().replace(/\s+/g, ' ').trim();
    const similar = doc.events.filter(
      (e) => norm(e.title) === norm(title) || (e.startDate === day && time && e.startTime === time),
    );
    const found = exact || (similar.length === 1 ? similar[0] : null);
    if (found) matched.add(found.id);
    return {
      id,
      source,
      day,
      title,
      time,
      location,
      found,
      similar,
      exact: !!exact,
      blocked: !!id && excluded(doc, id, day),
    };
  });
  return { rows, missing: doc.events.filter((e) => e.info?.list14 === source && !matched.has(e.id)) };
}
export function updatedFields(e, entry, keys) {
  const next = structuredClone(e);
  if (keys.includes('day')) {
    const delta = (Date.parse(entry.day) - Date.parse(e.startDate)) / 86400000;
    next.startDate = entry.day;
    next.endDate = shift(e.endDate, delta);
    if (next.recurrenceType === 'weekly')
      next.recurrenceWeekdays = next.recurrenceWeekdays.map((d) => String((((+d + delta) % 7) + 7) % 7));
  }
  if (keys.includes('title')) next.title = entry.title;
  if (keys.includes('location') && entry.location !== undefined) next.location = entry.location;
  if (keys.includes('time')) {
    next.startTime = entry.time;
    next.allDay = !entry.time;
    next.timePending = false;
    if (!entry.time) next.endTime = '';
    if (next.endTime && next.endTime <= next.startTime && next.info?.program?.timing !== 'continuous')
      throw Error('Check end time for ' + next.title + ' before moving the start.');
  }
  return next;
}
