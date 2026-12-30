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

const MIN = 60e3;
const onTask = (minutes) => { const c = clockwork(); c.start = c.now; c.engine.start({ mode: 'stopwatch', taskId: 't' }); c.go = (m) => { for (let i = 0; i < m * 12; i += 1) { c.now += 5000; c.engine.tick(); } }; c.go(minutes); return c; };

test('the hourly question: Yes goes on, past three hours too, and each hour asks once', () => {
  const c = onTask(59); assert.deepEqual(c.events, ['started']); c.go(1); assert.deepEqual(c.events, ['started', 'ask']); assert.equal(c.engine.s.askedAt, c.now);
  c.go(3); c.engine.answer(true); assert.equal(c.engine.s.askedAt, null);
  for (let h = 2; h <= 5; h += 1) { c.go(57); assert.equal(c.events.length, h + 1); assert.equal(c.engine.s.phase, 'focus'); c.go(3); c.engine.answer(true); }
  assert.equal(c.engine.finish(), 'done'); assert.equal(c.sessions[0].focusSec, (5 * 60 + 3) * 60);
});

test('the hourly question: no answer for five minutes stops the session at the question, and Keep Going gets the time back', () => {
  const c = onTask(64.9); assert.equal(c.engine.s.phase, 'focus'); c.go(0.2);
  assert.deepEqual(c.events, ['started', 'ask', 'unanswered']); assert.equal(c.engine.s.phase, 'done'); assert.equal(c.engine.s.unanswered, true);
  assert.deepEqual([c.sessions[0].focusSec, c.sessions[0].end - c.start, c.sessions[0].status], [3600, 60 * MIN, 'done']);
  c.go(20); c.engine.extend(); assert.equal(c.engine.s.unanswered, false); c.go(1); assert.equal(c.engine.elapsedMs() / MIN >= 86, true); assert.equal(c.events.length, 3);
  c.go(34); assert.equal(c.events.length, 4); assert.equal(c.events[3], 'ask'); c.engine.answer(false);
  assert.equal(c.engine.s.phase, 'done'); assert.equal(c.engine.s.unanswered, false); assert.deepEqual(c.sessions.map((s) => s.focusSec), [7200]);
});

test('the hourly question: a pause is an answer, paused time does not count, and Finish keeps everything', () => {
  const c = onTask(40); c.engine.pause(); c.go(90); c.engine.resume(); c.go(19); assert.equal(c.events.length, 1); c.go(1); assert.equal(c.events[1], 'ask');
  c.go(2); c.engine.pause(); assert.equal(c.engine.s.askedAt, null); c.go(30); c.engine.resume(); c.go(10); assert.equal(c.engine.s.phase, 'focus'); assert.equal(c.events.length, 2);
  c.go(48); assert.equal(c.events[2], 'ask'); c.go(1); c.engine.finish(); assert.equal(c.sessions[0].focusSec, 121 * 60);
});

test('the hourly question: not in a countdown, which ends by itself, but after Keep Going', () => {
  const c = clockwork(); c.engine.start({ mode: 'countdown', minutes: 150, taskId: 't' }); c.go = (m) => { for (let i = 0; i < m * 12; i += 1) { c.now += 5000; c.engine.tick(); } }; c.go(150);
  assert.deepEqual(c.events, ['started', 'completed']); assert.equal(c.sessions[0].focusSec, 9000); c.engine.extend(); c.go(29); assert.equal(c.events.length, 2); c.go(1); assert.equal(c.events[2], 'ask');
});

test('the hourly question: a Mac that slept through it finds the session stopped, and a restart keeps the question open', () => {
  const c = onTask(50); c.now += 3 * 60 * MIN; c.engine.tick(); assert.deepEqual(c.events, ['started', 'unanswered']); assert.equal(c.sessions[0].focusSec, 3600); assert.equal(c.sessions[0].end, c.start + 60 * MIN);
  const a = onTask(61); const b = clockwork(JSON.parse(JSON.stringify(a.engine.s))); b.now = a.now + MIN; b.engine.tick(); assert.ok(b.engine.s.askedAt); b.now += 4 * MIN; b.engine.tick(); assert.deepEqual(b.events, ['unanswered']);
});

test('the hourly question: other sessions are as before', () => {
  const c = clockwork(); c.engine.start({ mode: 'stopwatch' }); for (let i = 0; i < 180; i += 1) { c.now += MIN; c.engine.tick(); }
  assert.deepEqual(c.events, ['started', 'completed']); assert.equal(c.sessions[0].focusSec, 180 * 60);
});
