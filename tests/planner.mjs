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
    weekdayWarning({
      title: 'Christmas',
      weekdayText: 'Fri',
      startDate: '2027-12-25',
      endDate: '2027-12-25',
    }),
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
  assert.match(
    calendarText(jalsa(false), 'June'),
    /DTSTART;VALUE=DATE:20270625\r\nDTEND;VALUE=DATE:20270628/,
  );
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

import {
  parseLine,
  weekdayDates,
  changesSince,
  publicList,
  checks,
  inherited,
} from '../app/static/js/features/planning.js';
import { reconcile } from '../app/static/js/storage/merge.js';
import { normalizeEvent } from '../app/static/js/models/event-model.js';

test('Desk import validates dates and previews ordinal weekdays across months', () => {
  assert.deepEqual(parseLine('2/19, 2:30 PM, Friday talk', '2027-01'), {
    day: '2027-02-19',
    time: '14:30',
    title: 'Friday talk',
    invalid: false,
  });
  for (const line of ['2/29 14:45 Invalid', '2/12 25:00 Late', 'No date'])
    assert.ok(parseLine(line, '2027-01').invalid);
  assert.deepEqual(weekdayDates('2027-01-01', 0, [1, 3]), [
    '2027-01-03',
    '2027-01-17',
    '2027-02-07',
    '2027-02-21',
    '2027-03-07',
    '2027-03-21',
  ]);
  assert.deepEqual(weekdayDates('2027-01-01', 5, [-1], 3), ['2027-01-29', '2027-02-26', '2027-03-26']);
  assert.deepEqual(
    inherited({ source: 'page 7', parent: 'other', cancelled: true, log: [], national: 'id' }),
    { source: 'page 7' },
  );
});

test('Preflight includes buffers, transit, duplicates and tray. Release records exclude private material', () => {
  const doc = month('2027-01'),
    day = '2027-01-13';
  doc.settings.showUsaJamaat = false;
  doc.events = [
    ['Alpha', '10:00', 'Baitul Majeed'],
    ['Setup', '11:05', 'Baitul Majeed'],
    ['Travel', '12:20', 'Masjid Mahdi'],
    ['Travel', '12:20', 'Masjid Mahdi'],
    ['Secret', '14:00', ''],
  ].map(([title, startTime, location], i) =>
    normalizeEvent({
      id: String(i),
      title,
      startTime,
      startDate: day,
      endDate: day,
      location,
      info: { room: 'Main', source: 'Private reference' },
      visibility: i === 4 ? 'private' : 'public',
    }),
  );
  doc.unscheduled = [{ title: 'Off grid' }];
  const issues = checks(doc, { before: 10, travel: 30 })
    .map((r) => r.reason)
    .join('|');
  for (const expected of ['Room overlap', 'Travel', 'Possible duplicate', 'Needs a date', 'Missing venue'])
    assert.ok(issues.includes(expected));
  const old = publicList(doc, 'All');
  assert.doesNotMatch(JSON.stringify(old), /Secret|Private reference|Off grid/);
  doc.events[0].startTime = '09:00';
  doc.events[1].info.cancelled = true;
  doc.events.splice(2, 1);
  const kinds = changesSince(old, publicList(doc, 'All')).map((c) => c.kind);
  assert.deepEqual(kinds, ['Rescheduled', 'Cancelled', 'Removed']);
});

test('Merge competing event fields and retain independent edits and additions', () => {
  const base = { events: [{ id: 'a', title: 'Before', location: 'A' }] };
  const local = {
    events: [
      { id: 'a', title: 'Local', location: 'A' },
      { id: 'b', title: 'Extra' },
    ],
  };
  const remote = { events: [{ id: 'a', title: 'Remote', location: 'B' }] };
  const { list, doc } = reconcile(base, local, remote, ['mine']);
  assert.equal(list.length, 1);
  assert.deepEqual(doc.events, [{ id: 'a', title: 'Local', location: 'B' }, local.events[1]]);
  assert.equal(reconcile(base, local, remote, ['server']).doc.events[0].title, 'Remote');
});

import {
  openIssues,
  visibilityReport,
  adjustTime,
  quickDraft,
  shiftClashes,
} from '../app/static/js/features/workflow.js';
import { bundle } from '../app/static/js/features/package.js';

test('Quick entry uses the venue book and time offsets do not silently roll over', () => {
  const d = quickDraft('2027-01-12', '6 pm Family night @Mahdi', [{ name: 'Masjid Mahdi', room: 'Hall' }]);
  assert.equal(d.startTime, '18:00');
  assert.equal(d.location, 'Masjid Mahdi');
  assert.equal(d.title, 'Family night');
  assert.equal(quickDraft('2027-01-12', '25:30 Visit', []), null);
  assert.equal(adjustTime('19:15', 30), '19:45');
  assert.equal(adjustTime('23:45', 30), null);
  assert.equal(adjustTime('00:00', -5), null);
});
test('Monthly exceptions expire with changed event details and private events stay separate', () => {
  const doc = month('2027-01'),
    day = '2027-01-12';
  doc.settings.showUsaJamaat = false;
  doc.events = ['A', 'B'].map((title, i) =>
    normalizeEvent({
      title,
      id: 'row' + i,
      startDate: day,
      endDate: day,
      startTime: '09:00',
      visibility: i ? 'private' : 'public',
    }),
  );
  const issue = openIssues(doc, {}).find((x) => x.it?.event.id === 'row0' && x.reason === 'Missing venue');
  doc.settings.acceptedChecks = { [issue.key]: { stamp: issue.stamp } };
  assert.ok(!openIssues(doc, {}).some((x) => x.key === issue.key));
  doc.events[0].title = 'New event';
  assert.ok(openIssues(doc, {}).some((x) => x.key === issue.key));
  const audit = visibilityReport(doc, 'All');
  assert.ok(audit.Private.some((x) => x.event.id === 'row1'));
  assert.ok(!audit.Included.some((x) => x.event.id === 'row1'));
  assert.equal(shiftClashes(makeSchedule(doc), issue.it, day, {}).length, 1);
});
test('Pack differently named downloadable files in one archive', async () => {
  const blob = new Blob(['example']);
  const zip = await bundle([
    { name: 'a.pdf', blob },
    { name: 'a.png', blob },
  ]);
  assert.equal(zip.type, 'application/zip');
  const v = new DataView(await zip.arrayBuffer());
  assert.equal(v.getUint16(zip.size - 12, true), 2);
  await assert.rejects(
    bundle([
      { name: 'a.pdf', blob },
      { name: 'a.pdf', blob },
    ]),
  );
});

