const at = (date, k) => new Date(Date.parse(date) + 86400000 * k).toISOString().slice(0, 10);
export function splitRows(day = {}) {
  const { more, gap, cancelled, sessionCancelled, ...main } = day;
  return [{ ...main, ...(sessionCancelled ? { cancelled: true } : {}) }, ...(more || [])];
}
export function joinRows(rows, prior = {}) {
  if (!rows.length) return { gap: true };
  const [{ cancelled, ...first }, ...more] = rows;
  return {
    ...first,
    ...(cancelled ? { sessionCancelled: true } : {}),
    ...(more.length ? { more } : {}),
    ...(prior.cancelled ? { cancelled: true } : {}),
    ...(prior.gap ? { gap: true } : {}),
  };
}
export function sessionIssue(r, base = '') {
  const start = r.start || base;
  if (r.overnight && (!r.end || !start)) return 'Choose start and finish times for an overnight session.';
  if (r.end && (!start || (!r.overnight && r.end <= start)))
    return 'Choose a later finish or select Ends next day.';
  return '';
}
export function repeated(days, first, n, template, mode) {
  const next = structuredClone(days),
    changed = [],
    protectedDates = [];
  for (let k = 0; k < n; k++) {
    const d = at(first, k),
      weekend = [0, 6].includes(new Date(d).getUTCDay());
    if ((mode === 'weekend' && !weekend) || (mode === 'weekday' && weekend)) continue;
    if (days[k] && Object.keys(days[k]).length) {
      protectedDates.push(d);
      continue;
    }
    next[k] = structuredClone(template);
    changed.push(d);
  }
  return { next, changed, protectedDates };
}
export function transfer(days, i, j, to, copy) {
  const next = structuredClone(days);
  if (i === to || next[to]?.gap || next[to]?.cancelled)
    throw Error('Choose another scheduled date. Breaks and cancelled days are protected.');
  const source = splitRows(next[i]),
    dest = next[to] ? splitRows(next[to]) : [];
  if (next[i]?.cancelled || next[i]?.gap) throw Error('Reinstate this day first.');
  if (!copy) {
    const [item] = source.splice(j, 1);
    dest.push(item);
    next[i] = joinRows(source);
  } else dest.push(structuredClone(source[j]));
  next[to] = joinRows(dest);
  return next;
}
export function allowedSession(row, e, filter, match) {
  if (!filter || filter === 'All') return true;
  if(row.also16?.length)return row.audience===filter||row.also16.includes(filter);
  if(row.audience==='All')return true;
  return row.audience ? row.audience === filter : match(e, filter);
}
export function overnightClock(date, s, clock) {
  return (
    clock({ startTime: s.startTime }, date) +
    ' – ' +
    new Date(at(date, 1) + 'T12:00Z').toLocaleDateString('en-US', {
      timeZone: 'UTC',
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    }) +
    ' ' +
    clock({ startTime: s.endTime }, at(date, 1))
  );
}
export function numberDay(e, offset, mode, filter, match, community) {
  const days = e.info?.program?.days || {},
    n = Math.round((Date.parse(e.endDate) - Date.parse(e.startDate)) / 86400000) + 1;
  let count = n,
    num = offset + 1;
  if (mode === 'active') {
    const open = allowedSession({}, e, filter, match);
    if (!open) {
      count = 0;
      num = 0;
    }
    for (const [i, d] of Object.entries(days)) {
      if (+i < 0 || +i >= n) continue;
      const active =
        !d.gap &&
        !d.cancelled &&
        splitRows(d).some(
          (x) => !x.cancelled && (!community || !x.private) && allowedSession(x, e, filter, match),
        );
      const change = Number(active) - Number(open);
      count += change;
      if (+i <= offset) num += change;
    }
  }
  return { num, count };
}
export function detailsFor(it, pr) {
  const rows = it.sessions || [];
  const compactHours = pr.once && pr.timing !== 'continuous' && !!(it.event.startTime || it.event.location);
  const important =
    it.occurrenceDate === it.event.startDate ||
    it.occurrenceDate === it.event.endDate ||
    it.cancelled ||
    rows.length > 1 ||
    rows.some(
      (s) =>
        s.special ||
        s.cancelled ||
        s.overnight ||
        s.startTime !== (it.event.startTime || '') ||
        s.endTime !== (it.event.endTime || '') ||
        s.location !== (it.event.location || ''),
    );
  it.showHighlight = !!important;
  it.summaryHours = compactHours;
  if (compactHours && !it.session?.hidden) {
    it.printDetail = rows
      .map((s) =>
        [
          s.private ? 'Private' : '',
          s.cancelled ? 'Cancelled' : '',
          s.startTime &&
          (s.overnight || s.startTime !== it.event.startTime || s.endTime !== (it.event.endTime || ''))
            ? s.when
            : '',
          s.activity,
          s.location !== it.event.location ? s.location : '',
        ]
          .filter(Boolean)
          .join(' · '),
      )
      .filter(Boolean)
      .join(' / ');
  }
}
export function showSession(it) {
  if (!it.session || it.session.hidden || it.event.info?.cancelled) return false;
  if(it.sessions?.some(s=>s.reference16))return true;
  if (it.session.dayOff || it.sessions?.some((s) => s.cancelled)) return true;
  if (it.program.layout === 'highlights' && !it.showHighlight) return false;
  return (
    ['highlights', 'daily'].includes(it.program.layout) &&
    !!((it.printDetail ?? it.detail) || it.session.private)
  );
}
export function insertPaste(text, days, first, n, audiences) {
  const next = structuredClone(days),
    changes = [],
    seen = new Set(),
    lines = text.trimEnd().split(/\r?\n/);
  function time(v) {
    if (!v) return '';
    const m = v.match(/^(\d{1,2})(?::(\d\d))?\s*(am|pm)?$/i);
    if (!m || +m[2] >= 60 || +m[1] > (m[3] ? 12 : 23) || (m[3] && +m[1] < 1))
      throw Error('Check the time “' + v + '”.');
    const h = m[3] ? (+m[1] % 12) + (/pm/i.test(m[3]) ? 12 : 0) : +m[1];
    return String(h).padStart(2, '0') + ':' + (m[2] || '00');
  }
  for (const [lineNo, line] of lines.entries()) {
    if (!line.trim() || (!lineNo && /^date\b/i.test(line))) continue;
    const parts = line.split('\t').map((v) => v.trim());
    if (parts.length < 4 || parts.length > 7)
      throw Error('Use 4–7 tab-separated columns. Check row ' + (lineNo + 1) + '.');
    const [date, start, end, activity, venue, aud, night] = parts;
    const k = (Date.parse(date) - Date.parse(first)) / 86400000;
    if (!Number.isInteger(k) || k < 0 || k >= n || at(first, k) !== date)
      throw Error('Date outside the program or invalid · ' + date);
    if (aud && !audiences.includes(aud)) throw Error('Unknown audience · ' + aud);
    if (next[k]?.gap || next[k]?.cancelled)
      throw Error(date + ' is a break or cancelled. Choose another date.');
    if (!activity) throw Error('Enter an activity for ' + date + '.');
    const row = {
      start: time(start),
      end: time(end),
      activity,
      venue: venue || '',
      audience: aud || '',
      overnight: /^(1|yes|true)$/i.test(night),
    };
    const error = sessionIssue(row);
    if (error) throw Error(date + ' · ' + error);
    const existing = seen.has(k) || Object.keys(next[k] || {}).length;
    next[k] = joinRows([...(existing ? splitRows(next[k]) : []), row]);
    changes.push({ date, row, append: !!existing });
    seen.add(k);
  }
  if (!changes.length) throw Error('Paste at least one row.');
  return { next, changes };
}
