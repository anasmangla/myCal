import {reference16} from './session16.js';
import {protect15} from './layout15.js';
import {styleKey} from './style15.js';
import {trackText} from './program15.js';
import { allowedSession, overnightClock, numberDay, detailsFor } from './program-tools.js';
// Day numbers are offsets from the first date. A move keeps the offsets, a trim keeps the dates.
export const themes = [
  ['lagoon', 'Lagoon', '#006858', '#e4f5ee', 'solid'],
  ['denim', 'Denim', '#214f88', '#eaf1fb', 'stripes'],
  ['plum', 'Plum', '#6d4187', '#f4ebfa', 'dots'],
  ['cedar', 'Cedar', '#805022', '#fcf0da', 'double'],
  ['berry', 'Berry', '#9a3156', '#fcecf1', 'stripes'],
  ['slate', 'Slate', '#354557', '#eef1f6', 'solid'],
];
export const patterns = ['solid', 'stripes', 'dots', 'double','chevrons','waves','crosshatch','diamonds','circles','squares'];
export const layouts = ['banner', 'daily', 'key', 'highlights'];
export const isRange = (e) => !!(e?.startDate && e.endDate > e.startDate && e.recurrenceType !== 'weekly');
export const offsetOf = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
export function programFor(e) {
  const p = e.info?.program || {};
  const theme = themes.find((t) => t[0] === p.theme) || themes[e.source === 'usa-jamaat' ? 1 : 0];
  return {
    separate15:!!p.separate15,lane15:[1,2,3,4].includes(+p.lane15)?+p.lane15:0,free15:Array.isArray(p.free15)?p.free15:[],tracks15:!!p.tracks15,
    single: p.single === true,
    numbering: p.numbering || 'calendar',
    once: !!p.once,
    continuation: p.continuation || '',
    strip: !!p.strip,
    layout: layouts.includes(p.layout)
      ? p.layout
      : e.startTime || Object.keys(e.labels || {}).length
        ? 'daily'
        : 'banner',
    timing: p.timing === 'continuous' ? 'continuous' : 'daily',
    styled: p.styled ?? !!p.theme,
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
  const track=day.track||'';
  const activity = hidden ? '' : [track,String(day.activity || e.labels?.[offset] || '').trim()].filter(Boolean).join(' · ');
  const location = day.venue || e.location || '';
  return {
    activity,track,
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
  if (detail.more?.length || detail.gap || detail.track || detail.fixed || detail.overnight || detail.audience || detail.sessionCancelled)
    return {
      ...e,
      info: { ...info, program: { ...program, layout: 'daily', single: true, days: { 0: detail } } },
    };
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
export function planDay(it, offset, community, clock, filter = 'All', match = () => true) {
  const e = it.event,
    p = programFor(e),
    d = p.days[offset] || {};
  it.program = {
    layout: p.layout,
    theme: p.theme,
    pattern: p.pattern,
    strip: p.strip,
    numbering: p.numbering,lane15:p.lane15,free15:p.free15,separate15:p.separate15,
    continuation: p.continuation,
  };
  const { num, count } = numberDay(e, offset, p.numbering, filter, match, community);
  it.dayNumber = num;
  it.activeTotal = count;
  const continuous = p.timing === 'continuous' && e.endDate > e.startDate;
  const pieces = [d, ...(d.more || [])]
    .map((row, i) => {
      let s = i
        ? sessionFor(
            { ...e, labels: {}, info: { ...e.info, program: { days: { [offset]: row } } } },
            offset,
            community,
          )
        : sessionFor(e, offset, community);
      if (continuous && !row.start && !i && !s.hidden) {
        const first = it.occurrenceDate === e.startDate,
          last = it.occurrenceDate === e.endDate;
        s.startTime = first ? e.startTime : last ? e.endTime : '';
        s.endTime = '';
        s.activity = [first ? 'Arrival' : last ? 'Departure' : 'In progress', s.activity]
          .filter(Boolean)
          .join(' · ');
        s.title = e.title + ' · ' + s.activity;
      }
      s.reference16=reference16(e,row,r=>allowedSession(r,e,filter,match));
      if(s.reference16)s.activity=[s.activity,s.reference16].filter(Boolean).join(' · ');
      s.cancelled = !!(s.cancelled || row.sessionCancelled || d.cancelled);
      s.dayOff = !!d.cancelled;
      s.ordinal = i;
      s.overnight = !!row.overnight;
      s.special = !!row.special;
      s.audience = row.audience || e.audience; s.also16=row.also16||(!row.audience?e.info?.also16:[])||[];
      s.included = allowedSession(row, e, filter, match);
      s.when = clock({ ...e, ...s, timePending: continuous ? false : e.timePending }, it.occurrenceDate);
      if (s.overnight && s.startTime && s.endTime) s.when = overnightClock(it.occurrenceDate, s, clock);
      s.detail = [s.startTime ? s.when : '', s.activity, s.location].filter(Boolean).join(' · ') || s.when;
      return s;
    })
    .filter((s) => !s.hidden && s.included);
  const main = pieces[0] || sessionFor(e, offset, true);
  it.session = main;
  it.sessions = pieces;
  it.continuous = continuous;
  it.cancelled = !!(
    e.info?.cancelled ||
    (d.cancelled && !main.hidden) ||
    (pieces.length === 1 && main.cancelled)
  );
  it.location = main.location;
  it.when = main.when || clock(e, it.occurrenceDate);
  it.detail = pieces
    .map((s) =>
      [
        s.private && pieces.length > 1 ? 'Private' : '',
        s.cancelled && !it.cancelled ? 'Cancelled' : '',
        s.detail,
      ]
        .filter(Boolean)
        .join(' · '),
    )
    .join(' / ');
  it.displayText = [e.title, it.detail].filter(Boolean).join(' · ');
  it.gridText = it.short || it.displayText;
  detailsFor(it, p);
  if(!d.private&&!d.gap&&pieces.some(s=>!s.ordinal&&!s.cancelled)&&!it.cancelled){
    it.milestone15=d.milestone15||'';
    it.phase16=d.phase16;it.accent16=d.accent16;
    if(d.window16&&!e.info?.timeWait16)it.windows16=Object.entries(d.window16).map(([name,w])=>({name,when:clock(w,it.occurrenceDate),note:w.note}));
  }
  if(pieces.some(s=>s.reference16)){it.showHighlight=true;it.printDetail=it.detail}
  if(p.tracks15&&!d.cancelled){const text=trackText(pieces);if(text){it.printDetail=text;it.detail=text;it.groupTimes15=true}}
  if (it.summaryHours) {
    const hours=e.startTime?clock(e,it.occurrenceDate):'';
    const spansChange=hours&&clock(e,e.startDate)!==clock(e,e.endDate);
    it.usual = [spansChange?hours.replace(/ (EST|EDT)$/, ' Eastern'):hours, e.location].filter(Boolean).join(' · ');
  }
  it.scoped = [d, ...(d.more || [])].some((r) => r.audience||r.also16?.length);
}
export function expandDay(it) {
  if (!it.sessions?.length) return [it];
  return it.sessions.map((s) => ({
    ...it,
    session: s,
    when: s.when,
    location: s.location,
    cancelled: s.cancelled,
    sessionId: s.ordinal,
  }));
}
export function numberKeys(rows, reserved = {}) {
  const numbers = new Map(Object.entries(reserved).filter(([, n]) => Number.isSafeInteger(n) && n > 0));
  let n = Math.max(0, ...numbers.values());
  for (const date of Object.keys(rows).sort())
    for (const it of rows[date]) {
      if (it.program?.layout !== 'key') continue;
      const id = it.event.info?.origin || it.seriesKey;
      if (!numbers.has(id)) numbers.set(id, ++n);
      it.keyNumber = numbers.get(id);
    }
  return Object.fromEntries(numbers);
}
export function packWeek(runs) {
  const sorted = runs.sort(
    (a, b) =>
      (a.desired??99)-(b.desired??99)|| (a.item.rank ?? 99999) - (b.item.rank ?? 99999) ||
      a.col - b.col ||
      b.last - a.last ||
      a.item.seriesKey.localeCompare(b.item.seriesKey),
  );
  const lanes = [];
  for (const r of sorted) {
    let n = r.desired??0;
    const overlaps = (t) => t.last >= r.col && r.last >= t.col;
    if (r.desired==null&&r.item.rank != null) for (const [i, l] of lanes.entries()) if (l.some(overlaps)) n = i + 1;
    while (lanes[n]?.some(overlaps)) n++;
    while(lanes.length<=n)lanes.push([]);lanes[n].push(r);
    r.lane = n;
  }
  return sorted;
}
export function typeOf(it) {
  const e = it.event;
  return (
    e.league ||
    (/Tahir Academy/i.test(e.title) ? 'academy' : it.isUsaJamaat || e.info?.national ? 'national' : 'local')
  );
}
export function arrange(rows, doc, filter) {
  const prefs = doc.settings,
    order = prefs.bandOrder || [],
    counts = new Map();
  for (const it of Object.values(rows).flat()) {
    const id = it.seriesKey,
      info = it.event.info || {},
      pr = info.program;
    if(it.event.league)it.gameLook=doc.gameLook||prefs.gameLook||'full';
    const rule = prefs.styleRules?.[typeOf(it)];
    it.paint = info.paint || (!(pr?.styled ?? !!pr?.theme) && !it.event.color && rule) || null;
    if (it.paint?.link && prefs.linkedStyles?.[it.paint.link])
      it.paint = { ...prefs.linkedStyles[it.paint.link], link: it.paint.link };
    if(it.paint)it.legend15=prefs.alias15?.[styleKey(it.paint)];
    else if(it.program&&pr?.styled){const t=themes.find(t=>t[0]===it.program.theme)||themes[0];it.legend15=prefs.alias15?.[styleKey({color:t[2],pattern:it.program.pattern})]}
    it.meanings16=prefs.meanings16;
    const mark = (v) => (/^[■●◆▲★⬟◈✚]$/u.test(prefs.symbols?.[v]) ? prefs.symbols[v] : '');
    it.marker = mark(it.location);
    for (const s of it.sessions || []) s.marker = mark(s.location);
    if (it.program) {
      const i = order.indexOf(id);
      if (i >= 0) it.rank = i;
      if (doc.compact?.[id]&&!doc.fit15?.[id]?.length) {
        it.program.layout = 'key';
        it.compact = doc.compact[id];
      }
      const parallel = prefs.parallel?.[id];
      if (parallel) {
        it.parallel = parallel;
        const set = counts.get(parallel) || new Set();
        set.add(id);
        counts.set(parallel, set);
      }
    }
  }
  for (const it of Object.values(rows).flat())
    if (it.parallel && counts.get(it.parallel).size < 2) delete it.parallel;
  if(doc.fit15)for(const it of Object.values(rows).flat())protect15(it,doc.fit15[it.seriesKey]);
  numberKeys(rows, prefs.shared?.references?.[filter]);
}
export function shiftedDays(days, shift, count, targets = {}) {
  const rows = {},
    lost = [];
  for (const [i, d] of Object.entries(days)) {
    const k = Object.hasOwn(targets, i) ? targets[i] : +i + shift;
    if (k === 'drop') continue;
    if (k < 0 || k >= count || !Number.isInteger(+k)) {
      lost.push(+i);
      continue;
    }
    if (rows[k]) throw Error('Two schedules would land on the same day. Pick separate dates.');
    rows[k] = structuredClone(d);
  }
  return { rows, lost };
}
