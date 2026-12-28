import assert from 'node:assert/strict';
import test from 'node:test';
import { Engine } from '../src/main/engine.js';
import { goalsOf, isDaily, isWeekly, timeSpent, weekKey, weekOf } from '../src/shared/tasks.js';
import { dayKey, dayTime } from '../src/shared/ratings.js';
import { parseCSV, readSessions, writeSessions } from '../src/shared/csv.js';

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

/** An engine with a clock that the test moves, which keeps what it saves. */
function clockwork(saved) {
  const it = { now: new Date(2027, 0, 4, 9).getTime(), sessions: [], dropped: [], events: [] };
  it.engine = new Engine({ now: () => it.now, newId: () => `s${it.sessions.length}`, getSettings: () => ({ cycle: 4, shortBreak: 5, longBreak: 20 }), onSave: (s) => { it.sessions = [...it.sessions.filter((x) => x.id !== s.id), s]; }, onDrop: (d) => it.dropped.push(d), onEvent: (e) => { if (e !== 'change') it.events.push(e); }, saved });
  it.spent = (task) => timeSpent(it.sessions, it.engine.s, it.engine.elapsedMs() / 1000)(task);
  return it;
}

test('sessions on a task: the time adds up, also while one runs and after Keep Going', () => {
  const c = clockwork(); const task = { id: 't', extraSec: 60 };
  c.engine.start({ mode: 'stopwatch', taskId: 't', tagId: 'a' });
  c.now += 20 * 60e3; assert.equal(c.spent(task), 21 * 60);
  c.engine.finish(); assert.equal(c.sessions[0].taskId, 't'); assert.equal(c.spent(task), 21 * 60);
  c.now += 10 * 60e3; assert.equal(c.spent(task), 21 * 60);
  c.engine.extend(); assert.equal(c.spent(task), 31 * 60); // the time since the bell is included, and nothing counts twice
  c.engine.finish(); assert.equal(c.sessions.length, 1); assert.equal(c.spent(task), 31 * 60);
  c.engine.start({ minutes: 25, tagId: 'a' }); c.now += 25 * 60e3; c.engine.tick(); // a session of its own
  assert.equal('taskId' in c.sessions[1], false); assert.equal(c.spent(task), 31 * 60); assert.equal(c.spent({ id: 'other' }), 0);
});

test('sessions on a task: one under five minutes is not saved, but its time is reported', () => {
  const c = clockwork(); c.engine.start({ mode: 'stopwatch', taskId: 't' }); c.now += 4 * 60e3;
  assert.equal(c.engine.finish(), 'discarded'); assert.deepEqual([c.sessions.length, c.dropped], [0, [{ taskId: 't', sec: 240 }]]);
  c.engine.start({ mode: 'stopwatch' }); c.now += 4 * 60e3; c.engine.finish(); assert.equal(c.dropped.length, 1);
});

test('sessions on a task: the CSV export names it, and reads back as before', () => {
  const csv = writeSessions([{ start: 1e12, end: 1e12 + 18e5, focusSec: 1800, tagId: 'a', status: 'done', note: 'n', taskId: 't' }, { start: 2e12, end: 2e12 + 18e5, focusSec: 1800, tagId: 'a', status: 'done' }], () => 'Course', (id) => id === 't' && 'Problem set 3');
  assert.deepEqual(parseCSV(csv).map((r) => r[6]), ['Task', 'Problem set 3', '']); assert.deepEqual(readSessions(csv).sessions.map((s) => s.tag), ['Course', 'Course']);
});