import { packWeek, programFor, singleDay, sliceInfo } from '../app/static/js/features/program.js';
function programMonth() {
  const doc = month('2027-03');
  doc.settings.showUsaJamaat = false;
  doc.events = [
    normalizeEvent({
      id: 'weekend',
      title: 'Training weekend',
      startDate: '2027-03-13',
      endDate: '2027-03-16',
      location: 'Main hall',
      info: {
        program: {
          layout: 'daily',
          theme: 'plum',
          pattern: 'dots',
          days: {
            0: { start: '18:00', activity: 'Arrivals' },
            1: { start: '11:00', activity: 'Lecture', venue: 'Library' },
            2: { start: '09:30', activity: 'Prepare materials', venue: 'Private office', private: true },
            3: { start: '10:00', activity: 'Closing', cancelled: true },
          },
        },
      },
    }),
  ];
  return doc;
}
test('Program dates keep local times over DST and cancel only the selected day', () => {
  const doc = programMonth();
  const rows = makeSchedule(doc);
  assert.match(rows['2027-03-13'][0].when, /6:00 PM EST/);
  assert.match(rows['2027-03-14'][0].when, /11:00 AM EDT/);
  assert.equal(rows['2027-03-14'][0].location, 'Library');
  assert.equal(rows['2027-03-15'][0].session.private, true);
  assert.equal(rows['2027-03-16'][0].cancelled, true);
  assert.equal(publicList(doc, 'All').filter((x) => x.cancelled).length, 1);
  assert.doesNotMatch(JSON.stringify(publicList(doc, 'All')), /Private office|Prepare materials/);
  const text = calendarText(rangeEvents(doc, 'All'), 'Public');
  assert.doesNotMatch(text, /Private office|Prepare materials/);
  assert.match(text, /Lecture/);
  assert.match(text, /Cancelled/);
});
test('Moving retains relative day details, resizing keeps values on their calendar dates', () => {
  const doc = programMonth(),
    e = doc.events[0];
  const trim = sliceInfo(e, '2027-03-14', '2027-03-15');
  assert.deepEqual(Object.keys(trim.program.days), ['0', '1']);
  assert.equal(trim.program.days[0].activity, 'Lecture');
  assert.equal(trim.program.days[1].private, true);
  assert.equal(sliceInfo(e, '2027-03-10', '2027-03-16').program.days[4].activity, 'Lecture');
  assert.equal(singleDay(e, '2027-03-15').visibility, 'private');
  assert.equal(singleDay(e, '2027-03-15').info.program, undefined);
  e.startDate = '2027-03-20';
  e.endDate = '2027-03-23';
  assert.equal(makeSchedule(doc)['2027-03-21'][0].session.activity, 'Lecture');
});
test('Layouts and key numbers belong to events, with the same reference across weeks', () => {
  const doc = programMonth(),
    e = doc.events[0];
  e.info.program.layout = 'key';
  doc.events.push(normalizeEvent({ ...e, id: 'key2', title: 'More', startDate: '2027-03-14' }));
  doc.events.push(
    normalizeEvent({
      ...e,
      id: 'banner',
      title: 'Campaign',
      info: { program: { layout: 'banner', theme: 'cedar', pattern: 'double' } },
    }),
  );
  const rows = makeSchedule(doc);
  const key = (day, id) => rows[day].find((it) => it.event.id === id).keyNumber;
  assert.equal(key('2027-03-13', 'weekend'), 1);
  assert.equal(key('2027-03-16', 'weekend'), 1);
  assert.equal(key('2027-03-16', 'key2'), 2);
  assert.equal(key('2027-03-15', 'banner'), undefined);
  assert.equal(programFor(doc.events[2]).theme, 'cedar');
  assert.equal(programFor(doc.events[2]).pattern, 'double');
});
test('Overlapping runs reserve separate tracks and release space for the next event', () => {
  const runs = [
    [0, 2],
    [1, 4],
    [1, 5],
    [3, 5],
    [6, 6],
  ].map(([col, last], i) => ({ col, last, item: { seriesKey: String(i) } }));
  packWeek(runs);
  assert.deepEqual(
    runs.map((r) => r.lane),
    [0, 1, 2, 0, 0],
  );
});

