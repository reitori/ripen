// What the windows can ask for, on real data in a folder of its own, without a window.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test, { beforeEach } from 'node:test';
import { bus, changed, inState, my, settings, snapshot } from '../src/main/core.js';
import { habits } from '../src/main/commands/habits.js';
import { marks } from '../src/main/commands/marks.js';
import { records } from '../src/main/commands/records.js';
import { skills } from '../src/main/commands/skills.js';
import { tasks } from '../src/main/commands/tasks.js';
import { timer } from '../src/main/commands/timer.js';
import { Engine } from '../src/main/engine.js';
import { syncDrive } from '../src/main/mac.js';
import { Store } from '../src/main/store.js';
import { markedIn } from '../src/shared/marks.js';
import { dayKey } from '../src/shared/ratings.js';
import { subject } from '../src/shared/tasks.js';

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

test('commands: a task with an explicit countdown keeps the selected duration and type', () => {
  const id = tasks.saveTask({ text: 'Read a chapter' });
  timer.start({ taskId: id, mode: 'countdown', minutes: 10, tagId: 'reading' });
  assert.equal(my.engine.s.plannedSec, 600);
  now += 10 * MIN; my.engine.tick();
  const [s] = live('sessions');
  assert.deepEqual([s.taskId, s.tagId, s.status, s.focusSec], [id, 'reading', 'done', 600]);
  timer.skipBreak();
  assert.throws(() => timer.start({ taskId: 'gone', mode: 'countdown' }), /no longer there/);
});

test('commands: a task starts a stopwatch with the tag it had before, and ends what was running', () => {
  const id = tasks.saveTask({ text: '  Write the report ' }); assert.equal(live('tasks')[0].text, 'Write the report');
  timer.start({ tagId: 'music' }); now += 6 * MIN; timer.startTask(id);
  assert.equal(live('sessions')[0].status, 'abandoned'); assert.deepEqual([my.engine.s.mode, my.engine.s.taskId, my.engine.s.tagId], ['stopwatch', id, 'music']);
  now += 10 * MIN; timer.finish(); timer.skipBreak(); timer.start({ tagId: 'design' }); timer.giveUp(); timer.start({ taskId: id });
  assert.equal(my.engine.s.tagId, 'music'); now += MIN; timer.finish(); assert.equal(live('tasks')[0].extraSec, 60);
  assert.throws(() => timer.startTask('gone'), /no longer there/);
});

test('commands: a session can be for a habit, which stays as it was', () => {
  habits.saveHabit({ name: 'Read ten pages' }); const [habit] = live('habits'); const day = dayKey(now); habits.markHabit({ habit: habit.id, day, kept: true }); const before = structuredClone(live('habits'));
  timer.start({ tagId: 'music' }); timer.giveUp(); timer.start({ taskId: habit.id }); assert.deepEqual([my.engine.s.mode, my.engine.s.taskId], ['stopwatch', habit.id]);
  now += 10 * MIN; timer.finish(); assert.equal(live('sessions')[0].taskId, habit.id); assert.deepEqual(live('habits'), before); assert.deepEqual(live('tasks'), []);
  assert.equal(subject(habit.id, my.store.data).text, 'Read ten pages'); assert.equal(subject(`${day}|${habit.id}`, my.store.data), undefined); assert.equal(subject(null, my.store.data), undefined);
  assert.throws(() => timer.startTask(`${day}|${habit.id}`), /no longer there/); // a day on which it was kept is not a habit
  habits.deleteHabit(habit.id); assert.equal(subject(habit.id, my.store.data), undefined); assert.throws(() => timer.startTask(habit.id), /no longer there/);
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
  inState(() => ({ a: 1 })); inState(() => ({ b: 2 }));
  const id = tasks.saveTask({ text: 'One' }); tasks.deleteTasks([id]); records.deleteTag('music');
  const s = snapshot(); assert.deepEqual([s.a, s.b, s.tasks.length], [1, 2, 0]); assert.equal(s.tags.find((t) => t.id === 'music').deleted, true);
});

test('saving: when the disk is full the person hears it once, and the app goes on', () => {
  let heard = 0; const hear = () => { heard += 1; }; bus.on('unsaved', hear);
  const { save } = my.store; my.store.save = () => { throw new Error('No space left'); };
  tasks.saveTask({ text: 'One' }); tasks.saveTask({ text: 'Two' }); assert.equal(heard, 1); assert.deepEqual(told, ['data', 'data']);
  my.store.save = save; tasks.saveTask({ text: 'Three' }); assert.equal(saved().tasks.length, 3); bus.off('unsaved', hear);
});

