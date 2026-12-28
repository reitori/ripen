import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { Google } from '../src/main/google.js';
import { plain, plansBetween, readAddress, readFeed } from '../src/main/feed.js';

const SECRET = 'https://calendar.google.com/calendar/ical/ada%40example.com/private-0123456789abcdef0123456789abcdef/basic.ics';
const feed = (...events) => ['BEGIN:VCALENDAR', 'PRODID:-//Google Inc//Google Calendar 70.9054//EN', 'VERSION:2.0', 'X-WR-CALNAME:Ada', 'X-WR-TIMEZONE:America/Los_Angeles',
  'BEGIN:VTIMEZONE', 'TZID:America/Los_Angeles', 'BEGIN:DAYLIGHT', 'TZOFFSETFROM:-0800', 'TZOFFSETTO:-0700', 'TZNAME:PDT', 'DTSTART:19700308T020000', 'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU', 'END:DAYLIGHT',
  'BEGIN:STANDARD', 'TZOFFSETFROM:-0700', 'TZOFFSETTO:-0800', 'TZNAME:PST', 'DTSTART:19701101T020000', 'RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU', 'END:STANDARD', 'END:VTIMEZONE',
  ...events.flatMap((e, i) => ['BEGIN:VEVENT', 'DTSTAMP:20261228T100000Z', ...(e.some((l) => l.startsWith('UID')) ? [] : [`UID:e${i}@google.com`]), ...e, 'END:VEVENT']), 'END:VCALENDAR', ''].join('\r\n');
const at = (iso) => new Date(iso).getTime();
const starts = (text, from, to, me) => plansBetween(readFeed(text, me), at(from), at(to)).map((p) => new Date(p.start).toISOString().replace(':00.000Z', 'Z'));
const LA = 'TZID=America/Los_Angeles';

test('google: takes the secret address, and says what is wrong with others', () => {
  assert.deepEqual(readAddress(` ${SECRET}\n`), { me: 'ada@example.com', url: SECRET });
  assert.equal(readAddress(SECRET.replace('https', 'webcal')).url, SECRET);
  assert.match(readAddress('https://calendar.google.com/calendar/ical/en.usa%23holiday%40group.v.calendar.google.com/public/basic.ics').url, /usa%23holiday/);
  assert.throws(() => readAddress('https://calendar.google.com/calendar/u/0?cid=YWJj'), /another Google Calendar link/);
  assert.throws(() => readAddress('https://example.com/calendar/ical/a/private-1/basic.ics'), /not from Google/);
  assert.throws(() => readAddress('hello'), /not an address/);
});

test('google: a single plan, a whole day, and several days', () => {
  const text = feed(['DTSTART:20261228T100000', 'DTEND:20261228T110000', 'SUMMARY:Dentist\\, downtown', 'LOCATION:12 Main St'],
    ['DTSTART;VALUE=DATE:20261228', 'DTEND;VALUE=DATE:20261229', 'SUMMARY:Rent'], ['DTSTART;VALUE=DATE:20261224', 'DTEND;VALUE=DATE:20261227', 'SUMMARY:Trip']);
  const all = readFeed(text); assert.equal(all.name, 'Ada');
  const day = (y, m, d) => new Date(y, m - 1, d).getTime();
  const [rent, dentist] = plansBetween(all, day(2026, 12, 28), day(2026, 12, 29));
  assert.deepEqual([rent.title, rent.allDay, rent.start, rent.end], ['Rent', true, day(2026, 12, 28), day(2026, 12, 29)]);
  assert.deepEqual([dentist.title, dentist.place, dentist.end - dentist.start, dentist.start], ['Dentist, downtown', '12 Main St', 36e5, new Date(2026, 11, 28, 10).getTime()]);
  assert.deepEqual(plansBetween(all, day(2026, 12, 26), day(2026, 12, 27)).map((p) => p.title), ['Trip']);
  assert.equal(plansBetween(all, day(2026, 12, 27), day(2026, 12, 28)).length, 0); // the end day is not part of it
});