import { shiftedDays, numberKeys } from '../app/static/js/features/program.js';
test('Session privacy, breaks and cancellations survive the public schedule and calendar file', () => {
  const doc = programMonth(),
    days = doc.events[0].info.program.days;
  days[0].more = [
    { start: '20:00', activity: 'Dinner', cancelled: true },
    { private: true, activity: 'Staff instructions', venue: 'No public access' },
  ];
  days[1].gap = true;
  const list = publicList(doc, 'All');
  const raw = JSON.stringify(list);
  assert.doesNotMatch(raw, /Staff instructions|No public access|Lecture|Private office/);
  assert.ok(list.find((x) => x.title.includes('Dinner')).cancelled);
  assert.equal(list.filter((x) => x.day === '2027-03-13').length, 2);
  const file = calendarText(rangeEvents(doc, 'All'), 'Test');
  assert.doesNotMatch(file, /Staff instructions|No public access|Lecture|Private office/);
  assert.match(file, /Dinner/);
  assert.equal(singleDay(doc.events[0], '2027-03-13').info.program.days[0].more.length, 2);
});
test('Overnight timing keeps the two time zones across the spring transition', () => {
  const doc = programMonth(),
    e = doc.events[0];
  Object.assign(e, { startTime: '18:00', endTime: '12:00', allDay: false });
  Object.assign(e.info.program, { timing: 'continuous', days: {} });
  const list = publicList(doc, 'All');
  assert.match(list[0].when, /6:00 PM EST/);
  assert.match(list.at(-1).when, /12:00 PM EDT/);
  assert.equal(list.filter((x) => x.title.includes('Arrival')).length, 1);
  assert.equal(list.filter((x) => x.title.includes('Departure')).length, 1);
  const rows = rangeEvents(doc, 'All');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].endDate, '2027-03-16');
});
test('Reference reservations survive missing entries and stay separate by audience', () => {
  const doc = programMonth(),
    e = doc.events[0];
  e.info.program.layout = 'key';
  doc.settings.shared = { references: { All: { 'event-weekend': 8, retired: 9 } } };
  const base = makeSchedule(doc);
  assert.deepEqual(numberKeys(base, doc.settings.shared.references.All), { 'event-weekend': 8, retired: 9 });
  doc.events.push({ ...e, id: 'early', startDate: '2027-03-01', endDate: '2027-03-02' });
  const rows = makeSchedule(doc);
  assert.equal(rows['2027-03-01'][0].keyNumber, 10);
  assert.equal(rows['2027-03-13'][0].keyNumber, 8);
  assert.equal(makeSchedule(doc, 'Unspecified')['2027-03-01'][0].keyNumber, 1);
});
test('Dropped dates require explicit mapping and conflicting sessions cannot overwrite each other', () => {
  const days = { 0: { activity: 'Workshop' }, 1: { gap: true }, 3: { private: true } };
  assert.deepEqual(shiftedDays(days, -1, 3).lost, [0]);
  assert.throws(() => shiftedDays(days, -1, 3, { 0: 0 }));
  const result = shiftedDays(days, -1, 3, { 0: 1 });
  assert.deepEqual(result.rows, { 0: { gap: true }, 1: { activity: 'Workshop' }, 2: { private: true } });
  assert.equal(result.lost.length, 0);
});
test('Style rules preserve manual choices, and fit changes are confined to a proof', () => {
  const doc = programMonth(),
    p = doc.events[0].info.program;
  doc.settings.styleRules = { local: { name: 'Weekend', pattern: 'dots' } };
  p.styled = false;
  const cell = (copy) => makeSchedule(copy)['2027-03-13'][0];
  assert.equal(cell(doc).paint.name, 'Weekend');
  assert.equal(cell({ ...doc, compact: { 'event-weekend': true } }).program.layout, 'key');
  assert.equal(cell(doc).program.layout, 'daily');
  p.styled = true;
  assert.equal(cell(doc).paint, null);
});

