import {confirmation16} from './month16.js';
import {excluded} from './month14.js';
import {offsetOf,isRange,planDay,arrange} from './program.js';
import { gamesFor } from './sports.js';
import { visibleEventMap, mergeOccurrenceMaps } from './events.js';
import { visibleUsaJamaatEventMap, usaJamaatSeriesLookup } from './usa-jamaat.js';
import { isoDate, parseIsoDate } from '../utils/dates.js';

export const zone = 'America/New_York';
export const revision = 'USA Jama’at schedule · Dec 18, 2026';
export const changes = [
  'Dec 18 update · The April 10 and September 19 Waqf-e-Nau webinars start at 8:00 PM EDT in Buffalo.',
  'Dec 18, 2026 · National calendar source. December 25 falls on Saturday.',
  'Dec 18 local edition · 132 national entries after meeting exclusions. Eastern time follows daylight saving. The 2027 Tahir Academy dates follow the national schedule. Local Friday and Sunday classes were removed.',
];
export const isAcademy = (e) =>
  e.audience === 'Tahir Academy' || /Tahir Academy/i.test(e.title) || String(e.id).startsWith('buffalo-tahir-');
export const isBreak = (e) => /No Classes/i.test(e.title);
export const localBreak = (e) => e.id === 'buffalo-tahir-2026-2027-ramadhan' && isBreak(e);
export const tentative = (e) => /tentative/i.test(e.title + ' ' + e.notes);
export const shortDate = (date) =>
  parseIsoDate(date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
export const longDate = (date) =>
  parseIsoDate(date).toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
export function today() {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' })
      .formatToParts()
      .map((p) => [p.type, p.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
}
export function shift(date, n) {
  const day = parseIsoDate(date);
  day.setUTCDate(day.getUTCDate() + n);
  return isoDate(day);
}
export function endOfMonth(month) {
  const [y, m] = month.split('-').map(Number);
  return isoDate(new Date(Date.UTC(y, m, 0)));
}
const eastern = new Intl.DateTimeFormat('en-US', {
  timeZone: zone,
  hour: 'numeric',
  minute: '2-digit',
  timeZoneName: 'short',
});
// Convert wall time using the offset in effect at the event, including transition Sundays.
export function instant(day, time) {
  const wall = Date.parse(day + 'T' + time + ':00Z');
  const candidate = new Date(wall + 4 * 3600000);
  const dst = eastern.format(candidate).endsWith('EDT');
  return new Date(wall + (dst ? 4 : 5) * 3600000);
}
export function clock(e, date = e.startDate) {
  if (e.timePending === false && !e.startTime) return 'All day';
  if (!e.startTime)
    return e.timePending ||
      (!e.federalHoliday &&
        !isBreak(e) &&
        /class|meeting|zoom|webinar|virtual|conference|orientation|Tahir Academy|talks|garments for each other|know your history|symposium/i.test(
          e.title + ' ' + e.location,
        ))
      ? 'Time to be announced'
      : 'All day';
  const fmt = (t) => eastern.format(instant(date, t)).replace(/\s+/g, ' ');
  return e.endTime ? fmt(e.startTime).replace(/ E[DS]T$/, '') + '–' + fmt(e.endTime) : fmt(e.startTime);
}
export function audienceMatch(e, audience) {
  if (!audience || audience === 'All') return true;
  if(e.info?.also16?.length)return e.audience===audience||e.info.also16.includes(audience);
  if (audience === 'Tahir Academy') return isAcademy(e);
  if (e.audience === audience) return true;
  const label = e.category + ' ' + e.title;
  const patterns = {
    Ansar: /Ansar/i,
    Khuddam: /MKA|Khuddam/i,
    Atfal: /Atfal|Children/i,
    Lajna: /Lajna/i,
    Nasirat: /Nasirat/i,
    'Waqf-e-Nau': /Waqf-e-Nau/i,
  };
  return patterns[audience]?.test(label) || false;
}

export function badge(e) {
  if (e.league) return e.category;
  if (isBreak(e)) return 'No classes';
  if (isAcademy(e)) return e.source === 'usa-jamaat' ? 'National schedule' : 'Buffalo class';
  if (e.source === 'usa-jamaat') return 'USA Jama’at';
  return 'Personal';
}
export function labelFor(e) {
  if (localBreak(e)) return 'No classes · Feb 8–Mar 9';
  if (isAcademy(e) && e.source === 'usa-jamaat') return 'Tahir Academy · National schedule';
  return e.title.replace(/\s*\(Tentative\)/i, '');
}
export function makeSchedule(doc, audience = 'All') {
  const start = doc.month + '-01',
    end = endOfMonth(doc.month);
  const meta = doc.settings.hiddenMeta || {};
  const local = [...doc.events, ...gamesFor(doc.month,doc.proofLeagues)];
  const users = visibleEventMap(local, start, end, doc.settings.audienceColors);
  const feed =
    doc.settings.showUsaJamaat === false
      ? {}
      : visibleUsaJamaatEventMap(start, end, meta.usaJamaatOccurrences, meta.usaJamaatSeries, doc.events);
  const sources = new Map(local.map((e) => [e.id, e]));
  const map = mergeOccurrenceMaps(users, feed);
  const hidden = new Set(meta.personal || []);
  for (const [day, items] of Object.entries(map)) {
    const reserved = items.find((it) => it.isUsaJamaat && /no national or local events/i.test(it.notes));
    map[day] = items.filter((it) => {
      const e = it.isUsaJamaat ? usaJamaatSeriesLookup.get(it.seriesKey) : sources.get(it.sourceEventId);
      if (!e || hidden.has(it.occurrenceKey) || hidden.has(it.seriesKey)) return false;
      if(excluded(doc,it.seriesKey,day)||excluded(doc,e.info?.importKey,day))return false;
      const extra=(it.isUsaJamaat||e.league)?doc.settings.presentation?.[it.seriesKey]:null;
      it.event = extra?{...e,info:extra}:e;
      const status=it.event.info?.skip16?.[day];
      if(e.recurrenceType==='weekly'&&status==='skip')return false;
      if(e.recurrenceType==='weekly'&&status==='cancel')it.event={...it.event,info:{...it.event.info,cancelled:true}};
      const info=it.event.info;
      if(doc.community&&info?.roomWait16)it.event={...it.event,location:'Room to be announced',info:{...info,room:''}};
      if(doc.community&&info?.timeWait16)it.event={...it.event,startTime:'',endTime:'',timePending:true};
      it.urdu=doc.showUrdu?it.event.info?.urdu:'';
      it.short=it.event.info?.short;
      it.cancelled=it.event.info?.cancelled;
      it.kind = badge(e);
      it.when = clock(e, day);
      it.review = reserved && !it.isUsaJamaat && !e.league ? reserved.title : '';
      it.isTentative = tentative(e);
      const offset = (parseIsoDate(day) - parseIsoDate(e.startDate)) / 86400000;
      const title = e.labels?.[offset] || labelFor(e);
      const where = !it.isUsaJamaat && !e.league && e.location ? ' · ' + e.location : '';
      it.displayText = (e.startTime ? it.when + ' · ' : '') + title + where;
      it.gridText=it.short? (e.startTime?it.when+' · ':'')+it.short : it.displayText;
      it.dayNumber = offset + 1;
      if (localBreak(e)) it.dayNumber = (parseIsoDate(day) - parseIsoDate('2027-02-08')) / 86400000 + 1;
      if(isRange(it.event)||it.event.info?.program?.single){
        if(it.event.info?.program?.days?.[offset]?.gap)return false;
        planDay(it,offset,doc.community,clock,audience,audienceMatch);
 if(localBreak(e))it.dayNumber=offsetOf('2027-02-08',day)+1;
 if(it.scoped||audience!=='All')return it.sessions.length>0;
        if(doc.community&&it.event.info?.grouped&&!it.sessions.length)return false;
      }
      return audienceMatch(it.event, audience);
    });
  }
  if(doc.weekDays)for(const d of Object.keys(map))if(!doc.weekDays.includes(d))delete map[d];
  arrange(map,doc,audience);
  for(const x of Object.values(map).flat())confirmation16(x,x.event.info);
  for(const [d,items] of Object.entries(map)){
  const order=doc.settings.dayOrder?.[d];if(order)for(const it of items){const rank=order.indexOf(it.seriesKey);if(rank>=0)it.rank=rank-10000}
  }
  return map;
}

export const directory = 'https://www.ahmadiyya.us/mosques/';
export const contact = 'https://www.ahmadiyya.us/contact-us/';
export function contactFor(e) {
  if (/Waqf-e-Nau/i.test(e.title)) return 'https://www.waqfenau.us/contact-us/';
  if (/Rishtaa? Nata/i.test(e.category)) return 'https://rishtanata.ahmadiyya.us/contact/';
  return contact;
}
// Street addresses cross-checked against the national mosque directory.
const venues = [
  [/Masjid Mahdi/i, 'Mahdi Mosque', '9610 Colvin Blvd, Niagara Falls, NY 14304'],
  [/Baitul Majeed/i, 'Bait-ul-Majeed', '5071 Harris Hill Rd, Clarence, NY'],
  [/Bait ur Rahman/i, 'Baitur Rahman Mosque', '15000 Good Hope Rd, Silver Spring, MD 20905'],
  [/Baitul Hameed/i, 'Bait-ul-Hameed Mosque', '11941 Ramona Ave, Chino, CA 91710'],
  [/Baitul Jaamay/i, 'Baet-ul-Jaamay', '2S510 State Route 53, Glen Ellyn, IL 60137'],
  [/Mubarak/i, 'Mubarak Mosque', '4555 Ahmadiyya Dr, Chantilly, VA 20151'],
  [/Masroor/i, 'Masroor Mosque', '5640 Hoadly Rd, Manassas, VA 20112'],
];
export function addresses(e) {
  return venues
    .filter(([match]) => match.test(e.location))
    .map(([, name, address]) => ({
      name,
      address,
      url: 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(address),
    }));
}
export function weekdayWarning(e) {
  if (!e.weekdayText) return '';
  const wd = (day) => parseIsoDate(day).toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'short' });
  const actual = wd(e.startDate) + (e.startDate !== e.endDate ? '-' + wd(e.endDate) : '');
  return actual === e.weekdayText.replace(/[–—]/g, '-')
    ? ''
    : e.title + ' · ' + e.startDate + ' is ' + actual + ', supplied as ' + e.weekdayText;
}
export function islamicNote(day, labels, enabled) {
  const official = {
    '2027-02-07': 'Ramadan begins Feb 8',
    '2027-03-01': 'Ramadan · Day 22',
    '2027-03-09': 'Eid ul Fitr · Mar 10',
  };
  return {
    notice: enabled && labels.length ? official[day] : '',
    text: labels.map((l) => l.text + ' (est.)').join(' · '),
  };
}
