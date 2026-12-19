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
test('Buffalo schedule takes precedence, breaks and conflicts survive month boundaries', () => {
  const jan = makeSchedule(month('2027-01'));
  assert.equal(
    jan['2027-01-10'].filter((i) => i.kind === 'Buffalo class' || i.kind === 'National schedule').length,
    1,
  );
  assert.equal(jan['2027-01-31'].find((i) => i.review).review, 'The God Summit');
  const mar = makeSchedule(month('2027-03'));
  assert.equal(mar['2027-03-01'].find((i) => i.kind === 'No classes').dayNumber, 22);
  assert.equal(mar['2027-03-09'].find((i) => i.title === 'Ramadan').dayNumber, 30);
  assert.equal(makeSchedule(month('2027-08'))['2027-08-07'].length, 7);
  assert.equal(rangeEvents(month('2027-09'), 'Tahir Academy').length, 3);
});
test('Time zones use Eastern wall time in the UI and the corresponding instant in calendar files', () => {
  assert.equal(clock({ startDate: '2027-01-23', startTime: '19:00' }), '7:00 PM EST');
  for (const day of ['2027-04-10', '2027-09-19']) {
    assert.equal(clock({ startDate: day, startTime: '19:00' }), '7:00 PM EDT');
    assert.equal(instant(day, '19:00').toISOString(), day + 'T23:00:00.000Z');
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
  assert.equal(ids.length, 178);
  assert.equal(new Set(ids).size, 178);
  assert.doesNotMatch(file, /national a+mila meeting|Buffalo Bills|Buffalo Sabres/i);
  assert.ok(file.split(/\r?\n/).every((l) => Buffer.byteLength(l) <= 75));
  assert.ok(games.some((row) => row[0] === 'nfl' && row[3] === '2027-01-03' && row[4] === '13:00'));
  assert.equal(games.filter((row) => row[0] === 'nhl' && row[3].startsWith('2027-01-')).length, 15);
});