import {
  splitRows,
  joinRows,
  transfer,
  insertPaste,
  repeated,
  showSession,
  sessionIssue,
} from '../app/static/js/features/program-tools.js';
import { contrast } from '../app/static/js/ui/swatch.js';
import { ledgerFor, updateLedger, parts } from '../app/static/js/features/distribution.js';
test('Paste validates all dates and times and keeps overridden sessions', () => {
  const initial = { 0: { activity: 'Setup', private: true }, 2: { gap: true } };
  const r = insertPaste('2027-03-13\t10 PM\t1 AM\tVigil\tMain hall\tAtfal\tyes', initial, '2027-03-13', 4, [
    'Atfal',
  ]);
  assert.equal(r.next[0].more[0].end, '01:00');
  assert.equal(r.next[0].private, true);
  assert.deepEqual(joinRows(splitRows(r.next[0])), r.next[0]);
  assert.throws(
    () => insertPaste('2027-03-15\t13:00\t14:00\tReading', initial, '2027-03-13', 4, []),
    /break/,
  );
  assert.ok(sessionIssue({ start: '22:00', end: '01:00' }));
  const moved = transfer(r.next, 0, 1, 1, false);
  assert.equal(moved[1].audience, 'Atfal');
  assert.equal(moved[1].overnight, true);
  assert.equal(moved[0].private, true);
  assert.ok(!moved[0].more);
  assert.throws(() => transfer(r.next, 0, 1, 2, false), /cancelled/);
  assert.equal(transfer(r.next, 0, 0, 3, true)[3].private, true);
});
test('Repeats respect weekdays, weekends, exceptions and breaks', () => {
  const days = { 1: { cancelled: true }, 3: { gap: true }, 5: { activity: 'Trip' } };
  const r = repeated(days, '2027-03-13', 7, { activity: 'Morning' }, 'weekday');
  assert.deepEqual(r.changed, ['2027-03-15', '2027-03-17', '2027-03-19']);
  assert.deepEqual(repeated(r.next, '2027-03-13', 7, { activity: 'Afternoon' }, 'weekend').changed, [
    '2027-03-13',
  ]);
  assert.deepEqual(r.next[3], days[3]);
  assert.equal(r.next[5].activity, 'Trip');
});
test('Sessions filter individually and overnight dates cross the Eastern DST boundary', () => {
  const doc = programMonth(),
    e = doc.events[0];
  e.info.program.days = {
    0: {
      start: '22:00',
      end: '04:00',
      overnight: true,
      activity: 'Vigil',
      audience: 'All',
      more: [
        { activity: 'Cooking', audience: 'Atfal' },
        { activity: 'Reading', audience: 'Nasirat' },
        { private: true, activity: 'Private office', audience: 'All' },
      ],
    },
    1: { activity: 'Competition', audience: 'Nasirat' },
    2: { gap: true },
    3: { audience: 'Atfal', activity: 'End' },
  };
  const atfal = publicList(doc, 'Atfal');
  assert.equal(atfal.length, 3);
  assert.match(atfal[0].when, /10:00 PM EST.*Mar 14.*4:00 AM EDT/);
  assert.doesNotMatch(JSON.stringify(atfal), /Competition|Reading|Private office/);
  assert.doesNotMatch(JSON.stringify(publicList(doc, 'Nasirat')), /Cooking|Private office/);
  const text = calendarText(rangeEvents(doc, 'Atfal'), 'Evening');
  assert.match(text, /DTSTART:20270314T030000Z/);
  assert.match(text, /DTEND:20270314T080000Z/);
});
test('Highlights preserve exceptions, use active day numbers and support week-only keys', () => {
  const doc = programMonth(),
    e = doc.events[0];
  e.startTime = '10:00';
  Object.assign(e.info.program, {
    layout: 'highlights',
    numbering: 'active',
    once: true,
    days: { 1: { venue: 'Library' }, 2: { gap: true }, 3: { start: '11:00' } },
  });
  const rows = makeSchedule(doc, 'All');
  assert.equal(rows['2027-03-16'][0].dayNumber, 3);
  assert.equal(rows['2027-03-16'][0].activeTotal, 3);
  assert.equal(showSession(rows['2027-03-14'][0]), true);
  assert.equal(rows['2027-03-14'][0].printDetail, 'Library');
  assert.match(rows['2027-03-16'][0].printDetail, /11:00 AM EDT/);
  assert.deepEqual(Object.keys(makeSchedule({ ...doc, weekDays: ['2027-03-16'] })), ['2027-03-16']);
});
test('Pattern contrast considers the patterned region and protected text', () => {
  const p = { color: '#eeeeee', pattern: 'dots', place: 'whole', strength: 45 };
  assert.equal(contrast(p).ink, '#102039');
  assert.ok(contrast({ ...p, clearance: 12 }).ratio > contrast(p).ratio);
  assert.equal(contrast({ ...p, color: '#001233' }).ink, 'white');
});
test('Partial distribution preserves all unselected PDFs and audiences', () => {
  const first = {
    id: '1',
    name: 'Jan1',
    copies: ['Atfal', 'Nasirat'].map((filter) => ({ filter, settings: { format: 'pair' } })),
  };
  const prior = ledgerFor({ fileId: '1' }, [first]);
  const next = { ...first, id: '2', name: 'Jan2' };
  const changed = updateLedger(
    prior,
    next,
    parts(next).filter((x) => x.key === 'Atfal|png'),
    '2027-01-02',
  );
  assert.equal(changed['Atfal|png'].revision, 2);
  assert.equal(changed['Atfal|png'].fileId, '2');
  for (const key of ['Atfal|pdf', 'Nasirat|png', 'Nasirat|pdf']) assert.equal(changed[key].fileId, '1');
});

import { teamMarks } from '../app/static/js/features/team-marks.js';
test('Buffalo matchups have two embedded logos and use the correct league', () => {
  for (const [league, , , , , opponent] of games) {
    const marks = teamMarks({ league, opponent });
    assert.equal(marks.length, 2, league + ' ' + opponent);
    assert.ok(marks.every((m) => m.src.startsWith('data:image/png;base64,iVBOR')));
    assert.equal(marks[0].name, league === 'nhl' ? 'Sabres' : 'Bills');
  }
  const jets = (league) => teamMarks({ league, opponent: 'Jets' })[1].src;
  assert.ok(jets('nfl') !== jets('nhl'));
  assert.equal(teamMarks({ league: 'nfl', opponent: 'TBD' }).length, 1);
});

