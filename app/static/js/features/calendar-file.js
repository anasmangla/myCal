import {expandDay} from './program.js';
import {
  makeSchedule,
  instant,
  clock,
  shift,
  revision,
  tentative,
  contactFor,
  badge,
  localBreak,
} from './schedule.js';

const escape = (value) =>
  String(value).replaceAll('\\', '\\\\').replace(/\r?\n/g, '\\n').replace(/[,;]/g, '\\$&');
const stamp = (date) =>
  date
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, '');
function fold(line) {
  let bytes = 0,
    result = '';
  for (const c of line) {
    const length = new TextEncoder().encode(c).length;
    if (bytes + length > 75) {
      const gap = / {1,16}$/.exec(result)?.[0] || '';
      result = result.slice(0, result.length - gap.length) + '\r\n ' + gap;
      bytes = 1 + gap.length;
    }
    bytes += length;
    result += c;
  }
  return result;
}
export function rangeEvents(doc, audience, daily = false) {
  const rows = [],
    tail = new Map();
  const map = makeSchedule({...doc,community:doc.community!==false}, audience);
  for (const day of Object.keys(map).sort())
    for (const it of map[day].flatMap(expandDay)) {
      const e = it.session ? {...it.event,...it.session,allDay:!it.session.startTime} : it.event,
        prior = tail.get(it.seriesKey);
      if (
        !daily && !it.continuous &&
        !Object.keys(e.info?.program?.days || {}).length &&
        !Object.keys(e.labels || {}).length &&
        prior &&
        !e.startTime &&
        (!e.recurrenceType || e.recurrenceType === 'none') &&
        shift(prior.endDate, 1) === day
      ) {
        prior.endDate = day;
        continue;
      }
      const row = { ...e, title:(it.cancelled?'Cancelled · ':'')+e.title, startDate: day, endDate: it.session?.overnight?shift(day,1):day, id: e.id + '-' + day+(it.sessionId?'-s'+it.sessionId:'') };
      if(it.continuous&&!daily&&!it.sessionId&&it.event.startTime&&it.event.endTime&&it.event.startDate.startsWith(doc.month)&&it.event.endDate.startsWith(doc.month)&&!Object.keys(it.event.info.program.days||{}).length){
         if(day!==it.event.startDate)continue;
         Object.assign(row,{title:(it.cancelled?'Cancelled · ':'')+it.event.title,endDate:it.event.endDate,endTime:it.event.endTime});
      }
      if (daily && it.seriesSpanDays > 1&&!it.session?.hidden)
        row.title = (it.cancelled?'Cancelled · ':'')+(it.program?.numbering==='none'||it.dayNumber<1?e.title:e.labels?.[it.dayNumber - 1] || `Day ${it.dayNumber} · ${e.title}`);
      if (it.review) row.notes = 'Review overlap with ' + it.review + '\n' + (row.notes || '');
      rows.push(row);
      tail.set(it.seriesKey, row);
    }
  return rows;
}
export function calendarText(events, name, version = new Date()) {
  const ts = stamp(version);
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//myCal//Jamaat calendar//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:' + escape(name),
    'X-WR-CALDESC:' + escape(revision),
    'X-WR-TIMEZONE:America/New_York',
    'REFRESH-INTERVAL;VALUE=DURATION:P1D',
  ];
  for (const e of events) {
    const label = badge(e);
    const when = e.overnight&&e.when?e.when:clock(e);
    const description = [
      label,
      when,
      localBreak(e) ? 'No classes · Feb 8–Mar 9' : '',
      ...(e.notes || '').split(/\r?\n/).filter((line) => line !== when && line !== 'Venue: ' + e.location),
      /webinar|virtual|zoom/i.test(e.location) ? 'Request access · ' + contactFor(e) : '',
      revision,
    ].filter(Boolean);
    lines.push(
      'BEGIN:VEVENT',
      'UID:' + escape(e.id) + '@anasmangla.github.io',
      'DTSTAMP:' + ts,
      'LAST-MODIFIED:' + ts,
      'SEQUENCE:' + Math.floor(version.getTime() / 1000),
      'SUMMARY:' +
        escape(
          e.title +
            (label === 'National schedule' ? ' · National schedule' : '') +
            (e.timePending || when === 'Time to be announced' ? ' · Time to be announced' : ''),
        ),
    );
    if (e.startTime) {
      lines.push('DTSTART:' + stamp(instant(e.startDate, e.startTime)));
      if (e.endTime) lines.push('DTEND:' + stamp(instant(e.endDate, e.endTime)));
    } else {
      lines.push(
        'DTSTART;VALUE=DATE:' + e.startDate.replaceAll('-', ''),
        'DTEND;VALUE=DATE:' + shift(e.endDate, 1).replaceAll('-', ''),
      );
      if (when === 'Time to be announced') lines.push('TRANSP:TRANSPARENT');
    }
    if (tentative(e)) lines.push('STATUS:TENTATIVE');
    if (e.visibility === 'private') lines.push('CLASS:PRIVATE');
    if (e.location) lines.push('LOCATION:' + escape(e.location));
    lines.push(
      'CATEGORIES:' + escape(e.audience || 'All'),
      'DESCRIPTION:' + escape(description.join('\n')),
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}
