// node --experimental-default-type=module --test tests/planner.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeEmptyDocument } from '../app/static/js/core/schema.js';
import { makeSchedule, weekdayWarning, clock, instant } from '../app/static/js/features/schedule.js';
import { rangeEvents, calendarText } from '../app/static/js/features/calendar-file.js';
import { addTahirAcademySchedule } from '../app/static/js/data/tahir-academy-2026-2027.js';
import { usaJamaatSeriesLookup } from '../app/static/js/features/usa-jamaat.js';
import games from '../app/static/js/data/buffalo-games.js';

function month(key) {
  const doc = makeEmptyDocument({ month: key, docId: key, title: key });
  addTahirAcademySchedule(doc);
  return doc;
}
test('Same events for Pages and Flask, stable IDs, excluded meetings remain absent', () => {
  for (const [year, total] of [
    [2026, 118],
    [2027, 132],
  ]) {
    const data = JSON.parse(
      readFileSync(new URL(`../app/static/data/usa-jamaat-calendar-${year}.json`, import.meta.url)),
    );
    assert.equal(data.eventCount, total);
    assert.equal(data.events.length, total);
    for (const e of data.events) {
      assert.deepEqual(usaJamaatSeriesLookup.get(e.id), e);
      assert.doesNotMatch(e.title, /national a+mila meeting/i);
      if (year === 2027) assert.equal(weekdayWarning(e), '');
    }
  }
  assert.match(
    weekdayWarning({ title: 'Christmas', weekdayText: 'Fri', startDate: '2027-12-25', endDate: '2027-12-25' }),
    /Sat/,
  );
});
test('Local 2027 classes stay removed on reload and the national schedule remains', () => {
  let count = 0;
  for (let m = 1; m <= 12; m++) {
    const doc = month('2027-' + String(m).padStart(2, '0'));
    const rows = rangeEvents(doc, 'Tahir Academy');
    count += rows.filter((e) => e.title === 'Tahir Academy').length;
    assert.ok(rows.every((e) => !/Baitul Majeed|Masjid Mahdi/i.test(e.location)));
  }
  assert.equal(count, 21);
  assert.ok(month('2026-12').events.some((e) => e.location === 'Masjid Mahdi'));
  const saved = month('2027-01');
  saved.settings.buffaloTahirAcademy2026_2027 = true;
  saved.events.push({ id: 'buffalo-tahir-2026-2027-2027-01-10' }, { id: 'my-own-event' });
  assert.ok(addTahirAcademySchedule(saved));
  assert.deepEqual(
    saved.events.map((e) => e.id),
    ['my-own-event'],
  );
  assert.equal(addTahirAcademySchedule(saved), false);
});
test('Breaks and conflicts survive month boundaries', () => {
  const jan = makeSchedule(month('2027-01'));
  assert.equal(
    jan['2027-01-10'].filter((i) => i.kind === 'Buffalo class' || i.kind === 'National schedule').length,
    1,
  );
  assert.ok(!jan['2027-01-31'].some((i) => i.review));
  const doc = month('2027-01');
  doc.events.push({
    id: 'review',
    title: 'Local event',
    startDate: '2027-01-31',
    endDate: '2027-01-31',
    recurrenceType: 'none',
  });
  assert.equal(makeSchedule(doc)['2027-01-31'].find((i) => i.review).review, 'The God Summit');
  const mar = makeSchedule(month('2027-03'));
  assert.equal(mar['2027-03-01'].find((i) => i.kind === 'No classes').dayNumber, 22);
  assert.equal(mar['2027-03-09'].find((i) => i.title === 'Ramadan').dayNumber, 30);
  assert.equal(makeSchedule(month('2027-08'))['2027-08-07'].length, 7);
  assert.equal(rangeEvents(month('2027-09'), 'Tahir Academy').length, 3);
});
test('Time zones use Eastern wall time in the UI and the corresponding instant in calendar files', () => {
  assert.equal(clock({ startDate: '2027-01-23', startTime: '19:00' }), '7:00 PM EST');
  for (const [day, utc] of [
    ['2027-04-10', '20270411T000000Z'],
    ['2027-09-19', '20270920T000000Z'],
  ]) {
    const webinar = makeSchedule(month(day.slice(0, 7)))[day].find((it) =>
      /Waqf-e-Nau.*Webinar/.test(it.event.title),
    );
    assert.equal(webinar.when, '8:00 PM EDT');
    assert.equal(webinar.event.timeLabel, webinar.when);
    assert.equal(instant(day, webinar.event.startTime).getUTCHours(), 0);
    assert.ok(calendarText([webinar.event], 'Events').includes('DTSTART:' + utc));
    assert.doesNotMatch(webinar.event.notes, /7:00 PM/);
  }
  assert.equal(clock({ title: 'Committee Meeting' }), 'Time to be announced');
  assert.equal(clock({ title: 'Memorial Day', federalHoliday: true }), 'All day');
});
test('Range, daily and hidden-date exports respect date boundaries', () => {
  const doc = month('2027-06');
  const jalsa = (daily) => rangeEvents(doc, 'All', daily).filter((e) => e.title.includes('Jalsa Salana USA'));
  assert.equal(jalsa(true).length, 3);
  assert.equal(jalsa(false).length, 1);
  assert.match(calendarText(jalsa(false), 'June'), /DTSTART;VALUE=DATE:20270625\r\nDTEND;VALUE=DATE:20270628/);
  doc.settings.hiddenMeta.usaJamaatOccurrences = ['usa-jamaat-2027-068@2027-06-26'];
  assert.equal(jalsa(false).length, 2);
});
test('Subscription contains only the curated schedule, with one UID per event', () => {
  const file = readFileSync(new URL('../calendar.ics', import.meta.url), 'utf8');
  const ids = [...file.matchAll(/^UID:(.+)$/gm)].map((m) => m[1]);
  assert.equal(ids.length, 159);
  assert.ok(!ids.some((id) => /^buffalo-tahir-2026-2027-2027-/.test(id)));
  assert.equal(new Set(ids).size, 159);
  assert.doesNotMatch(file, /national a+mila meeting|Buffalo Bills|Buffalo Sabres/i);
  assert.ok(file.split(/\r?\n/).every((l) => Buffer.byteLength(l) <= 75));
  assert.ok(games.some((row) => row[0] === 'nfl' && row[3] === '2027-01-03' && row[4] === '13:00'));
  assert.equal(games.filter((row) => row[0] === 'nhl' && row[3].startsWith('2027-01-')).length, 15);
});