test('google: repeats keep their time on the clock when the clocks change', () => {
  const text = feed([`DTSTART;${LA}:20240105T090000`, `DTEND;${LA}:20240105T093000`, 'RRULE:FREQ=WEEKLY;BYDAY=MO,FR', 'SUMMARY:Standup']);
  assert.deepEqual(starts(text, '2026-03-02T00:00Z', '2026-03-14T00:00Z'), ['2026-03-02T17:00Z', '2026-03-06T17:00Z', '2026-03-09T16:00Z', '2026-03-13T16:00Z']);
});

test('google: repeats stop at their end, skip what was deleted, and follow what was moved', () => {
  const text = feed(
    ['UID:a', `DTSTART;${LA}:20261201T200000`, `DTEND;${LA}:20261201T210000`, 'RRULE:FREQ=DAILY;UNTIL=20261207T075959Z', `EXDATE;${LA}:20261203T200000`, 'SUMMARY:Class'],
    ['UID:a', `RECURRENCE-ID;${LA}:20261204T200000`, `DTSTART;${LA}:20261204T220000`, `DTEND;${LA}:20261204T230000`, 'SUMMARY:Class, later'],
    ['UID:a', `RECURRENCE-ID;${LA}:20261205T200000`, `DTSTART;${LA}:20261205T200000`, `DTEND;${LA}:20261205T210000`, 'STATUS:CANCELLED', 'SUMMARY:Class']);
  assert.deepEqual(starts(text, '2026-12-01T00:00Z', '2026-12-31T00:00Z'), ['2026-12-02T04:00Z', '2026-12-03T04:00Z', '2026-12-05T06:00Z', '2026-12-07T04:00Z']);
  const count = feed(['DTSTART:20200101T100000Z', 'DTEND:20200101T110000Z', 'RRULE:FREQ=DAILY;COUNT=3', 'SUMMARY:x']);
  assert.equal(starts(count, '2020-01-01T00:00Z', '2027-01-01T00:00Z').length, 3);
});

test('google: birthdays and other days without a time repeat and can be skipped', () => {
  const text = feed(['DTSTART;VALUE=DATE:20200229', 'DTEND;VALUE=DATE:20200301', 'RRULE:FREQ=YEARLY', 'SUMMARY:Leap'], ['DTSTART;VALUE=DATE:20261207', 'RRULE:FREQ=WEEKLY', 'EXDATE;VALUE=DATE:20261214', 'SUMMARY:Bins']);
  const found = plansBetween(readFeed(text), new Date(2026, 11, 1).getTime(), new Date(2026, 11, 31).getTime());
  assert.deepEqual(found.map((p) => new Date(p.start).getDate()), [7, 21, 28]);
  assert.ok(found.every((p) => p.allDay && new Date(p.start).getHours() === 0));
});

test('google: what was turned down or cancelled is left out, and one broken plan does not hide the rest', () => {
  const when = ['DTSTART:20261228T180000Z', 'DTEND:20261228T190000Z'];
  const who = (state) => `ATTENDEE;CUTYPE=INDIVIDUAL;ROLE=REQ-PARTICIPANT;PARTSTAT=${state};CN=Ada;X-NUM-GUESTS=0:mailto:ada@example.com`;
  const text = feed([...when, who('DECLINED'), 'SUMMARY:No'], [...when, who('ACCEPTED'), 'SUMMARY:Yes'], [...when, 'STATUS:CANCELLED', 'SUMMARY:Off'], ['SUMMARY:No time'], [...when]);
  assert.deepEqual(plansBetween(readFeed(text, 'ada@example.com'), at('2026-12-28T00:00Z'), at('2026-12-30T00:00Z')).map((p) => p.title), ['(No title)', 'Yes']);
  assert.throws(() => readFeed('<html>Sign in</html>'), /not a calendar/);
});

