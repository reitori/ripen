// What the windows can ask for, on real data in a folder of its own, without a window.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test, { beforeEach } from 'node:test';
import { bus, changed, inState, my, settings, snapshot } from '../src/main/core.js';
import { habits } from '../src/main/commands/habits.js';
import { records } from '../src/main/commands/records.js';
import { skills } from '../src/main/commands/skills.js';
import { tasks } from '../src/main/commands/tasks.js';
import { timer } from '../src/main/commands/timer.js';
import { Engine } from '../src/main/engine.js';
import { Store } from '../src/main/store.js';
import { dayKey } from '../src/shared/ratings.js';

const MIN = 60000;
let now; let told; let n;
const live = (list) => my.store.data[list].filter((x) => !x.deleted);
const saved = () => new Store(path.dirname(my.store.file)).data;
bus.on('changed', ({ data }) => told.push(data ? 'data' : 'other'));

beforeEach(() => {
  my.store = new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'ripen-')));
  now = Date.now(); told = []; n = 0;
  my.engine = new Engine({
    now: () => now, newId: () => `session${n += 1}`, getSettings: settings,
    onSave: (s) => my.store.upsertSession(s),
    onDrop: ({ taskId, sec }) => my.store.upsertTask({ id: taskId, extraSec: sec }),
    onEvent: () => changed(),
  });
});

test('commands: a session starts with the tag and time that were used last, and a deleted tag gives way', () => {
  timer.start({ tagId: 'reading', minutes: 45 }); now += 45 * MIN; my.engine.tick();
  assert.equal(my.engine.s.phase, 'done'); assert.equal(live('sessions')[0].tagId, 'reading');
  timer.skipBreak(); timer.start(); assert.deepEqual([my.engine.s.tagId, my.engine.s.plannedSec], ['reading', 45 * 60]);
  timer.giveUp(); assert.equal(live('sessions').length, 1); // under five minutes
  records.deleteTag('reading'); timer.start({}); assert.equal(my.engine.s.tagId, 'deep-work');
  assert.equal(my.store.data.tags.find((t) => t.id === 'reading').name, 'Reading'); // for its old sessions
  timer.giveUp(); timer.start({ minutes: 900 }); assert.equal(my.engine.s.plannedSec, 180 * 60);
});

test('commands: a task starts a stopwatch with the tag it had before, and ends what was running', () => {
  const id = tasks.saveTask({ text: '  Write the report ' }); assert.equal(live('tasks')[0].text, 'Write the report');
  timer.start({ tagId: 'music' }); now += 6 * MIN; timer.startTask(id);
  assert.equal(live('sessions')[0].status, 'abandoned'); assert.deepEqual([my.engine.s.mode, my.engine.s.taskId, my.engine.s.tagId], ['stopwatch', id, 'music']);
  now += 10 * MIN; timer.finish(); timer.skipBreak(); timer.start({ tagId: 'design' }); timer.giveUp(); timer.start({ taskId: id });
  assert.equal(my.engine.s.tagId, 'music'); now += MIN; timer.finish(); assert.equal(live('tasks')[0].extraSec, 60);
  assert.throws(() => timer.startTask('gone'), /no longer there/);
});

test('commands: whatever is deleted comes back whole, once', () => {
  records.saveSession({ tagId: 'music', start: now - 30 * MIN, end: now, focusSec: 1700, note: 'Scales' });
  const task = tasks.saveTask({ text: 'Tune the piano', done: true });
  skills.saveSkills([{ id: 'a', name: 'Chords', x: 1, y: 2 }, { id: 'b', name: 'Harmony', x: 1, y: 90, needs: ['a'] }]);
  habits.saveHabit({ name: 'Practice' }); const habit = live('habits')[0].id; habits.markHabit({ habit, day: dayKey(now), kept: true });
  const strip = (list) => live(list).map(({ updatedAt, ...r }) => r);
  const before = ['sessions', 'tasks', 'skills', 'habits'].map(strip); const session = live('sessions')[0].id;
  assert.equal(records.deleteSession(session), true); assert.equal(tasks.deleteTasks([task, 'gone']), 1); assert.equal(skills.deleteSkills(['a', 'b']), 2); assert.equal(habits.deleteHabit(habit), true);
  assert.deepEqual(['sessions', 'tasks', 'skills'].map((l) => live(l).length), [0, 0, 0]); assert.equal(live('habits').length, 1); // its day stays
  assert.deepEqual(saved().tasks.map((t) => t.deleted), [true]);
  assert.equal(records.deleteSession(session), false); assert.equal(habits.deleteHabit(habit), false); assert.equal(tasks.deleteTasks([task]), 0);
  records.restoreSession(session); tasks.restoreTasks([task]); skills.restoreSkills(['a', 'b']); habits.restoreHabit(habit);
  assert.deepEqual(['sessions', 'tasks', 'skills', 'habits'].map(strip), before);
  assert.throws(() => records.restoreSession(session), /no longer/); assert.equal(tasks.restoreTasks([task]), 0);
});

