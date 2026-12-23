// node --experimental-strip-types tests/ics.test.mjs
import assert from 'node:assert/strict';
import { parseIcs, calUrl, pickEvents } from '../supabase/functions/focusgate/ics.ts';
const now = Date.UTC(2026, 11, 23, 12), iso = (l) => l.map((x) => new Date(x.s).toISOString().slice(0, 16) + ' ' + (x.e - x.s) / 6e4 + ' ' + x.t);
const cal = (...e) => 'BEGIN:VCALENDAR\r\nX-WR-TIMEZONE:Asia/Tashkent\r\n' + e.map((x) => 'BEGIN:VEVENT\r\n' + x.join('\r\n') + '\r\nEND:VEVENT\r\n').join('') + 'END:VCALENDAR\r\n';
// Haftalik dars (Du, Pa), bitta kun bekor, bitta kun surilgan, eslatma ichidagi DURATION aralashmaydi
let r = iso(parseIcs(cal(
  ['UID:a', 'DTSTART;TZID=Asia/Tashkent:20260907T090000', 'DTEND;TZID=Asia/Tashkent:20260907T103000', 'RRULE:FREQ=WEEKLY;BYDAY=MO,TH', 'EXDATE;TZID=Asia/Tashkent:20261228T090000', 'SUMMARY:Matem', ' atika\\, dars', 'BEGIN:VALARM', 'DURATION:PT5M', 'END:VALARM'],
  ['UID:a', 'RECURRENCE-ID;TZID=Asia/Tashkent:20261224T090000', 'DTSTART;TZID=Asia/Tashkent:20261224T140000', 'DTEND;TZID=Asia/Tashkent:20261224T150000', 'SUMMARY:Surilgan'],
  ['UID:b', 'DTSTART;VALUE=DATE:20261225', 'DTEND;VALUE=DATE:20261226', 'SUMMARY:Bayram'],
  ['UID:c', 'DTSTART:20261224T050000Z', 'DURATION:PT1H', 'STATUS:CANCELLED', 'SUMMARY:x'],
  ['UID:d', 'DTSTART:20261225T050000Z', 'DURATION:PT1H30M', 'SUMMARY:Ish']), now));
assert.deepEqual(r, ['2026-12-24T09:00 60 Surilgan', '2026-12-25T05:00 90 Ish', '2026-12-31T04:00 90 Matematika, dars', '2027-01-04T04:00 90 Matematika, dars']);
// COUNT, UNTIL, 2 haftada bir, oyning oxirgi jumasi, yozgi vaqt (DST) soatni saqlaydi
const f = (dt, rule, n = now) => iso(parseIcs(cal(['UID:z', 'DTSTART;TZID=' + dt, 'DURATION:PT1H', 'RRULE:' + rule, 'SUMMARY:z']), n)).map((x) => x.slice(5, 16));
assert.deepEqual(f('Asia/Tashkent:20261220T100000', 'FREQ=DAILY;COUNT=5'), ['12-23T05:00', '12-24T05:00'].concat(['12-22T05:00']).sort().filter((x) => x > '12-22T11'));
assert.deepEqual(f('Asia/Tashkent:20261220T100000', 'FREQ=DAILY;UNTIL=20261224T235959Z'), ['12-23T05:00', '12-24T05:00']);
assert.deepEqual(f('Asia/Tashkent:20261215T100000', 'FREQ=WEEKLY;INTERVAL=2'), ['12-29T05:00']);
assert.deepEqual(f('Asia/Tashkent:20260130T100000', 'FREQ=MONTHLY;BYDAY=-1FR'), ['12-25T05:00']);
assert.deepEqual(f('Europe/Berlin:20260301T090000', 'FREQ=DAILY', Date.UTC(2026, 2, 28)).slice(1, 4), ['03-28T08:00', '03-29T07:00', '03-30T07:00']);
assert.ok(calUrl('webcal://calendar.google.com/calendar/ical/a/private-b/basic.ics'));
for (const bad of ['http://calendar.google.com/x', 'https://calendar.google.com.evil.com/x', 'https://127.0.0.1/x', 'https://calendar.google.com:8080/', 'x']) assert.equal(calUrl(bad), null);
assert.equal(pickEvents([{ s: 1, e: 2, t: 'Matematika' }, { s: 1, e: 2, t: 'Tushlik' }], 'mat, dars').length, 1);
console.log('ics ok');
