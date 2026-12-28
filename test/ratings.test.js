import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { Store, isData } from '../src/main/store.js';
import { syncDrive } from '../src/main/mac.js';
import { byDay, dayKey, dayTime, dayToRate, fmtMean, isDay, isWorkout, patterns, ratingId, report, toRate } from '../src/shared/ratings.js';
import { period } from '../src/shared/stats.js';

const at = (y, m, d, h = 12) => new Date(y, m - 1, d, h).getTime();
const r = (day, tagId, score) => ({ id: ratingId(day, tagId), day, tagId, score, updatedAt: 1 });
const n = (day, note) => ({ id: day, day, note, updatedAt: 1 });
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'ripen-'));

test('days are written in local time and checked', () => {
  assert.equal(dayKey(at(2026, 3, 8, 0)), '2026-03-08'); assert.equal(dayKey(at(2026, 3, 8, 23)), '2026-03-08');
  assert.equal(dayTime('2026-03-08'), at(2026, 3, 8, 0));
  assert.ok(isDay('2028-02-29')); for (const bad of ['2026-02-29', '2026-13-01', '26-1-1', '', null, 5]) assert.equal(isDay(bad), false);
});
test('a day is the mean of its tags, and a note alone is not a rating', () => {
  const days = byDay([r('2026-12-21', 'a', 8), r('2026-12-21', 'b', 5), n('2026-12-21', 'Slept well'), n('2026-12-22', 'Off')]);
  assert.equal(days.get('2026-12-21').mean, 6.5); assert.equal(days.get('2026-12-21').note, 'Slept well'); assert.equal(days.get('2026-12-22').mean, null);
});
test('a week is the mean of its days, and days without a rating do not count as zero', () => {
  // Monday has three ratings and Tuesday one. Each day counts once.
  const list = [r('2026-12-21', 'a', 9), r('2026-12-21', 'b', 9), r('2026-12-21', 'c', 9), r('2026-12-22', 'a', 3), n('2026-12-24', 'No focus')];
  const w = report(list, period('W', at(2026, 12, 23)));
  assert.equal(w.mean, 6); assert.equal(w.days.length, 2); assert.deepEqual(w.notes.map((d) => d.day), ['2026-12-24']);
  assert.deepEqual(w.buckets.map((b) => b.mean), [null, 9, 3, null, null, null, null]);
});
test('a month is the mean of its days, not of its weeks, and a year is the same', () => {
  // One day in the first week, four in the second: by weeks this would be 6, by days it is 3.6.
  const list = [r('2026-06-01', 'a', 10), ...[8, 9, 10, 11].map((d) => r(`2026-06-${String(d).padStart(2, '0')}`, 'a', 2)), r('2026-07-01', 'a', 9)];
  assert.equal(report(list, period('M', at(2026, 6, 15))).mean, 3.6);
  const y = report(list, period('Y', at(2026, 6, 15)));
  assert.equal(fmtMean(y.mean), '4.5'); assert.equal(y.buckets[5].mean, 3.6); assert.equal(y.buckets[6].mean, 9); assert.equal(y.buckets[0].mean, null);
});
test('each tag has its own mean, and one tag can be looked at alone', () => {
  const list = [r('2026-12-21', 'a', 8), r('2026-12-21', 'b', 4), r('2026-12-22', 'a', 6), { id: 'x', deleted: true }];
  const p = period('W', at(2026, 12, 23));
  assert.deepEqual(report(list, p).tags.map((t) => [t.tagId, t.mean, t.days]), [['a', 7, 2], ['b', 4, 1]]);
  const b = report(list, p, 'b'); assert.equal(b.mean, 4); assert.equal(b.days.length, 1); assert.equal(b.tags.length, 1);
});
test('a day at the turn of the year belongs to one year only', () => {
  const list = [r('2026-12-31', 'a', 4), r('2027-01-01', 'a', 8)];
  assert.equal(report(list, period('Y', at(2026, 5, 5))).mean, 4); assert.equal(report(list, period('Y', at(2027, 5, 5))).mean, 8);
  assert.equal(report(list, period('W', at(2027, 1, 1))).mean, 6);
});
test('only what was done that day is there to rate, and a rating outlives its sessions', () => {
  const day = [at(2026, 12, 21, 0), at(2026, 12, 22, 0)];
  const s = (tagId, h, focusSec, d = 21) => ({ tagId, start: at(2026, 12, d, h), focusSec });
  const rows = toRate([s('a', 9, 1500), s('b', 10, 3000), s('a', 11, 600), s('c', 9, 1500, 22), s(undefined, 12, 60)], new Map([['gone', 7]]), ...day);
  assert.deepEqual(rows.map((x) => [x.tagId, x.sec, x.sessions.length]), [['b', 3000, 1], ['a', 2100, 2], [null, 60, 1], ['gone', 0, 0]]);
});
test('after midnight it opens on the day that just ended, until that is rated', () => {
  const evening = [{ tagId: 'a', start: at(2026, 12, 21, 22), focusSec: 1500 }];
  assert.equal(dayToRate(evening, [], at(2026, 12, 22, 0)), at(2026, 12, 21, 0));
  assert.equal(dayToRate(evening, [r('2026-12-21', 'a', 7)], at(2026, 12, 22, 0)), at(2026, 12, 22, 0));
  assert.equal(dayToRate(evening, [], at(2026, 12, 22, 9)), at(2026, 12, 22, 0));
});
test('ratings are kept, replaced, taken away and survive a restart', () => {
  const dir = tmp(); const s = new Store(dir);
  s.saveRating({ id: '2026-12-21|a', day: '2026-12-21', tagId: 'a', score: 7 }, 5); s.saveRating({ id: '2026-12-21|a', day: '2026-12-21', tagId: 'a', score: 9 }, 5);
  s.saveRating({ id: '2026-12-21', day: '2026-12-21', note: 'Good' }, 5); s.save();
  const b = new Store(dir).data.ratings; assert.deepEqual(b.map((x) => [x.id, x.score, x.updatedAt]), [['2026-12-21|a', 9, 6], ['2026-12-21', undefined, 5]]);
  s.saveRating({ id: '2026-12-21|a', deleted: true }, 1); assert.deepEqual(s.data.ratings[0], { id: '2026-12-21|a', deleted: true, updatedAt: 7 });
});
test('data from before ratings still opens, and a broken rating is refused', () => {
  const old = { tags: [], sessions: [] };
  assert.ok(isData(old)); assert.ok(isData({ ...old, ratings: [r('2026-12-21', 'a', 7), n('2026-12-21', ''), { id: 'z', deleted: true }] }));
  for (const bad of [r('2026-12-21', 'a', 11), r('soon', 'a', 5), null, 5]) assert.equal(isData({ ...old, ratings: [bad] }), false);
  const s = new Store(tmp()); s.saveRating(r('2026-12-21', 'a', 7)); s.merge(old); assert.equal(s.data.ratings.length, 1);
});
test('iCloud Drive and a backup carry ratings, also when the other copy has none', () => {
  const drive = tmp(); const a = new Store(tmp()); const b = new Store(tmp());
  a.saveRating(r('2026-12-21', 'x', 7), 5); b.saveRating(r('2026-12-21', 'y', 3), 5);
  syncDrive(a, drive); assert.equal(syncDrive(b, drive), true); assert.equal(syncDrive(a, drive), true); assert.equal(syncDrive(a, drive), false);
  assert.equal(byDay(a.data.ratings).get('2026-12-21').mean, 5);
  a.saveRating({ id: '2026-12-21|y', deleted: true }, 9); syncDrive(a, drive); syncDrive(b, drive);
  assert.equal(byDay(b.data.ratings).get('2026-12-21').mean, 7);
  // An older Ripen on another Mac writes the file without them.
  fs.writeFileSync(path.join(drive, 'Ripen/ripen-data.json'), JSON.stringify({ version: 1, tags: [], sessions: [] }));
  syncDrive(a, drive); assert.equal(JSON.parse(fs.readFileSync(path.join(drive, 'Ripen/ripen-data.json'), 'utf8')).ratings.length, 2);
  const c = new Store(tmp()); c.merge(JSON.parse(JSON.stringify(a.data))); assert.equal(c.data.ratings.length, 2);
});