test('google: other zones, and one that only the file describes', () => {
  const own = feed(['DTSTART;TZID=Asia/Tokyo:20261229T090000', 'DTEND;TZID=Asia/Tokyo:20261229T100000', 'SUMMARY:Tokyo'], ['DTSTART;TZID=My Office:20261229T090000', 'DTEND;TZID=My Office:20261229T100000', 'SUMMARY:Office'])
    .replace('BEGIN:VTIMEZONE', ['BEGIN:VTIMEZONE', 'TZID:My Office', 'BEGIN:STANDARD', 'DTSTART:19700101T000000', 'TZOFFSETFROM:+0300', 'TZOFFSETTO:+0300', 'END:STANDARD', 'END:VTIMEZONE', 'BEGIN:VTIMEZONE'].join('\r\n'));
  assert.deepEqual(starts(own, '2026-12-28T00:00Z', '2026-12-30T00:00Z'), ['2026-12-29T00:00Z', '2026-12-29T06:00Z']);
});

test('google: notes become plain text', () => {
  assert.equal(plain('Bring <b>slides</b><br>and&nbsp;R&amp;D<ul><li>one</li><li>two</li></ul>'), 'Bring slides\nand R&Done\ntwo');
  assert.equal(plain('Agenda\n-::~:~::~:~::-\nJoin with Google Meet\n-::~:~::~:~::-'), 'Agenda');
  assert.equal(plain('a < b & c'), 'a < b & c');
});

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'ripen-'));
const day = [at('2026-12-28T00:00Z'), at('2026-12-29T00:00Z')];
const one = (title) => feed(['DTSTART:20261228T100000Z', 'DTEND:20261228T110000Z', `SUMMARY:${title}`]);

test('google: connects, keeps the address to itself, and still knows the plans after a restart without internet', async () => {
  const dir = tmp(); let text = one('Lunch'); let status = 200; let asked = 0; let told = 0;
  const get = async (url) => { asked += 1; assert.equal(url, SECRET); if (!status) throw new Error(`no way to ${url}`); return { status, text }; };
  const g = new Google(dir, { get, changed: () => { told += 1; } });
  await g.add(SECRET);
  assert.deepEqual(g.between(...day).map((p) => [p.title, p.color]), [['Lunch', g.state().calendars[0].color]]);
  assert.ok(!JSON.stringify(g.state()).includes('private-')); // the page never gets it
  for (const f of fs.readdirSync(path.join(dir, 'Google Calendar'))) assert.equal(fs.statSync(path.join(dir, 'Google Calendar', f)).mode & 0o777, 0o600, f);

  await g.refresh(); assert.equal(asked, 1); // it was only just read
  const { stamp } = g.state(); told = 0;
  text = one('Lunch').replace('DTSTAMP:20261228T100000Z', 'DTSTAMP:20261228T120000Z');
  await g.refresh(true); assert.deepEqual([asked, g.state().stamp], [2, stamp]); // only Google's own time stamp is new
  text = one('Late lunch'); await g.refresh(true);
  assert.notEqual(g.state().stamp, stamp); assert.equal(g.between(...day)[0].title, 'Late lunch');

  status = 0; await g.refresh(true);
  assert.match(g.state().calendars[0].error, /could not be reached/); assert.ok(!JSON.stringify(g.state()).includes('private-'));
  const again = new Google(dir, { get }); assert.equal(again.between(...day)[0].title, 'Late lunch');
  status = 404; await again.refresh(true); assert.match(again.state().calendars[0].error, /new one/); assert.equal(again.between(...day).length, 1);
  status = 200; await again.refresh(true); assert.equal(again.state().calendars[0].error, null);

  const { id } = again.state().calendars[0];
  again.edit({ id, on: false, name: ' Home ' }); assert.equal(again.between(...day).length, 0); assert.equal(again.state().calendars[0].name, 'Home');
  await again.add(SECRET); assert.equal(again.state().calendars.length, 1); assert.equal(again.state().calendars[0].on, true); // the same calendar, not a second one
  again.remove(id); assert.deepEqual([again.state().calendars, fs.readdirSync(path.join(dir, 'Google Calendar'))], [[], ['calendars.json']]);
});

test('google: an address that does not work is not kept', async () => {
  const g = new Google(tmp(), { get: async () => ({ status: 200, text: '<html>Sign in</html>' }) });
  await assert.rejects(g.add(SECRET), /not a calendar/); await assert.rejects(g.add('x'), /not an address/);
  assert.deepEqual(g.state().calendars, []);
});