test('commands: deleting the session on the finished card closes the card', () => {
  timer.start({ minutes: 25 }); now += 25 * MIN; my.engine.tick(); assert.equal(my.engine.s.phase, 'done');
  records.deleteSession(my.engine.s.sessionId); assert.equal(my.engine.s.phase, 'idle');
});

test('commands: what makes no sense is turned down with a reason', () => {
  const s = { tagId: 'music', start: now - 30 * MIN, end: now, focusSec: 60 };
  for (const bad of [{ start: now, end: now - 1 }, { focusSec: 0 }, { focusSec: 'x' }, { start: NaN }]) assert.throws(() => records.saveSession({ ...s, ...bad }), /not valid/);
  assert.throws(() => records.saveSession({ ...s, end: now + 10 * MIN }), /future/);
  assert.throws(() => records.saveTag({ name: ' music ' }), /already/); assert.throws(() => records.saveTag({ name: '' }), /name/);
  assert.throws(() => records.rate({ day: dayKey(now + 2 * 864e5), tagId: 'music', score: 5 }), /yet/); assert.throws(() => records.rate({ day: dayKey(now), tagId: 'music', score: 11 }), /1 to 10/);
  assert.throws(() => tasks.saveTask({ text: '   ' }), /first/); habits.saveHabit({ name: 'Read' }); assert.throws(() => habits.saveHabit({ name: 'read' }), /already/);
  assert.throws(() => habits.markHabit({ habit: 'x', day: dayKey(now + 2 * 864e5), kept: true }), /yet/);
});

test('commands: something that was deleted on another Mac is not made again by a change to it', () => {
  tasks.saveTask({ id: 'gone', text: 'Old', done: true }); skills.saveSkills([{ id: 'gone', x: 5, y: 5 }]);
  habits.saveHabit({ id: 'gone', name: 'Old' }); habits.markHabit({ habit: 'gone', day: dayKey(now), kept: true }); records.note({ id: 'gone', note: 'Old' });
  for (const list of ['tasks', 'skills', 'habits', 'sessions']) assert.deepEqual(my.store.data[list], []);
});

test('commands: ratings and notes of a day are kept once each and can be taken away', () => {
  const day = dayKey(now);
  for (const score of [3, 8]) records.rate({ day, tagId: 'music', score }); records.dayNote({ day, note: ' Slept well ' });
  assert.deepEqual(live('ratings').map((r) => r.score ?? r.note), [8, 'Slept well']);
  records.rate({ day, tagId: 'music', score: null }); records.dayNote({ day, note: '' }); assert.equal(live('ratings').length, 0);
});

test('state: every part adds its piece, deleted records stay out, and tags keep theirs for old sessions', () => {
  inState(() => ({ ...my.store.live(), a: 1 })); inState(() => ({ b: 2 }));
  const id = tasks.saveTask({ text: 'One' }); tasks.deleteTasks([id]); records.deleteTag('music');
  const s = snapshot(); assert.deepEqual([s.a, s.b, s.tasks.length], [1, 2, 0]); assert.equal(s.tags.find((t) => t.id === 'music').deleted, true);
});

test('saving: when the disk is full the person hears it once, and the app goes on', () => {
  let heard = 0; const hear = () => { heard += 1; }; bus.on('unsaved', hear);
  const { save } = my.store; my.store.save = () => { throw new Error('No space left'); };
  tasks.saveTask({ text: 'One' }); tasks.saveTask({ text: 'Two' }); assert.equal(heard, 1); assert.deepEqual(told, ['data', 'data']);
  my.store.save = save; tasks.saveTask({ text: 'Three' }); assert.equal(saved().tasks.length, 3); bus.off('unsaved', hear);
});
