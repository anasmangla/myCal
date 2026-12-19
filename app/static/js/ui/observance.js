import { shortDate, shift } from '../features/schedule.js';
import { styleOf, swatch } from './swatch.js';
export function drawStrips(body, rows, open, context, colors, decorate, weekDates) {
  const sheet = body.parentElement;
  sheet.querySelector('.stripList13')?.remove();
  const tracks = new Map(),
    days = [...body.querySelectorAll('.day-cell[data-in-month="true"]')].map((c) => c.dataset.date);
  for (const date of days)
    for (const it of rows[date] || []) {
      if (!it.program?.strip) continue;
      const list = tracks.get(it.seriesKey) || [];
      list.push(it);
      tracks.set(it.seriesKey, list);
    }
  if (!tracks.size) return;
  const box = document.createElement('div');
  box.className = 'stripList13';
  for (const [id, items] of tracks) {
    const first = items[0],
      last = items.at(-1),
      bar = document.createElement('button');
    bar.type = 'button';
    bar.className = 'observance13';
    const range = shortDate(first.occurrenceDate) + ' – ' + shortDate(last.occurrenceDate);
    decorate(
      bar,
      { ...first, session: null, cancelled: !!first.event.info?.cancelled },
      [first.event.title, range, first.usual].filter(Boolean).join(' · '),
    );
    if (first.keyNumber) {
      const num = document.createElement('b');
      num.className = 'jumpRef';
      num.textContent = '#' + first.keyNumber;
      bar.prepend(num);
      bar.dataset.ref = first.keyNumber;
    }
    Object.assign(bar.dataset, { series: id, from: first.occurrenceDate, to: last.occurrenceDate });
    const track = document.createElement('span');
    track.className = 'dates13';
    for (const d of days) {
      const cell = document.createElement('span');
      const i = items.find((x) => x.occurrenceDate === d);
      if (i) {
        cell.className = 'active';
        if (i.cancelled) cell.className += ' cancelled';
        cell.title = shortDate(d);
      }
      if (i && (i === first || i === last || i.cancelled))
        cell.textContent = i.cancelled ? '×' : +d.slice(-2);
      track.append(cell);
    }
    bar.append(track);
    swatch(bar, styleOf(first));
    bar.title =
      'Frees ' +
      weekDates.filter((w) => items.some((i) => w.includes(i.occurrenceDate))).length +
      ' weekly banner slots';
    bar.onclick = (ev) => {
      if ((ev.ctrlKey || ev.metaKey || ev.shiftKey) && body.id === 'calendarBody') {
        body.dispatchEvent(new CustomEvent('select-strip', { detail: id }));
        return;
      }
      open?.(first);
    };
    bar.oncontextmenu = (ev) => {
      ev.preventDefault();
      context?.(first, ev.clientX, ev.clientY);
    };
    box.append(bar);
  }
  sheet.querySelector('.weekday-row').before(box);
}
