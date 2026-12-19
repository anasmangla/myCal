import { splitRows, joinRows } from './program-tools.js';
import { minutes, wall, blocks } from './timeline14.js';
import { shortDate, shift } from './schedule.js';
const dayFields = ['phase16', 'accent16', 'window16', 'milestone15'];
const agenda = (d) =>
  d?.gap
    ? []
    : splitRows(d).map((row) =>
        Object.fromEntries(Object.entries(row).filter(([k]) => !dayFields.includes(k))),
      );
const meta = (d) => Object.fromEntries(dayFields.filter((k) => d?.[k]).map((k) => [k, d[k]]));
function put(days, i, items) {
  const prior = days[i];
  days[i] = { ...joinRows(items, prior), ...meta(prior) };
  if (items.length) delete days[i].gap;
}
export function exchange16(days, a, b) {
  if (+a === +b) throw Error('Choose two different days.');
  const next = structuredClone(days),
    left = agenda(next[a]),
    right = agenda(next[b]);
  if (next[a]?.cancelled || next[b]?.cancelled) throw Error('Reopen cancelled dates before swapping.');
  const combine = (src, dest) => [...src.filter((x) => !x.fixed), ...dest.filter((x) => x.fixed)];
  put(next, a, combine(right, left));
  put(next, b, combine(left, right));
  return next;
}
export function recalc16(days, e) {
  const next = structuredClone(days),
    notes = [];
  for (const [day, d] of Object.entries(next)) {
    if (d.gap || d.cancelled) continue;
    const list = splitRows(d),
      seen = new Set(),
      done = new Set();
    const resolve = (x) => {
      if (done.has(x) || !x.after16 || x.cancelled) return;
      if (seen.has(x)) throw Error('Circular session timing. Remove a finish link.');
      if (x.fixed) throw Error('A linked start cannot also be fixed.');
      seen.add(x);
      const { id, gap, duration } = x.after16,
        match = list.filter((r) => r.uid16 === id);
      if (match.length !== 1 || match[0].cancelled)
        throw Error('Keep the linked session on the same date, or remove its link.');
      const base = match[0];
      resolve(base);
      const t = minutes(base.end || (!base.start && e.endTime)) + (base.overnight ? 1440 : 0) + gap;
      if (!Number.isFinite(t) || t < 0 || t >= 1440 || duration < 1 || duration > 1440)
        throw Error('Check the finish, delay and duration. The linked start must be on this date.');
      x.start = wall(t);
      x.end = wall(t + duration);
      x.overnight = t + duration >= 1440;
      done.add(x);
    };
    list.forEach(resolve);
    if (done.size) next[day] = joinRows(list, d);
    const live = blocks(next[day], e).filter((t) => !t.cancelled);
    for (const [i, x] of live.entries())
      for (const y of live.slice(i + 1)) {
        if (x.b <= y.a) continue;
        const both = [x, y],
          msg = 'Day ' + (+day + 1) + ' · ' + x.name + ' overlaps ' + y.name;
        if (both.some((z) => z.s.fixed) && both.some((z) => z.s.after16))
          throw Error(msg + ' (fixed booking).');
        if (both.some((z) => z.s.also16?.length || z.s.after16)) notes.push(msg);
      }
  }
  return { next, notes };
}
export function makeup16(days, a, index, b, uid = () => crypto.randomUUID()) {
  if (+a === +b || days[a]?.gap || days[b]?.cancelled || days[a]?.cancelled)
    throw Error('Choose separate, open program dates.');
  const next = structuredClone(days),
    orig = agenda(next[a]),
    row = orig[index];
  if (!row || row.fixed || row.replaces16) throw Error('Select the original, unlocked session.');
  row.uid16 ||= uid();
  row.cancelled = true;
  let existing;
  for (const [i, d] of Object.entries(next)) {
    const parts = agenda(d),
      keep = parts.filter((x) => x.replaces16 !== row.uid16);
    if (parts.length !== keep.length) {
      if (+i === +a) throw Error('Move the makeup session off the original date first.');
      existing = parts.find((x) => x.replaces16 === row.uid16);
      put(next, i, keep);
    }
  }
  const copy = existing || { ...row, uid16: uid(), replaces16: row.uid16 };
  delete copy.after16;
  delete copy.cancelled;
  row.makeup16 = copy.uid16;
  put(next, a, orig);
  const dest = next[b] && !next[b].gap ? agenda(next[b]) : [];
  if (dest.length === 1 && !Object.keys(dest[0]).length) dest.pop();
  dest.push(copy);
  put(next, b, dest);
  return next;
}
export function reference16(e, row, allowed) {
  const key = row.cancelled || row.sessionCancelled ? row.makeup16 : row.replaces16;
  if (!key) return '';
  for (const [i, d] of Object.entries(e.info?.program?.days || {})) {
    if (d.gap || d.cancelled) continue;
    const found = splitRows(d).find(
      (x) => x.uid16 === key && !x.private && allowed(x) && !!x.cancelled === !!row.replaces16,
    );
    if (found) return (row.replaces16 ? 'Replaces ' : 'Moved to ') + shortDate(shift(e.startDate, +i));
  }
  return '';
}
export function shade16(base, step) {
  if (!/^#[a-f0-9]{6}$/i.test(base)) base = '#006858';
  const level = [0, 0.24, -0.24, 0.48, -0.45, 0.68][step % 6];
  return (
    '#' +
    base
      .slice(1)
      .match(/../g)
      .map((h) =>
        Math.round(parseInt(h, 16) * (1 - Math.abs(level)) + (level > 0 ? 255 * level : 0))
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  );
}
