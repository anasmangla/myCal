import {expandDay} from './program.js';
import { checks, parseLine, ordered } from './planning.js';
import { makeSchedule } from './schedule.js';

export function minutes(t) {
  return t ? Number(t.slice(0, 2)) * 60 + Number(t.slice(-2)) : null;
}
export function adjustTime(time, delta) {
  if (!time) return '';
  const total = minutes(time) + Number(delta);
  if (!Number.isInteger(total) || total < 0 || total >= 1440) return null;
  return [Math.floor(total / 60), total % 60].map((n) => String(n).padStart(2, '0')).join(':');
}
export function quickDraft(day, text, venues) {
  const match = text.match(/\s+@([^@]+)$/),
    part = match ? text.slice(0, match.index) : text;
  const row = parseLine(day + ' ' + part.trim(), day.slice(0, 7));
  if (!part.trim() || row.invalid || !row.title || /^\d{1,2}(:\d\d)?\s*(am|pm)$/i.test(part.trim()))
    return null;
  const hint = match?.[1].trim() || '',
    matches = hint ? venues.filter((v) => v.name.toLowerCase().includes(hint.toLowerCase())) : [];
  const place = matches.length === 1 ? matches[0] : null;
  return {
    startDate: day,
    endDate: day,
    startTime: row.time,
    title: row.title,
    location: place?.name || hint,
    timePending: !row.time,
    info: { room: place?.room || '' },
  };
}
export const entryStamp = (e) =>
  e
    ? [
        e.title,
        e.startDate,
        e.endDate,
        e.startTime,
        e.endTime,
        e.location,
        e.audience,
        e.category,
        e.visibility,
        e.recurrenceType,
        e.recurrenceWeekdays,
        e.info?.room,
        e.info?.before,
        e.info?.after,
        ...(e.info?.program?[e.info.program.days]:[]),
      ]
    : [];
export function openIssues(doc, config) {
  const saved = doc.settings.acceptedChecks || {};
  return checks(doc, config)
    .map((issue) => {
      const { it, reason, other, parked } = issue;
      const key = [it?.occurrenceKey || parked?.id, reason, other?.occurrenceKey].join('|');
      const stamp = JSON.stringify([
        entryStamp(it?.event),
        entryStamp(other?.event),
        config.before,
        config.after,
        config.travel,
      ]);
      const group =
        parked || [it, other].some((x) => x?.session?.private || x?.event.visibility === 'private')
          ? 'Private reminders'
          : /overlap|duplicate/i.test(reason)
            ? 'Conflicts'
            : 'Decisions';
      return { ...issue, key, stamp, group };
    })
    .filter((x) => saved[x.key]?.stamp !== x.stamp);
}
export function visibilityReport(doc, filter) {
  const full = structuredClone(doc),
    out = { Included: [], Private: [], Hidden: [], Filtered: [] };
  full.settings.hiddenMeta = {};
  full.settings.showUsaJamaat = true;
  const visible = new Set(ordered(makeSchedule(doc)).map((i) => i.occurrenceKey));
  const chosen = new Set(ordered(makeSchedule(doc, filter)).map((i) => i.occurrenceKey));
  for (const row of ordered(makeSchedule(full)).flatMap(expandDay)) {
    const group =
      row.session?.private || row.event.visibility === 'private'
        ? 'Private'
        : !visible.has(row.occurrenceKey)
          ? 'Hidden'
          : !chosen.has(row.occurrenceKey)
            ? 'Filtered'
            : 'Included';
    out[group].push(row);
  }
  return out;
}
export function shiftClashes(rows, item, target, config) {
  const start = minutes(item.session?.startTime || item.event?.startTime);
  if (start === null) return [];
  const end = minutes(item.session?.endTime ?? item.event.endTime) ?? start + 60;
  return (rows[target] || []).filter((it) => {
    if (it.seriesKey === item.seriesKey || it.cancelled || !(it.session?.startTime||it.event.startTime)) return false;
    const from = minutes(it.session?.startTime||it.event.startTime),
      until = minutes(it.session?.endTime ?? it.event.endTime) ?? from + 60;
    const before = (e) => Number(e.info?.before ?? config.before ?? 0),
      after = (e) => Number(e.info?.after ?? config.after ?? 0);
    return (
      start - before(item.event) < until + after(it.event) &&
      from - before(it.event) < end + after(item.event)
    );
  });
}