import {
  importRows,
  updatedFields,
  scopeRule,
  matchesRule,
  conflictDate,
  printOrder,
  rememberRemoval,
  configureRules,
} from '../app/static/js/features/month14.js';
import { delayDay, rotateWeeks } from '../app/static/js/features/timeline14.js';
import { gameLabel } from '../app/static/js/features/team-marks.js';
import { fillTone } from '../app/static/js/ui/swatch.js';
test('Print order only affects its selected day and keeps time order in the agenda', () => {
  const d = programMonth(),
    day = '2027-03-13';
  const a = { seriesKey: 'a' },
    b = { seriesKey: 'b' },
    list = [a, b];
  d.settings.dayOrder = { [day]: ['b', 'a'] };
  assert.deepEqual(printOrder(d, day, list), [b, a]);
  assert.deepEqual(printOrder(d, '2027-03-14', list), [a, b]);
  assert.deepEqual(list, [a, b]);
});
test('Revised organizer list resolves stable IDs and only updates selected fields', () => {
  const d = programMonth(),
    e = d.events[0];
  Object.assign(e.info, { list14: 'Test', importKey: 'Test / A' });
  e.visibility = 'private';
  const row = 'A\t2027-03-14\t15:30\tNew name\tBuilding';
  const plan = importRows(row, d, 'Test');
  assert.ok(plan.rows[0].exact);
  const next = updatedFields(e, plan.rows[0], ['day', 'title']);
  assert.equal(next.startDate, '2027-03-14');
  assert.equal(next.endDate, '2027-03-17');
  assert.equal(next.visibility, 'private');
  assert.equal(next.location, 'Main hall');
  assert.equal(next.title, 'New name');
  assert.deepEqual(next.info, e.info);
  assert.equal(importRows(row.replace('A\t', 'B\t'), d, 'Test').missing.length, 1);
  assert.throws(() => importRows(row + '\n' + row, d, 'Test'));
  assert.throws(() => importRows(row.replace('15:30', '26:10'), d, 'Test'));
});
test('Exclusions honor calendar years, exceptions and frozen months', () => {
  const doc = programMonth(),
    e = doc.events[0];
  e.info.importKey = 'Test / A';
  const r = scopeRule('Test / A', 'A', e.startDate, 'year', '', ['2027-03-14']);
  assert.ok(!matchesRule(r, r.key, '2028-01-01'));
  assert.ok(!matchesRule(r, 'B', '2027-04-03'));
  configureRules([r]);
  try {
    assert.ok(!makeSchedule(doc)[e.startDate]?.length);
    assert.equal(makeSchedule(doc)['2027-03-14'].length, 1);
    doc.settings.approved = true;
    doc.settings.frozenRules = [];
    assert.equal(makeSchedule(doc)[e.startDate].length, 1);
  } finally {
    configureRules([]);
  }
});
test('Eligible date skips blocked weekdays and weekends', () => {
  assert.equal(
    conflictDate('2027-01-01', new Map([['2027-01-01', 'Holiday']]), new Map([['2027-01-04', 'Break']])).next,
    '2027-01-05',
  );
});
test('Restoring an event uses an independent copy with all session details', () => {
  const d = programMonth();
  rememberRemoval(d, d.events[0]);
  d.events[0].info.program.days[0].activity = 'Changed';
  assert.equal(d.settings.removed14[0].event.info.program.days[0].activity, 'Arrivals');
});
test('Timeline respects pinned starts, exact time, parallel tracks and overlap review', () => {
  const d = {
    start: '10:00',
    end: '11:15',
    track: 'A',
    more: [
      { start: '10:00', end: '11:00', track: 'B' },
      { start: '11:30', end: '12:00' },
      { start: '12:25', end: '13:00', fixed: true },
      { start: '14:00' },
    ],
  };
  const r = delayDay(d, {}, 0, '10:12', true);
  assert.equal(r.gap, 13);
  assert.equal(r.changes.length, 2);
  assert.equal(r.updated.more[1].start, '11:42');
  assert.equal(r.updated.more[0].start, '10:00');
  assert.equal(r.updated.more[3].start, '14:00');
  assert.deepEqual(r.warnings, []);
  assert.ok(delayDay(d, {}, 0, '10:30', true).warnings.length);
  assert.throws(() => delayDay(d, {}, 3, '11:30', true));
  assert.equal(d.start, '10:00');
});
test('A full week off can pause or advance alternating weeks', () => {
  const days = {};
  for (let i = 7; i < 14; i++) days[i] = { gap: true };
  const run = (pause) => rotateWeeks(days, 21, { activity: 'A' }, { activity: 'B' }, pause, [1], 1).next;
  assert.equal(run(true)[14].activity, 'B');
  assert.equal(run(false)[14].activity, 'A');
  assert.ok(run(false)[7].gap);
  assert.ok(!run(true)[1]);
});
test('Program tracks include shared sessions once and exclude private ones in itineraries', () => {
  const d = programMonth();
  d.community = true;
  d.events[0].info.program.days[0] = {
    track: 'A',
    audience: 'Atfal',
    activity: 'Robotics',
    more: [
      { track: 'N', audience: 'Nasirat', activity: 'Writing' },
      { activity: 'Meal', audience: 'All' },
      { activity: 'Staff', private: true, audience: 'All' },
    ],
  };
  const pick = (who) => makeSchedule(d, who)['2027-03-13'][0].sessions.map((s) => s.activity);
  assert.deepEqual(pick('Atfal'), ['A · Robotics', 'Meal']);
  assert.deepEqual(pick('Nasirat'), ['N · Writing', 'Meal']);
  assert.deepEqual(pick('All'), ['A · Robotics', 'N · Writing', 'Meal']);
});
test('Color treatments preserve hue and use contrasting text on outlines', () => {
  const p = { color: '#006858', pattern: 'chevrons' };
  assert.deepEqual(fillTone(p), [0, 104, 88]);
  assert.deepEqual(fillTone({ ...p, treatment: 'outline' }), [255, 255, 255]);
  assert.ok(fillTone({ ...p, treatment: 'tint' })[1] > 220);
  assert.equal(contrast({ ...p, treatment: 'outline' }).ink, '#102039');
});
test('Compact matchups use league-specific opponent abbreviations', () => {
  const label = (league) =>
    gameLabel({ gameLook: 'compact', event: { league, opponent: 'Jets', title: 'Buffalo at Jets' } });
  assert.equal(label('nfl'), 'BUF @ NYJ');
  assert.equal(label('nhl'), 'BUF @ WPG');
});
test('Mixed deliveries track weekly images independently of monthly PNG', () => {
  const f = {
    copies: ['weeks', 'pdf'].map((format) => ({
      filter: 'Atfal',
      weeklyOnly: format === 'weeks',
      settings: { format },
    })),
  };
  assert.deepEqual(
    parts(f).map((x) => x.key),
    ['Atfal|weeks', 'Atfal|pdf'],
  );
});

