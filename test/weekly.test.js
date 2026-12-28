import assert from 'node:assert/strict';
import test from 'node:test';
import { goalsOf, isDaily, isWeekly, weekKey, weekOf } from '../src/shared/tasks.js';
import { dayKey, dayTime } from '../src/shared/ratings.js';

test('weekly goals: a day finds its week, whichever day a week starts on', () => {
  const week = (day, first) => dayKey(weekOf(day, first));
  // 2027-01-03 is a Sunday. A file made for weeks from Saturday, Sunday or Monday means the same week.
  for (const day of ['2027-01-02', '2027-01-03', '2027-01-04']) {
    assert.equal(week(day, 0), '2027-01-03'); assert.equal(week(day, 1), '2027-01-04'); assert.equal(week(day, 6), '2027-01-02');
  }
  for (const day of ['2027-01-05', '2027-01-08']) { assert.equal(week(day, 0), '2027-01-03'); assert.equal(week(day, 1), '2027-01-04'); }
  for (const first of [0, 1, 6]) for (let d = 1; d < 29; d += 1) { // what Ripen saves itself always comes back
    const t = new Date(2027, 2, d, 15).getTime(); // with the change to summer time
    const own = weekKey(t, first); const start = weekOf(own, first);
    assert.equal(dayKey(start), own); assert.ok(start <= t && t < start + 7.1 * 864e5);
  }
});

test('weekly goals: listed for their week only, and apart from the tasks of the day and big goals', () => {
  const tasks = [
    { id: 'a', text: 'Task', created: 1 }, { id: 'goals', text: '2027 Goals', goal: true, created: 1 }, { id: 'f', text: 'Semester', file: true, created: 1 },
    { id: 'w1', text: 'First', week: '2027-01-03', created: 2, done: 9 }, { id: 'w2', text: 'Second', week: '2027-01-04', created: 3 }, { id: 'w3', text: 'Third', week: '2027-01-03', created: 1 },
    { id: 'w4', text: 'Later', week: '2027-01-10', created: 4 }, { id: 'w5', text: 'Off the list', week: '2027-01-03', created: 5, done: 6, away: true },
  ];
  assert.deepEqual(goalsOf(tasks, dayTime('2027-01-03')).map((t) => t.id), ['w3', 'w2', 'w1']);
  assert.deepEqual(tasks.filter(isDaily).map((t) => t.id), ['a']); assert.equal(tasks.filter(isWeekly).length, 5);
});
