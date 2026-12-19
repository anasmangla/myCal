// Run with node --experimental-default-type=module scripts/publish-calendar.mjs.
// Keep published IDs stable when correcting a date. Bump the revision on every update.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { calendarText } from '../app/static/js/features/calendar-file.js';
import { USA_JAMAAT_EVENTS_2027 as national } from '../app/static/js/data/usa-jamaat-calendar-2027.js';
import { TAHIR_ACADEMY_EVENTS as classes } from '../app/static/js/data/tahir-academy-2026-2027.js';
import { weekdayWarning } from '../app/static/js/features/schedule.js';
const version = new Date('2026-12-19T03:15:00Z');
const file = new URL('../calendar.ics', import.meta.url);
assert(!classes.some((e) => e.startDate.startsWith('2027') && /Masjid Mahdi|Baitul Majeed/i.test(e.location)));
const combined = [
  ...national.filter((e) => e.title !== 'Tahir Academy' || !classes.some((c) => c.startDate === e.startDate)),
  ...classes,
];
assert(!combined.some((e) => /national\s+a+mila\s+meeting/i.test(e.title)));
const problems = national.map(weekdayWarning).filter(Boolean);
assert.deepEqual(problems, [], 'Review weekday mismatches before publishing');
assert.equal(new Set(combined.map((e) => e.id)).size, combined.length);
const text = calendarText(combined, 'USA Jama’at & Buffalo Tahir Academy', version);
if (process.argv.includes('--check'))
  assert.equal(text, fs.readFileSync(file, 'utf8').replace(/\r?\n/g, '\r\n'));
else fs.writeFileSync(file, text);
console.log(combined.length, 'public events, weekday checks passed');