import { comparison, parseBlock, swapPlan } from '../app/static/js/features/month15.js';
import {
  linkedSchedule,
  refreshLinks,
  blockTransfer,
  trackText,
} from '../app/static/js/features/program15.js';
import { styleKey, overlaps15, suggestions15 } from '../app/static/js/features/style15.js';
import { suggestedBreak, reminder15 } from '../app/static/js/features/layout15.js';
test('Organizer-only, local and conflicting changes are classified separately', () => {
  const base = { title: 'Youth', day: '2027-03-11', time: '16:00', location: 'Room A' };
  const entry = { ...base, id: 'A', source: 'Spring', title: 'Youth group', time: '17:00' };
  const local = {
    title: 'Young adults',
    startDate: base.day,
    startTime: base.time,
    location: 'Room B',
    info: { importKey: 'A', list14: entry.source, lastImport15: base },
  };
  const diff = comparison(local, entry);
  assert.deepEqual(
    diff.filter((x) => x.accept).map((x) => x.key),
    ['time'],
  );
  assert.deepEqual(
    diff.filter((x) => x.conflict).map((x) => x.key),
    ['title'],
  );
  assert.ok(diff.find((x) => x.key === 'location' && !x.accept && !x.conflict));
  assert.ok(comparison(local, { ...entry, source: 'Other' }).every((x) => !x.accept));
});
test('Cell rectangles respect visible boundaries, AM/PM and invalid hours', () => {
  assert.deepEqual(
    parseBlock('Room\t1:30 pm\t7 PM\r\nLab\t9 AM\t12 PM', 0, 1, 2).map((c) => c.v),
    ['Room', '13:30', '19:00', 'Lab', '09:00', '12:00'],
  );
  assert.throws(() => parseBlock('Room\nLab', 1, 1, 2));
  assert.throws(() => parseBlock('25:60', 0, 2, 1));
  assert.throws(() => parseBlock('A\t10 AM\nB', 0, 1, 5));
});
test('Swap preserves program duration, theme and linked reminders, rejects leaving month', () => {
  const e = programMonth().events[0];
  const a = { event: e, occurrenceDate: e.startDate },
    b = { event: { id: 'b', startDate: '2027-03-20', endDate: '2027-03-20' }, occurrenceDate: '2027-03-20' };
  const child = { id: 'child', startDate: '2027-03-10', endDate: '2027-03-10', info: { parent: e.id } };
  const { targets, linked } = swapPlan(a, b, '2027-03', [e, b.event, child]);
  assert.equal(targets[0].next.endDate, '2027-03-23');
  assert.equal(targets[0].next.info.program.theme, 'plum');
  assert.equal(linked[0].next.startDate, '2027-03-17');
  assert.equal(targets[1].next.startDate, e.startDate);
  assert.throws(() => swapPlan(a, { ...b, occurrenceDate: '2027-03-30' }, '2027-03', []));
});
test('Link refresh protects date-specific changes and fixed hours', () => {
  const rows = {
    0: { start: '09:00', venue: 'Main', more: [{ start: '15:00', activity: 'Meal' }] },
    14: { start: '10:00', fixed: true },
  };
  const saved = linkedSchedule(rows, 0, [7, 14], 'a').next;
  saved[7].venue = 'Annex';
  saved[0].start = '08:30';
  saved[0].venue = 'Hall';
  saved[0].more[0].activity = 'Tea';
  const updated = refreshLinks(saved);
  assert.deepEqual(updated.updates, [7, 14]);
  assert.equal(updated.next[7].start, '08:30');
  assert.equal(updated.next[7].venue, 'Annex');
  assert.equal(updated.next[7].more[0].activity, 'Tea');
  assert.equal(updated.next[14].start, '10:00');
  assert.equal(updated.next[14].venue, 'Hall');
  assert.deepEqual(refreshLinks(updated.next).updates, []);
});
test('Copy and move retain session spacing, block fixed sessions including overnight', () => {
  const rows = {
    0: { start: '12:30', end: '13:30', track: 'A', more: [{ start: '13:50', end: '14:30', track: 'B' }] },
    2: { start: '11:00', end: '12:00', fixed: true },
  };
  const go = (k, t, copy) => blockTransfer(rows, {}, 0, [0, 1], k, t, copy).next;
  const result = go(1, '09:00', false);
  assert.ok(result[0].gap);
  assert.equal(result[1].more[0].start, '10:20');
  assert.equal(result[1].more[0].end, '11:00');
  assert.equal(result[1].more[0].track, 'B');
  assert.deepEqual(go(1, '09:00', true)[0], rows[0]);
  assert.throws(() => go(2, '10:00', false), /Fixed time/);
  rows[2].start = '00:10';
  assert.throws(() => go(1, '22:30', false), /Fixed time/);
});
test('Simultaneous tracks share hours only while they match, with shared meals separate', () => {
  const when = '7 PM–8 PM EST',
    a = { track: 'A', startTime: '19:00', endTime: '20:00', activity: 'Art', when, location: 'Hall A' },
    b = { ...a, track: 'B', location: 'Hall B' },
    meal = { when, detail: 'Dinner' };
  const text = trackText([a, b, meal]);
  assert.equal(text.split(when).length, 2);
  assert.match(text, /Hall A.*\n.*Hall B\nDinner/);
  assert.equal(trackText([a, { ...b, when: 'Later' }, meal]), null);
});
test('Only active dates and public milestones survive in a nonconsecutive program', () => {
  const doc = programMonth(),
    e = doc.events[0];
  doc.community = true;
  Object.assign(e.info.program, {
    separate15: true,
    numbering: 'active',
    lane15: 3,
    days: {
      0: { milestone15: 'Open' },
      1: { gap: true, unused15: true },
      2: { private: true, milestone15: 'Staff' },
      3: { milestone15: 'Close' },
    },
  });
  const rows = makeSchedule(doc);
  assert.equal(rows[e.startDate][0].milestone15, 'Open');
  assert.ok(!rows['2027-03-14']?.length);
  assert.ok(!rows['2027-03-15']?.[0]?.milestone15);
  assert.equal(rows[e.endDate][0].dayNumber, 2);
  const runs = [
    { item: rows[e.startDate][0], col: 0, last: 4, desired: 2 },
    { item: { seriesKey: 'other' }, col: 0, last: 3 },
  ];
  packWeek(runs);
  assert.deepEqual(
    runs.map((x) => x.lane),
    [2, 0],
  );
});
test('Locked colors stay fixed and identical styles group independently of label', () => {
  const a = { color: '#006858', pattern: 'stripes', name: 'First' },
    b = { color: '#663388', pattern: 'dots' };
  assert.equal(styleKey(a), styleKey({ ...a, name: 'Other' }));
  assert.notEqual(styleKey(a), styleKey({ ...a, inkPattern: 'dots' }));
  const graph = overlaps15({ x: [{ seriesKey: 'a' }, { seriesKey: 'b' }], y: [{ seriesKey: 'c' }] });
  const out = suggestions15(
    graph,
    new Map([
      ['a', a],
      ['b', a],
    ]),
    new Set(['a']),
    [a, b],
  );
  assert.equal(out.get('a'), a);
  assert.equal(out.get('b').color, b.color);
  assert.ok(!out.has('c'));
});
test('Page splits use whole weeks and protected details keep the public room and hours', () => {
  const doc = programMonth(),
    e = doc.events[0];
  doc.community = true;
  const id = makeSchedule(doc)[e.startDate][0].seriesKey;
  doc.fit15 = { [id]: ['title', 'time', 'room', 'appendix'] };
  e.info.short = 'Abbrev';
  e.info.room = 'Room 42';
  doc.compact = { [id]: 'Compact' };
  const rows = makeSchedule(doc),
    it = rows[e.startDate][0];
  assert.equal(it.short, e.title);
  assert.match(it.printDetail, /6:00 PM EST.*Room 42.*itinerary/);
  assert.doesNotMatch(it.printDetail, /Arrivals/);
  assert.match(reminder15(it, 'Mar 13'), /Mar 13.*6:00 PM EST.*Main hall/);
  assert.equal(
    suggestedBreak(
      Array.from({ length: 28 }, (_, i) => String(i)),
      {},
    ),
    14,
  );
});

