import { clock, shift, endOfMonth, shortDate } from './schedule.js';
import { cellTime } from './month15.js';
import { minutes } from './timeline14.js';
import { validDay } from './planning.js';
import { MONTH_NAMES } from '../core/constants.js';
export function dates16(month) {
  const days = [];
  for (let d = month + '-01', last = endOfMonth(month); d <= last; d = shift(d, 1)) days.push(d);
  return days;
}
export function expected16(rows, month, rule) {
  return dates16(month)
    .filter((d) => new Date(d).getUTCDay() === +rule.weekday)
    .slice(0, +rule.count || 5)
    .map((day) => {
      const hits = (rows[day] || []).filter(
        (x) => x.event.title.trim().toLowerCase() === rule.title.toLowerCase() && !x.cancelled,
      );
      return { day, hits, status: hits.length ? 'Scheduled' : rule.decisions?.[day] || 'Missing' };
    });
}
export function message16(line, month) {
  const m = line
    .trim()
    .replace(/[.!]$/, '')
    .match(
      /^(move|reschedule|cancel|change)\s+(.+?)\s+(?:to|on)\s+(\d{4}-\d\d-\d\d|[a-z]+\s+\d{1,2})(?:\s+at\s+(\d{1,2}(?::\d\d)?\s*(?:am|pm)?(?:\s+E[DS]T)?))?(?:\s+(?:in|@)\s+(.+))?$/i,
    );
  if (!m)
    throw Error(
      'Use “Move Family Night to July 16 at 6 PM in Main hall” or “Cancel Family Night on July 16”.',
    );
  const [, verb, title, raw, hours, location] = m;
  let day = raw;
  if (!raw.includes('-')) {
    const [name, d] = raw.split(/\s+/);
    if (name.length < 3 || !MONTH_NAMES[+month.slice(-2) - 1].toLowerCase().startsWith(name.toLowerCase()))
      throw Error('Specify a date in this month.');
    day = month + '-' + d.padStart(2, '0');
  }
  if (!validDay(day) || !day.startsWith(month)) throw Error('Check the date and month.');
  return { title, day, time: hours ? cellTime(hours) : undefined, location, cancel: /cancel/i.test(verb) };
}
export function meetings16(e) {
  if (!e?.startDate || !e.endDate || e.endDate < e.startDate) return [];
  let result = [];
  for (let i = 0; i <= 3660; i++) {
    const d = shift(e.startDate, i);
    if (d > e.endDate) break;
    if (e.recurrenceType !== 'weekly' || e.recurrenceWeekdays.map(Number).includes(new Date(d).getUTCDay()))
      result.push(d);
  }
  return result;
}
export function exceptionPlan(old, next, hidden = []) {
  if (old?.recurrenceType !== 'weekly' || next.recurrenceType !== 'weekly') return [];
  const a = meetings16(old),
    b = meetings16(next);
  return a.flatMap((day, i) => {
    const key = 'event-' + old.id + '@' + day,
      hide = hidden.includes(key),
      kind = old.info?.skip16?.[day];
    return (hide || kind) && day !== b[i]
      ? [{ day, key, kind, hide, follow: b[i], still: b.includes(day) }]
      : [];
  });
}
export function rebind16(old, next, doc, ask = confirm) {
  const hidden = doc.settings.hiddenMeta?.personal || [],
    plan = exceptionPlan(
      old ? { ...old, info: { ...old.info, skip16: next.info?.skip16 } } : old,
      next,
      hidden,
    );
  if (!plan.length) return true;
  const decisions = plan.map((x) => ({
    ...x,
    target:
      x.follow &&
      ask(
        (x.kind === 'cancel' ? 'Cancelled' : 'Skipped') +
          ' · ' +
          shortDate(x.day) +
          '\nOK moves this exception to ' +
          shortDate(x.follow) +
          '. Cancel keeps the calendar date.',
      )
        ? x.follow
        : x.day,
  }));
  if (
    !ask(
      'Review exceptions before saving\n' +
        decisions
          .map(
            (x) =>
              x.day +
              ' → ' +
              x.target +
              (x.target === x.day && !x.still ? ' · no meeting here, exception will be inactive' : ''),
          )
          .join('\n') +
        '\nSave this schedule?',
    )
  )
    return false;
  const skip = { ...next.info?.skip16 },
    set = new Set(hidden);
  for (const x of decisions) {
    delete skip[x.day];
    set.delete(x.key);
  }
  for (const x of decisions) {
    if (x.kind) skip[x.target] = x.kind;
    if (x.hide) set.add('event-' + next.id + '@' + x.target);
  }
  next.info = { ...next.info, skip16: skip };
  if (doc.settings.hiddenMeta) doc.settings.hiddenMeta.personal = [...set];
  return true;
}
export const space16 = (x) =>
  [x.session?.location || x.location || x.event.location, x.event.info?.room].filter(Boolean).join(' · ');
export function booking16(x, config = {}) {
  const s = x.session || x.event,
    a = minutes(s.startTime),
    b = minutes(s.endTime);
  return [
    Number.isFinite(a) ? a - (+(x.event.info?.before ?? config.before) || 0) : 0,
    (Number.isFinite(b) ? b + (s.overnight ? 1440 : 0) : Number.isFinite(a) ? a + 60 : 1440) +
      (+(x.event.info?.after ?? config.after) || 0),
  ];
}
export function conflict16(x, c, config) {
  const [a, b] = booking16(x, config);
  return (
    !x.cancelled &&
    [space16(x), x.event.info?.room, x.event.location].some(
      (v) => v && v.toLowerCase() === c.room.toLowerCase(),
    ) &&
    a < minutes(c.end) &&
    b > minutes(c.start)
  );
}
export function confirmation16(it, info) {
  if (!info?.timeWait16 && !info?.roomWait16) return;
  if (info.roomWait16) it.marker = '';
  if (info.timeWait16) it.when = 'Time to be announced';
  if (info.roomWait16) it.location = 'Room to be announced';
  if (!it.program) {
    it.displayText = [it.when, it.event.title, it.location].filter(Boolean).join(' · ');
    it.gridText = [
      it.when,
      it.required15?.includes('title') ? it.event.title : it.short || it.event.title,
      it.location,
    ]
      .filter(Boolean)
      .join(' · ');
    return;
  }
  for (const s of it.sessions) {
    if (info.timeWait16) {
      s.when = it.when;
      s.startTime = s.endTime = '';
    }
    if (info.roomWait16) {
      s.location = it.location;
      s.marker = '';
    }
    s.detail = [s.cancelled ? 'Cancelled' : '', s.when, s.activity, s.location].filter(Boolean).join(' · ');
  }
  it.usual = '';
  it.detail = it.printDetail = it.sessions.map((s) => s.detail).join(' / ');
  it.displayText = it.event.title + ' · ' + it.detail;
  if (it.program.layout === 'banner') it.program.layout = 'daily';
}
