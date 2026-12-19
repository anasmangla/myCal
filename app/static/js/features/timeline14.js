import { splitRows, joinRows } from './program-tools.js';
export const minutes = (t) => (t ? 60 * Number(t.slice(0, 2)) + Number(t.slice(3)) : NaN);
export const wall = (m) =>
  [Math.floor((m % 1440) / 60), m % 60].map((n) => String(n).padStart(2, '0')).join(':');
export function blocks(day, e) {
  if (day?.gap) return [];
  return splitRows(day)
    .map((s, i) => {
      const a = minutes(s.start || e.startTime),
        end = minutes(s.end || (!s.start ? e.endTime : '')),
        b = end + (s.overnight ? 1440 : 0);
      return {
        a,
        b: Number.isFinite(b) ? b : a + 30,
        hasEnd: Number.isFinite(end),
        i,
        s,
        name: s.activity || e.title || 'Session',
        cancelled: s.cancelled || day?.cancelled,
      };
    })
    .filter((x) => Number.isFinite(x.a))
    .sort((a, b) => a.a - b.a);
}
export function delayDay(day, e, index, time, follow) {
  const list = blocks(day, e),
    target = list.find((x) => x.i === index),
    rows = splitRows(day),
    warnings = [],
    changes = [];
  if (!target || target.s.fixed || target.cancelled || !time)
    throw Error('Choose an unlocked session and a time.');
  const delta = minutes(time) - target.a;
  const pinned = list.find((x) => !x.cancelled && x.a > target.a && x.s.fixed);
  for (const x of list) {
    if (
      x.cancelled ||
      x.s.fixed ||
      (x.i !== index && (!follow || x.a <= target.a || (pinned && x.a >= pinned.a)))
    )
      continue;
    const start = x.a + delta,
      end = x.b + delta;
    if (start < 0 || start >= 1440 || end > 2879)
      throw Error('This moves a start outside the date. Move that session in the table.');
    const row = rows[x.i];
    row.start = wall(start);
    if (x.hasEnd) {
      row.end = wall(end);
      row.overnight = end >= 1440;
    }
    changes.push({ i: x.i, title: x.name, before: wall(x.a), after: row.start });
  }
  const updated = joinRows(rows, day),
    result = blocks(updated, e).filter((x) => !x.cancelled);
  for (const [k, x] of result.entries())
    for (const y of result.slice(k + 1)) {
      if (y.a >= x.b || (x.s.track && y.s.track && x.s.track !== y.s.track)) continue;
      if (changes.some((c) => c.i === x.i || c.i === y.i))
        warnings.push(x.name + ' overlaps ' + y.name + ' by ' + (Math.min(x.b, y.b) - y.a) + ' min');
    }
  const gap = pinned
    ? pinned.a - Math.max(...result.filter((x) => changes.some((c) => c.i === x.i)).map((x) => x.b))
    : null;
  return { updated, changes, warnings, gap, pinned };
}
export function rotateWeeks(rows, n, a, b, pause, weekdays, start) {
  const next = structuredClone(rows),
    changes = [];
  let seq = 0;
  for (let i = 0; i < n; i += 7) {
    const len = Math.min(7, n - i);
    const closed = Array.from({ length: len }, (_, j) => rows[i + j]?.gap || rows[i + j]?.cancelled).every(
      Boolean,
    );
    if (pause && closed) continue;
    const pattern = seq++ % 2;
    for (let j = i; j < i + len; j++) {
      if (Object.keys(rows[j] || {}).length || !weekdays.includes((start + j) % 7)) continue;
      next[j] = structuredClone(pattern ? b : a);
      changes.push({ day: j, pattern: pattern ? 'B' : 'A' });
    }
  }
  return { next, changes };
}