test('two Macs: after any mix of changes and syncs both have the same, and then the shared file rests', () => {
  const drive = fs.mkdtempSync(path.join(os.tmpdir(), 'ripen-')); const file = path.join(drive, 'Ripen/ripen-data.json');
  let seed = 5; const pick = (k) => { seed = (seed * 16807) % 2147483647; return seed % k; }; const day = () => dayKey(now - pick(6) * 864e5);
  const ids = (list) => live(list).map((x) => x.id); const any = (list) => { const all = ids(list); return all[pick(all.length || 1)]; };
  const macs = [my.store, new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'ripen-')))]; const gone = [];
  const moves = [
    () => tasks.saveTask({ text: `Task ${pick(99)}`, goal: !pick(3), under: 'Goals' }), () => tasks.saveTask({ id: any('tasks'), done: !!pick(2) }), () => { const id = any('tasks'); if (id) { tasks.deleteTasks([id]); gone.push(() => tasks.restoreTasks([id])); } },
    () => skills.saveSkills([{ id: `k${pick(20)}`, name: `Skill ${pick(99)}`, x: pick(500), y: pick(500), needs: [`k${pick(20)}`] }]), () => { const id = any('skills'); if (id) { skills.deleteSkills([id]); gone.push(() => skills.restoreSkills([id])); } },
    () => habits.saveHabit({ name: `Habit ${pick(1e6)}` }), () => { const h = live('habits').find((x) => x.name); if (h) habits.markHabit({ habit: h.id, day: day(), kept: !!pick(3) }); }, () => { const h = live('habits').find((x) => x.name); if (h && !pick(4)) habits.deleteHabit(h.id); },
    () => records.rate({ day: day(), tagId: 'music', score: pick(4) ? 1 + pick(10) : null }), () => records.dayNote({ day: day(), note: pick(3) ? `Note ${pick(99)}` : '' }),
    () => records.saveSession({ tagId: 'music', start: now - 36e5, end: now - 1000, focusSec: 60 + pick(3000) }), () => { const id = any('sessions'); if (id) records.deleteSession(id); }, () => records.note({ id: any('sessions'), note: `Words ${pick(99)}` }),
    () => { records.orderTags(['music', 'design', 'reading'].sort(() => pick(3) - 1)); }, () => records.saveTag({ id: 'music', name: `Music ${pick(99)}`, color: '#249FA3', minutes: 5 + pick(100) }), () => gone.splice(pick(gone.length || 1), 1)[0]?.(),
  ];
  for (let i = 0; i < 1500; i += 1) { my.store = macs[pick(2)]; moves[pick(moves.length)](); if (!pick(9)) syncDrive(my.store, drive); }
  for (const s of [...macs, macs[0]]) syncDrive(s, drive);
  assert.ok(macs[0].data.tasks.length > 50 && macs[0].data.habits.length > 20); assert.deepEqual(macs[0].lists(), macs[1].lists());
  const at = fs.statSync(file).ino; for (const s of [...macs, ...macs]) { assert.equal(syncDrive(s, drive), false); s.shared = null; assert.equal(syncDrive(s, drive), false); } assert.equal(fs.statSync(file).ino, at);
});

test('two Macs: of two changes from the same moment both pick the same', () => {
  const drive = fs.mkdtempSync(path.join(os.tmpdir(), 'ripen-')); const other = new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'ripen-')));
  my.store.upsertTask({ id: 't', text: 'Here' }, 50); other.upsertTask({ id: 't', text: 'There' }, 50);
  for (const s of [my.store, other, my.store]) syncDrive(s, drive); assert.equal(my.store.data.tasks[0].text, other.data.tasks[0].text);
});

test('commands: a kind is marked once, stays through a change of theme, and the mark comes off again', () => {
  const at = Date.now; let tick = 1000; Date.now = () => (tick += 1);
  try {
    marks.mark({ theme: 'field-guide', name: 'Wine cap', on: true }); marks.mark({ theme: 'field-guide', name: 'Lion’s mane', on: true }); marks.mark({ theme: 'my:Copy', name: 'Wine cap', on: true });
    assert.deepEqual(told, ['data', 'data', 'data']); marks.mark({ theme: 'field-guide', name: 'Wine cap', on: true }); marks.mark({ theme: 'field-guide', name: 'Jelly ear', on: false });
    assert.equal(told.length, 3); // nothing changed
    settings().theme = 'zen'; changed(); assert.deepEqual(markedIn(saved().marks, 'field-guide'), ['Lion’s mane', 'Wine cap']);
    marks.mark({ theme: 'field-guide', name: 'Lion’s mane', on: false }); assert.deepEqual(markedIn(saved().marks, 'field-guide'), ['Wine cap']); assert.deepEqual(markedIn(snapshot().marks, 'my:Copy'), ['Wine cap']);
    marks.mark({ theme: 'field-guide', name: 'Lion’s mane', on: true }); assert.deepEqual(markedIn(my.store.data.marks, 'field-guide'), ['Lion’s mane', 'Wine cap']);
    for (const bad of [{}, { theme: 'zen', on: true }, { name: 'Wine cap', on: true }]) assert.throws(() => marks.mark(bad), /nothing to mark/);
    // A backup or another Mac without marks takes none away.
    const before = structuredClone(my.store.data.marks); const { marks: _, ...older } = my.store.lists(); my.store.merge(older); assert.deepEqual(my.store.data.marks, before);
  } finally { Date.now = at; }
});
