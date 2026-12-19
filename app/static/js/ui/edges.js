import { currentMonths } from '../storage/indexeddb.js';
import { shift, shortDate, makeSchedule } from '../features/schedule.js';
import { adjacent } from '../features/planning.js';
export function nearby(cells, side) {
  const strip = document.createElement('aside'),
    prev = side === 'start',
    edge = prev ? cells[0] : cells.at(-1),
    date = edge.dataset.date,
    month = adjacent(date.slice(0, 7), prev ? -1 : 1);
  strip.className = 'edgeWeek no-print';
  strip.hidden = true;
  document.body.append(strip);
  const days = Array.from({ length: 7 }, (_, i) => shift(date, prev ? i - 7 : i + 1));
  const targets = days.map((d) => {
    const n = document.createElement('div');
    n.dataset.date = d;
    n.textContent = shortDate(d);
    strip.append(n);
    return n;
  });
  currentMonths().then((all) => {
    const doc = all.get(month),
      rows = makeSchedule(doc || { month, events: [], settings: {}, proofLeagues: [] });
    for (const n of targets) {
      const small = document.createElement('small'),
        items = rows[n.dataset.date] || [];
      small.textContent = doc?.settings.approved
        ? '🔒 Approved'
        : items.length
          ? items.length + ' · ' + items[0].event.title
          : 'Open';
      n.append(small);
    }
  });
  return {
    stop: () => strip.remove(),
    get(x, y) {
      let match = targets.find((n) => n.contains(document.elementFromPoint(x, y)));
      const rect = edge.getBoundingClientRect(),
        grid = edge.parentElement.getBoundingClientRect();
      const boundary = prev ? rect.top : rect.bottom;
      if (!match) strip.hidden = prev ? y > boundary + 28 : y < boundary - 28;
      if (strip.hidden) return;
      const ideal = prev ? boundary - 68 : boundary + 2;
      Object.assign(strip.style, {
        left: grid.left + 'px',
        width: grid.width + 'px',
        top: Math.max(1, Math.min(innerHeight - 68, ideal)) + 'px',
      });
      match = targets.find((n) => n.contains(document.elementFromPoint(x, y)));
      for (const n of targets) n.classList.toggle('pointWeek', match === n);
      return match;
    },
  };
}