// ---- Patterns ----
const NOW = at(2026, 12, 25, 23);
const back = (i) => { const d = new Date(2026, 11, 25 - i); return [dayKey(d), d.getFullYear(), d.getMonth() + 1, d.getDate()]; };
/** `n` days, each made by `make(i)` as [hour, tag, minutes, score, status]. */
function past(n2, make) {
  const ratings = new Map(); const sessions = [];
  for (let i = 0; i < n2; i += 1) { const [day, y, m, d] = back(i); for (const [h, tag, min, score, status = 'done'] of make(i)) { sessions.push({ tagId: tag, start: at(y, m, d, h), focusSec: min * 60, status }); if (score) ratings.set(ratingId(day, tag), r(day, tag, score)); } }
  return [[...ratings.values()], sessions, NOW];
}
test('patterns wait for ten rated days, and leave out bars with too few', () => {
  const make = (i) => [[9, 'a', 60, 8], [18, 'b', 60, 5], ...(i % 2 ? [[7, 'workout', 30, 9]] : [])];
  const few = patterns(...past(9, make)); assert.deepEqual([few.days, few.time, few.hours, few.workout], [9, null, null, null]);
  const some = patterns(...past(10, make)); assert.deepEqual(some.time.map((b) => [b.name, b.mean, b.days]), [['Early', 9, 5], ['Morning', 8, 10], ['Evening', 5, 10]]);
  assert.equal(patterns(...past(8, make)).workouts, 4);
  assert.equal(patterns(...past(12, () => [[9, 'a', 60, 8]])).time, null); // nothing to compare with
});
test('best time of day: each day counts once, a session weighs by its time, and given-up ones lower the finish rate', () => {
  const p = patterns(...past(10, (i) => [[9, 'a', 90, 9], [10, 'b', 30, 5], [23, 'c', 25, 4, i < 5 ? 'abandoned' : 'done']]));
  const [m, night] = p.time; assert.deepEqual([m.name, m.mean, m.finished], ['Morning', 8, 1]); assert.deepEqual([night.name, night.mean, night.finished], ['Night', 4, 0.5]);
});
test('hours: steps fit how long the days are, and given-up time does not count', () => {
  const short = patterns(...past(12, (i) => [[9, 'a', i % 2 ? 90 : 150, i % 2 ? 8 : 6], [14, 'a', 600, 0, 'abandoned']]));
  assert.deepEqual(short.hours.map((b) => [b.from, b.to, b.mean, b.days]), [[1, 2, 8, 6], [2, 3, 6, 6]]);
  const long = patterns(...past(12, (i) => [[9, 'a', i % 2 ? 180 : 600, i % 2 ? 8 : 6]]));
  assert.deepEqual(long.hours.map((b) => [b.from, b.to, b.mean]), [[2, 4, 8], [8, null, 6]]);
});
test('workout: its own rating is left out, and so are days with nothing else', () => {
  const p = patterns(...past(16, (i) => (i % 4 === 0 ? [[7, 'workout', 30, 10], [9, 'a', 60, 7]] : i % 4 === 1 ? [[7, 'workout', 30, 10]] : [[9, 'a', 60, 6]])));
  assert.deepEqual(p.workout.map((b) => [b.with, b.mean, b.days]), [[true, 7, 4], [false, 6, 8]]);
  const own = patterns(...past(16, (i) => (i % 2 ? [[7, 'gym', 30, 10], [9, 'a', 60, 7]] : [[9, 'a', 60, 6]])), (id) => id === 'gym'); assert.equal(own.workout[0].mean, 7);
});
test('patterns look back 90 days, today included', () => {
  const [list, sessions] = past(100, () => [[9, 'a', 60, 7]]); assert.equal(patterns(list, sessions, NOW).days, 90);
});

test('a workout is the type that comes with Ripen, or one with that name', () => {
  for (const tag of [{ id: 'workout', name: 'Gym' }, { id: 'x', name: 'Work out' }, { id: 'x', name: 'WORKOUT' }]) assert.equal(isWorkout(tag), true);
  for (const tag of [undefined, { id: 'work', name: 'Work' }, { id: 'x', name: 'Workout plan' }, { id: 'x' }]) assert.equal(isWorkout(tag), false);
});
