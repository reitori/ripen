import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { Store, isData } from '../src/main/store.js';
import { syncDrive } from '../src/main/mac.js';
import { bestRun, daysAWeek, habitsOf, markId, runAt, tally } from '../src/shared/habits.js';
import { period } from '../src/shared/stats.js';

const at = (y, m, d, h = 12) => new Date(y, m - 1, d, h).getTime();
const day = (m, d) => `2026-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const mark = (d, habit = 'a') => ({ id: markId(d, habit), day: d, habit, updatedAt: 1 });
const habit = (created, ...days) => habitsOf([{ id: 'a', name: 'Up before 7', color: '#CA6C27', created }, ...days.map((d) => mark(d))])[0];
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'ripen-'));

test('habits: days belong to their habit, and those of a deleted one are left out', () => {
  const list = [{ id: 'b', name: 'Read', created: 2 }, { id: 'a', name: 'Up', created: 1 }, mark('2026-12-01'), mark('2026-12-02', 'gone'), { id: 'c', deleted: true }];
  assert.deepEqual(habitsOf(list).map((a) => [a.id, a.days.size]), [['a', 1], ['b', 0]]);
});
test('habits: the count starts on the first day, and an open today does not count as missed', () => {
  const now = at(2026, 12, 10, 8); const month = period('M', now);
  const a = habit(at(2026, 12, 6), day(12, 6), day(12, 8));
  assert.deepEqual(tally(a, month.start, month.end, now), { kept: 2, of: 4 });
  assert.deepEqual(tally(habit(at(2026, 12, 6), day(12, 6), day(12, 10)), month.start, month.end, now), { kept: 2, of: 5 });
  assert.deepEqual(tally(habit(at(2026, 12, 6), day(12, 1)), month.start, month.end, now), { kept: 1, of: 9 }, 'a day filled in before the habit was written down');
  const next = period('M', at(2027, 1, 5)); assert.deepEqual(tally(a, next.start, next.end, now), { kept: 0, of: 0 });
});
test('habits: days in a row, over the end of a month and over a change of the clock', () => {
  const now = at(2026, 3, 10, 8);
  const a = habit(at(2026, 2, 1), day(2, 3), day(2, 27), day(2, 28), day(3, 1), ...[5, 6, 7, 8, 9].map((d) => day(3, d))); // the clock changes on March 8 in the US and on March 29 in Europe
  assert.equal(runAt(a, day(3, 10), now), 5, 'today is still open'); assert.equal(runAt(a, day(3, 4), now), 0); assert.equal(runAt(a, day(3, 1), now), 3); assert.equal(bestRun(a), 5);
  a.days.add(day(3, 10)); assert.equal(runAt(a, day(3, 10), now), 6); assert.equal(bestRun(habit(at(2026, 2, 1))), 0);
});
test('habits: the line shows days a week, for a week, a month and a year', () => {
  const now = at(2026, 12, 10, 8); const a = habit(at(2026, 11, 26), ...[26, 27, 28].map((d) => day(11, d)), day(12, 2), day(12, 9));
  const m = daysAWeek(a, period('M', now), now);
  assert.deepEqual(m.slice(0, 11), [3, 4, 3, 2, 1, 1, 1, 1, 1, 1, null], 'today is still open, so it stays at yesterday’s number');
  const w = daysAWeek(a, period('W', at(2026, 11, 26)), now); assert.deepEqual(w, [null, null, null, null, 1, 2, 3]);
  const y = daysAWeek(a, period('Y', now), now); assert.equal(y[9], null); assert.equal(y[10], (3 / 5) * 7); assert.equal(y[11], (2 / 9) * 7);
});
test('habits: kept between launches, shared by two Macs, and an older file still opens', () => {
  const dir = tmp(); fs.writeFileSync(path.join(dir, 'ripen-data.json'), JSON.stringify({ tags: [], sessions: [] }));
  const a = new Store(dir); assert.deepEqual(a.data.habits, []);
  a.saveHabit({ id: 'h', name: 'Up before 7', created: 1 }, 5); a.saveHabit(mark('2026-12-01', 'h'), 6); a.save(); assert.equal(new Store(dir).data.habits.length, 2);
  const drive = tmp(); const b = new Store(tmp()); syncDrive(a, drive); syncDrive(b, drive);
  b.saveHabit(mark('2026-12-02', 'h'), 7); a.saveHabit({ id: markId('2026-12-01', 'h'), deleted: true }, 7); a.saveHabit(mark('2026-12-03', 'h'), 8);
  syncDrive(b, drive); syncDrive(a, drive); syncDrive(b, drive);
  for (const s of [a, b]) assert.deepEqual([...habitsOf(s.data.habits)[0].days].sort(), ['2026-12-02', '2026-12-03']);
  a.merge({ tags: [], sessions: [] }); assert.equal(habitsOf(a.data.habits).length, 1);
  assert.equal(isData({ tags: [], sessions: [], habits: [{ id: 'x', habit: 'h', day: 'today' }] }), false);
});
