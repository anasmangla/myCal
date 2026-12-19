import { shift } from './schedule.js';
import { validDay } from './planning.js';
import { updatedFields } from './month14.js';
export function comparison(e, r) {
  const base = e.info?.importKey === r.id && e.info?.list14 === r.source ? e.info.lastImport15 : null;
  return Object.entries({ day: e.startDate, title: e.title, time: e.startTime, location: e.location })
    .filter(([k, v]) => r[k] !== undefined && v !== r[k])
    .map(([key, local]) => {
      const first = base?.[key],
        incoming = r[key],
        known = first !== undefined;
      return {
        key,
        first,
        local,
        incoming,
        accept: known && local === first,
        conflict: known && local !== first && incoming !== first,
      };
    });
}
export function cellTime(s) {
  const m = s.trim().match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?(?:\s+E[DS]T)?$/i);
  if (!s.trim()) return '';
  if (!m || +m[1] > (m[3] ? 12 : 23) || (m[3] && !+m[1]) || +m[2] > 59)
    throw Error('Invalid local time · ' + s);
  return (
    String(m[3] ? (+m[1] % 12) + (/p/i.test(m[3]) ? 12 : 0) : +m[1]).padStart(2, '0') + ':' + (m[2] || '00')
  );
}
export function parseBlock(raw, y, x, count) {
  const rows = raw
    .replaceAll('\r', '')
    .replace(/\n+$/, '')
    .split('\n')
    .map((r) => r.split('\t'));
  if (y + rows.length > count || rows.some((r) => r.length + x > 4 || r.length !== rows[0].length))
    throw Error('Select a rectangle that fits the visible rows and columns.');
  return rows.flatMap((r, i) =>
    r.map((v, j) => {
      v = v.trim();
      if (v.length > 200 || (x + j === 0 && !v))
        throw Error('Check title or field length on row ' + (i + y + 1));
      return { i: y + i, j: x + j, v: x + j > 1 ? cellTime(v) : v };
    }),
  );
}
export function swapPlan(a, b, month, events) {
  const targets = [a, b].map((it, i) => {
    const e = it.event,
      delta = (Date.parse((i ? a : b).occurrenceDate) - Date.parse(it.occurrenceDate)) / 86400000;
    const next = updatedFields(e, { day: shift(e.startDate, delta) }, ['day']);
    if (
      !validDay(next.endDate) ||
      !next.startDate.startsWith(month) ||
      !next.endDate.startsWith(month) ||
      !e.startDate.startsWith(month) ||
      !e.endDate.startsWith(month)
    )
      throw Error('Swap whole events within this month. Use Two months for a cross-month move.');
    return { it, next, delta };
  });
  const linked = [];
  for (const { it, delta } of targets)
    for (const x of events)
      if (x.info?.parent === it.event.id && !targets.some((t) => t.it.event.id === x.id)) {
        const next = updatedFields(x, { day: shift(x.startDate, delta) }, ['day']);
        linked.push({ x, next, fits: next.startDate.startsWith(month) && next.endDate.startsWith(month) });
      }
  return { targets, linked };
}