import {
  exceptionPlan,
  rebind16,
  expected16,
  conflict16,
  message16,
} from '../app/static/js/features/month16.js';
import { exchange16, recalc16, makeup16, shade16 } from '../app/static/js/features/session16.js';
import { confirmed16, month16, facts16, compare16 } from '../app/static/js/features/output16.js';
import { faint16 } from '../app/static/js/ui/swatch.js';
test('Workspace parses local instructions, rejects ambiguous dates and preserves breaks', () => {
  assert.equal(message16('Move Family Night to July 16 at 6 PM.', '2027-07').time, '18:00');
  assert.throws(() => message16('Move Family Night to 7/2/27', '2027-07'));
  assert.throws(() => message16('Move Family Night to February 31', '2027-02'));
  const [a, b] = expected16({}, '2027-01', {
    title: 'Camp',
    weekday: 6,
    count: 2,
    decisions: { '2027-01-02': 'Planned break' },
  });
  assert.equal(a.status, 'Planned break');
  assert.equal(b.status, 'Missing');
});
test('Weekly skips and cancellations follow calendar dates or meeting numbers', () => {
  const d = programMonth(),
    e = d.events[0];
  Object.assign(e, {
    startDate: '2027-03-05',
    endDate: '2027-03-26',
    recurrenceType: 'weekly',
    recurrenceWeekdays: ['5'],
    info: { skip16: { '2027-03-12': 'skip', '2027-03-19': 'cancel' } },
  });
  const next = {
    ...structuredClone(e),
    startDate: '2027-03-06',
    endDate: '2027-03-27',
    recurrenceWeekdays: ['6'],
  };
  assert.equal(exceptionPlan(e, next).length, 2);
  assert.equal(
    rebind16(e, next, d, () => true),
    true,
  );
  d.events = [next];
  const rows = makeSchedule(d);
  assert.equal(rows['2027-03-13']?.length || 0, 0);
  assert.equal(rows['2027-03-20'][0].cancelled, true);
  assert.equal(rows['2027-03-27'][0].cancelled || false, false);
  const back = structuredClone(e),
    answers = [false, false, true];
  back.info = structuredClone(next.info);
  rebind16(next, back, d, () => answers.shift());
  assert.equal(back.info.skip16['2027-03-20'], 'cancel');
});
test('Closures include setup without blocking adjacent rooms', () => {
  const x = {
    event: { startTime: '16:10', endTime: '17:00', location: 'Mosque', info: { room: 'Main hall' } },
  };
  const c = { room: 'Main hall', start: '13:00', end: '16:00' };
  assert.equal(conflict16(x, c, { before: 15 }), true);
  assert.equal(conflict16(x, c, { before: 10 }), false);
  assert.equal(conflict16(x, { ...c, room: 'Library' }, { before: 15 }), false);
});
test('Independent confirmation masks tentative details on public grids and itineraries', () => {
  const doc = programMonth(),
    e = doc.events[0];
  doc.community = true;
  e.info.roomWait16 = true;
  let x = makeSchedule(doc)['2027-03-14'][0];
  assert.match(x.when, /11:00 AM EDT/);
  assert.doesNotMatch(x.detail, /Library/);
  assert.match(x.detail, /Room to be announced/);
  assert.equal(confirmed16(x), false);
  e.info.roomWait16 = false;
  e.info.timeWait16 = true;
  x = makeSchedule(doc)['2027-03-14'][0];
  assert.equal(x.session.startTime, '');
  assert.doesNotMatch(x.detail, /11:00/);
  assert.match(x.detail, /Library/);
  assert.equal(e.info.program.days[1].start, '11:00');
});
test('Shared sessions appear once and day metadata is private by default for hidden sessions', () => {
  const doc = programMonth(),
    d = doc.events[0].info.program.days;
  doc.community = true;
  Object.assign(d[1], {
    audience: 'Atfal',
    also16: ['Nasirat'],
    window16: { Arrival: { startTime: '09:00', endTime: '09:30' } },
    phase16: { name: 'Study' },
  });
  d[2].phase16 = { name: 'Staff only' };
  d[2].accent16 = { label: 'Private office' };
  for (const f of ['All', 'Atfal', 'Nasirat']) {
    const x = makeSchedule(doc, f)['2027-03-14'][0];
    assert.equal(x.sessions.length, 1);
    assert.match(x.windows16[0].when, /EDT/);
    assert.equal(x.phase16.name, 'Study');
  }
  assert.equal(makeSchedule(doc, 'Lajna')['2027-03-14'].length, 0);
  assert.equal(makeSchedule(doc)['2027-03-15'][0]?.accent16, undefined);
});
test('Agenda cards keep fixed rows on the original dates and links guard against cycles and overlaps', () => {
  const rows = {
    0: {
      activity: 'Talk',
      start: '10:00',
      end: '11:00',
      uid16: 'a',
      more: [
        { activity: 'Lunch', after16: { id: 'a', gap: 15, duration: 30 } },
        { activity: 'Pickup', fixed: true, start: '12:00', end: '12:30' },
      ],
    },
    1: { activity: 'Games' },
  };
  const swapped = exchange16(rows, 0, 1);
  assert.equal(swapped[0].activity, 'Games');
  assert.equal(swapped[0].more[0].activity, 'Pickup');
  assert.equal(recalc16(swapped, {}).next[1].more[0].start, '11:15');
  rows[0].end = '11:20';
  assert.throws(() => recalc16(rows, {}), /Pickup/);
  rows[0].after16 = { id: 'a', gap: 0, duration: 10 };
  assert.throws(() => recalc16(rows, {}), /Circular/);
});
test('Makeup references follow a second change and keep the cancelled original', () => {
  const doc = programMonth(),
    p = doc.events[0].info.program;
  let id = 0;
  p.days = makeup16({ 0: { activity: 'Talk', start: '10:00' } }, 0, 0, 1, () => String(++id));
  assert.match(makeSchedule(doc)['2027-03-13'][0].detail, /Moved to Mar 14/);
  p.days = makeup16(p.days, 0, 0, 2);
  const rows = makeSchedule(doc);
  assert.match(rows['2027-03-13'][0].detail, /Moved to Mar 15/);
  assert.match(rows['2027-03-15'][0].detail, /Replaces Mar 13/);
  assert.equal(rows['2027-03-14'].length, 0);
});
test('Print colors and month boundaries use independent pattern ink and UTC month arithmetic', () => {
  assert.equal(faint16({ color: '#006858', pattern: 'dots', patternColor: '#006858', strength: 40 }), true);
  assert.equal(faint16({ color: '#006858', pattern: 'dots', patternColor: '#ffffff', strength: 45 }), false);
  assert.notEqual(shade16('#006858', 0), shade16('#006858', 1));
  assert.equal(month16('2027-12', 1), '2028-01');
});
test('File comparison detects missing venues, times and cancellation across agenda and itinerary', () => {
  const x = {
    event: { title: 'Talk' },
    when: '6 PM EDT',
    location: 'Hall',
    cancelled: true,
    seriesKey: 't',
    occurrenceKey: 't1',
    occurrenceDate: '2027-07-10',
  };
  const rows = { '2027-07-10': [x] },
    g = [{ targets: [{ key: 't1', day: x.occurrenceDate, fullText: 'Talk' }], inventory: { bands: [] } }];
  const a = facts16(rows, g),
    b = facts16(rows, g, [
      { key: 't', lines16: [{ day: x.occurrenceDate, text: 'Cancelled · 6 PM EDT · Hall' }] },
    ]);
  assert.match(compare16(b, a)[0], /Hall/);
  assert.match(compare16(b, a)[0], /Cancelled/);
  assert.deepEqual(compare16(a, a), []);
});
