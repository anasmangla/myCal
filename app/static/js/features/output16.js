import { shortDate } from './schedule.js';
export function month16(m, delta = 0) {
  const d = new Date(m + '-01T00:00:00Z');
  d.setUTCMonth(d.getUTCMonth() + delta);
  return d.toISOString().slice(0, 7);
}
export const label16 = (m) =>
  new Date(m + '-01T12:00Z').toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'America/New_York',
  });
export function confirmed16(x) {
  return (
    !x.isTentative &&
    !x.cancelled &&
    !x.event.info?.roomWait16 &&
    !x.event.info?.timeWait16 &&
    !x.event.timePending &&
    x.event.visibility !== 'private' &&
    (!x.sessions || x.sessions.some((s) => !s.private && !s.cancelled))
  );
}
const clean = (t) =>
  String(t || '')
    .replace(/\s+/g, ' ')
    .toLowerCase()
    .trim();
export function facts16(rows, grid, extra = []) {
  const facts = new Map();
  for (const x of Object.values(rows).flat()) {
    const day = x.occurrenceDate,
      text = [],
      key = x.occurrenceKey;
    for (const shot of grid) {
      const band = shot.inventory.bands.find((b) => b.series === x.seriesKey && b.from <= day && day <= b.to);
      for (const t of shot.targets)
        if ((t.key === key && (!t.day || t.day === day)) || (band && band.key === t.key))
          text.push(t.fullText);
      if (band?.cancelled) text.push('Cancelled');
      if (band?.ref) text.push(...shot.inventory.keys.filter((k) => k.ref === band.ref).map((k) => k.text));
    }
    for (const page of extra)
      if (page.key === x.seriesKey)
        text.push(...page.lines16.filter((r) => r.day === day).map((r) => r.text));
    const printed = clean(text.join(' '));
    const values = new Set(printed ? [day] : []);
    for (const s of x.sessions || [x]) {
      for (const t of [s.when, s.location || x.event.location, x.event.info?.room])
        if (t && printed.includes(clean(t))) values.add(t);
      if (s.cancelled && printed.includes('cancelled'))
        values.add('Cancelled' + (s.activity ? ' · ' + s.activity : ''));
    }
    for (const w of x.windows16 || []) if (printed.includes(clean(w.when))) values.add(w.when);
    facts.set(key, { name: shortDate(day) + ' · ' + x.event.title, values });
  }
  for (const a of extra)
    for (const r of a.lines16)
      if (!rows[r.day]?.some((x) => x.seriesKey === a.key) && !r.text.includes('Planned break'))
        facts.set(a.key + r.day + r.text, {
          name: shortDate(r.day) + ' · itinerary',
          values: new Set([r.text]),
        });
  return facts;
}
export function compare16(pdf, png) {
  const out = [];
  for (const k of new Set([...pdf.keys(), ...png.keys()])) {
    const a = pdf.get(k),
      b = png.get(k);
    for (const [type, side, other] of [
      ['PDF', a, b],
      ['PNG', b, a],
    ]) {
      const diff = [...(side?.values || [])].filter((v) => !other?.values.has(v));
      if (diff.length) out.push(side.name + ' · ' + type + ' only · ' + diff.join(' / '));
    }
  }
  return out;
}
