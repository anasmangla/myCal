import { splitRows, joinRows } from './program-tools.js';
import { blocks, minutes, wall } from './timeline14.js';
const fields = [
  'start',
  'end',
  'activity',
  'venue',
  'track',
  'audience','also16',
  'overnight',
  'special',
  'fixed',
  'private',
  'cancelled',
];
const same16=(a,b)=>JSON.stringify(a||'')===JSON.stringify(b||'');
function plain(row) {
  return Object.fromEntries(fields.filter((k) => row[k]).map((k) => [k, row[k]]));
}
export function linkedSchedule(rows, src, dates, id, reset = false) {
  const source = rows[src] || {};
  if (source.gap || source.cancelled) throw Error('Select an active source date.');
  const base = splitRows(source).map(plain),
    next = structuredClone(rows),
    protectedFields = [],
    updated = [];
  for (const k of new Set([src, ...dates])) {
    const prior = rows[k] || {},
      link = prior.link15;
    if (prior.gap || prior.cancelled) continue;
    if (k !== src && link?.source) throw Error('Choose the original source day or unlink this group.');
    if (k !== src && link && link.id !== id && !reset) throw Error('Unlink the other schedule first.');
    const local = splitRows(prior);
    const result = base.map((template, i) => {
      const current = local[i] || {},
        old = link?.base?.[i] || {};
      const row = { ...current };
      for (const key of fields) {
        if (
          k !== src &&
          ((current.private && !template.private) ||
            (current.cancelled && !template.cancelled) ||
            (current.fixed && ['start', 'end'].includes(key) && current[key] !== template[key]) ||
            (!reset && !same16(current[key],old[key]) && !same16(current[key],template[key])))
        ) {
          if (!same16(current[key],template[key])) protectedFields.push([k, key]);
          continue;
        }
        if (template[key]) row[key] = template[key];
        else delete row[key];
      }
      return row;
    });
    for (const extra of local.slice(base.length)) {
      result.push(extra);
      protectedFields.push([k, 'extra session']);
    }
    const day = joinRows(result, prior);
    day.link15 = { id, base: structuredClone(base), source: k === src };
    next[k] = day;
    updated.push(k);
  }
  return { next, protectedFields, updated };
}
export function blockTransfer(rows, e, from, indexes, to, time, copy) {
  if (from === to && copy && !time) throw Error('Set a different time or date for a copy.');
  if (rows[to]?.gap || rows[to]?.cancelled || rows[from]?.gap || rows[from]?.cancelled)
    throw Error('Choose active dates.');
  const src = splitRows(rows[from]),
    selected = blocks(rows[from], e).filter((t) => indexes.includes(t.i));
  if (!selected.length || selected.some((t) => t.s.fixed || t.cancelled))
    throw Error('Choose unlocked, active sessions.');
  const delta = time ? minutes(time) - selected[0].a : 0;
  const moved = selected.map((t) => {
    if (t.a + delta < 0 || t.a + delta >= 1440 || t.b + delta >= 2880)
      throw Error('A start would leave the chosen date.');
    const row = { ...t.s, start: wall(t.a + delta) };
    if (t.hasEnd) {
      row.end = wall(t.b + delta);
      row.overnight = t.b + delta >= 1440;
    }
    delete row.link15;
    delete row.milestone15;
    return row;
  });
  const next = structuredClone(rows);
  const meta = (r) =>
    Object.fromEntries(['milestone15', 'link15'].filter((k) => r?.[k]).map((k) => [k, r[k]]));
  const join = (parts, prior) => ({
    ...joinRows(parts.map(({ milestone15, link15, ...r }) => r)),
    ...meta(prior),
  });
  if (!copy)
    next[from] = join(
      src.filter((_, j) => !indexes.includes(j)),
      rows[from],
    );
  const dest = next[to] && !next[to].gap ? splitRows(next[to]) : [];
  const existing = dest.length ? blocks(joinRows(dest), e) : [];
  const shifted = blocks(joinRows(moved), e),
    warnings = [];
  for (const a of shifted)
    for (const b of existing) {
      if (
        b.cancelled ||
        a.a >= b.b ||
        a.b <= b.a ||
        (a.s.track && b.s.track && a.s.track !== b.s.track && !b.s.fixed)
      )
        continue;
      if (b.s.fixed) throw Error('Fixed time conflict · ' + b.name);
      warnings.push(a.name + ' overlaps ' + b.name);
    }
  const all = [...dest, ...moved].sort((a, b) =>
    (a.start || e.startTime || '').localeCompare(b.start || e.startTime || ''),
  );
  for (const adj of [-1, 1])
    if (rows[to + adj]) {
      const before = adj < 0 && from === to - 1 && !copy ? next[from] : next[to + adj];
      for (const b of blocks(before, e))
        if (
          b.s.fixed &&
          !b.cancelled &&
          shifted.some((a) => a.b > b.a + adj * 1440 && a.a < b.b + adj * 1440)
        )
          throw Error('Fixed time conflict · ' + b.name);
    }
  next[to] = join(all, rows[to]);
  return { next, shifted, warnings };
}
export function trackText(sessions) {
  const groups = new Map();
  for (const s of sessions) {
    const key = s.track && s.startTime && s.endTime && !s.cancelled && s.when;
    if (!key) continue;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(s);
  }
  let grouped = false;
  const lines = sessions.flatMap((s) => {
    const g = groups.get(s.when);
    if (!g?.includes(s) || new Set(g.map((r) => r.track)).size < 2)
      return [
        [s.private ? 'Private' : '', s.cancelled ? 'Cancelled' : '', s.detail].filter(Boolean).join(' · '),
      ];
    grouped = true;
    if (s !== g[0]) return [];
    return [
      s.when,
      ...g.map((x) =>
        [
          x.private ? 'Private' : '',
          x.activity,
          x.audience && !['All', 'Unspecified'].includes(x.audience) ? x.audience : '',
          x.location,
        ]
          .filter(Boolean)
          .join(' · '),
      ),
    ];
  });
  return grouped ? lines.join('\n') : null;
}

export function refreshLinks(rows) {
  let next = rows;
  const updates = [],
    exceptions = [];
  for (const [i, d] of Object.entries(rows)) {
    const link = d.link15;
    if (
      !link?.source ||
      d.gap ||
      d.cancelled ||
      JSON.stringify(link.base) === JSON.stringify(splitRows(d).map(plain))
    )
      continue;
    const members = Object.keys(rows)
      .map(Number)
      .filter((k) => k !== +i && rows[k].link15?.id === link.id && !rows[k].gap && !rows[k].cancelled);
    if (!members.length) continue;
    const r = linkedSchedule(next, +i, members, link.id);
    updates.push(
      ...members.filter(
        (k) =>
          JSON.stringify(splitRows(next[k]).map(plain)) !== JSON.stringify(splitRows(r.next[k]).map(plain)),
      ),
    );
    exceptions.push(...r.protectedFields);
    next = r.next;
  }
  return { next, updates, exceptions };
}
