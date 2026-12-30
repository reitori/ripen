// The Mac's side of what it shares with the iPhone, with a pretend service that keeps what it gets.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test, { beforeEach } from 'node:test';
import { bus, changed, my, settings, snapshot } from '../src/main/core.js';
import { habits } from '../src/main/commands/habits.js';
import { tasks } from '../src/main/commands/tasks.js';
import { timer } from '../src/main/commands/timer.js';
import { Engine } from '../src/main/engine.js';
import { ringsHere, savedAt, startPhone, watchHands } from '../src/main/iphone.js';
import { Store } from '../src/main/store.js';
import { dayKey } from '../src/shared/ratings.js';
import { keysOf, open, seal } from '../src/shared/phone-link.js';

const MIN = 60000;
let service; let line; let n; let rung; const realNow = Date.now; let ahead = 0;
Date.now = () => realNow() + ahead; // an hour can pass in a moment
const soon = (ms = 30) => new Promise((r) => { setTimeout(r, ms); });
const until = async (f) => { for (let i = 0; i < 100; i += 1) { const got = await f(); if (got) return got; await soon(10); } throw new Error(`not in time: ${f}`); };
class Line { constructor() { line = this; } close() {} send() {} }
async function answer(url, { body }) {
  const what = url.split('/api/')[1]; const { since, records = [], drop = [] } = JSON.parse(body);
  if (what !== 'sync') { service.clear(); return Response.json({ ok: true }); }
  for (const d of drop) if (service.get(d.id)?.at <= d.at) service.delete(d.id);
  for (const r of records) if (!(service.get(r.id)?.at >= r.at)) service.set(r.id, r);
  return Response.json({ records: [], rev: since, phones: service.phones || 0 });
}
const has = async (kind, id) => { const keys = await my.phone.ready(); for (const r of service.values()) { const got = await open(keys, r); if (got?.[0] === kind && got[1].id === id) return got[1]; } return null; };
/** The phone has done something. */
const phone = async (...records) => { const keys = await my.phone.ready(); const sealed = await Promise.all(records.map(([kind, r]) => seal(keys, kind, r))); for (const r of sealed) service.set(r.id, r); await line.onmessage({ data: JSON.stringify({ records: sealed, from: 0, rev: 0 }) }); await soon(5); };
/** Everything that the service has, as somebody with the code of the phone reads it. */
const opened = async () => { const keys = await my.phone.ready(); return Promise.all([...service.values()].map((r) => open(keys, r))); };
const running = (over) => ['running', { id: 'running', device: 'phone', updatedAt: Date.now(), phase: 'focus', mode: 'countdown', tagId: 'reading', plannedSec: 1500, startedAt: Date.now(), pausedAt: null, pausedMs: 0, extending: false, sessionId: 'from-phone', completedAt: null, breakKind: null, breakSec: 0, taskId: null, asked: 0, askedAt: null, unanswered: false, cyclePos: 0, cycleDay: null, ...over }];
const live = (list) => my.store.data[list].filter((x) => !x.deleted);

beforeEach(async () => {
  my.phone?.stop(); bus.removeAllListeners('phone'); ahead = 0; service = new Map(); n = 0; rung = [];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ripen-iphone-'));
  my.store = new Store(dir);
  my.engine = new Engine({ newId: () => `session${n += 1}`, getSettings: settings, onSave: (s) => my.store.upsertSession(s, savedAt()), onDrop() {}, onEvent: (e) => { if (e === 'completed') rung.push(ringsHere()); changed(); } });
  watchHands(my.engine);
  startPhone(dir, { fetch: answer, WebSocket: Line });
  tasks.saveTask({ text: 'Read' }); tasks.saveTask({ text: 'Thesis', week: '2026-12-27' }); habits.saveHabit({ name: 'Stretch', color: '#CA6C27' });
  await my.phone.connect('https://ripen.t.workers.dev'); await until(() => my.phone.at && !my.phone.busy);
});

test('iPhone: it gets the tags, the tasks of the day, the habits and the timer, but no weekly goals and no sessions', async () => {
  const [read, thesis] = live('tasks'); const [stretch] = live('habits');
  assert.equal((await has('task', read.id)).text, 'Read'); assert.equal(await has('task', thesis.id), null); assert.equal((await has('habit', stretch.id)).name, 'Stretch');
  assert.equal((await has('settings', 'settings')).cycle, 4); assert.equal((await has('running', 'running')).phase, 'idle'); assert.ok(await has('tag', 'reading'));
  assert.ok(!JSON.stringify([...service.values()]).includes('Read')); // the service can't read any of it
  timer.startTask(thesis.id); await until(async () => (await has('running', 'running')).phase === 'focus'); assert.equal(await has('task', thesis.id), null); // not even while a session is running for it
  assert.equal((await has('running', 'running')).device, 'mac');
});

test('iPhone: tasks and habits from the phone, and what it deletes', async () => {
  const [read] = live('tasks'); const [stretch] = live('habits'); const day = dayKey(Date.now()); const at = Date.now() + 5; const seen = my.store.changes;
  await phone(['task', { ...read, done: at, updatedAt: at }], ['task', { id: 'new', text: 'Milk', created: at, done: null, updatedAt: at }], ['habit', { id: `${day}|${stretch.id}`, day, habit: stretch.id, updatedAt: at }]);
  assert.deepEqual(live('tasks').map((t) => [t.text, !!t.done]), [['Read', true], ['Thesis', false], ['Milk', false]]); assert.equal(live('habits').length, 2); assert.ok(my.store.changes > seen); // so the windows get the new lists
  await phone(['task', { id: 'new', deleted: true, updatedAt: at + 1 }], ['task', { ...read, text: 'Older', updatedAt: 5 }], ['task', { id: 'bad', updatedAt: at }], ['tag', { id: 'reading', deleted: true, updatedAt: at }]);
  assert.deepEqual(live('tasks').map((t) => t.text), ['Read', 'Thesis']); assert.ok(!my.store.data.tags.find((t) => t.id === 'reading').deleted);
  tasks.deleteTasks([read.id]); await until(async () => (await has('task', read.id)).deleted);
  await phone(['task', { id: 'new', text: 'Milk', created: at, done: null, updatedAt: at + 9 }]); assert.deepEqual(live('tasks').map((t) => t.text), ['Thesis', 'Milk']); // Undo on the phone
});

test('iPhone: a session for a habit runs on both, and the phone has the habit once, as a habit', async () => {
  const [stretch] = live('habits'); timer.startTask(stretch.id); await until(async () => (await has('running', 'running')).taskId === stretch.id);
  const names = (await opened()).filter(([, r]) => r.id === stretch.id || (r.name ?? r.text) === 'Stretch').map(([kind]) => kind); assert.deepEqual(names, ['habit']);
  const there = await has('running', 'running'); await phone(['running', { ...there, pausedAt: Date.now(), updatedAt: Date.now() + 9 }]);
  assert.ok(my.engine.s.pausedAt); assert.equal(my.engine.s.taskId, stretch.id); // it is still for the habit
});

test('iPhone: a session for a task or a habit is started there, and its time counts here', async () => {
  const [read] = live('tasks'); const [stretch] = live('habits'); my.phone.phones = 1;
  await phone(running({ taskId: read.id })); assert.equal(my.engine.s.taskId, read.id);
  ahead = 26 * MIN; my.engine.tick(); assert.equal(live('sessions')[0].taskId, read.id); assert.equal(live('sessions')[0].focusSec, 1500);
  await phone(running({ taskId: stretch.id, sessionId: 'two', mode: 'stopwatch', plannedSec: 0 })); assert.equal(my.engine.s.taskId, stretch.id);
  ahead += 9 * MIN; await phone(['session', { id: 'two', tagId: 'reading', start: my.engine.s.startedAt, end: Date.now(), focusSec: 540, plannedSec: 0, mode: 'stopwatch', status: 'done', taskId: stretch.id, updatedAt: Date.now() }]);
  assert.equal(my.store.data.sessions.find((s) => s.id === 'two').taskId, stretch.id);
  await until(async () => !/"(focusSec|extraSec)"/.test(JSON.stringify(await opened()))); // how long it took is only here, once the phone's own word of it has arrived
});

test('iPhone: it can only name what is on its screen', async () => {
  const goal = live('tasks').find((t) => t.week); const [stretch] = live('habits'); const today = dayKey(Date.now()); habits.markHabit({ habit: stretch.id, day: today, kept: true }); assert.ok(my.store.data.habits.some((r) => r.id === `${today}|${stretch.id}`));
  tasks.saveTask({ text: 'Old' }); const old = live('tasks').find((t) => t.text === 'Old'); my.store.put('tasks', { ...old, done: Date.now() - 9 * 24 * 60 * MIN }); tasks.saveTask({ text: 'Gone' }); const gone = live('tasks').find((t) => t.text === 'Gone'); tasks.deleteTasks([gone.id]);
  let i = 0; for (const taskId of [goal.id, old.id, gone.id, `${today}|${stretch.id}`, 'reading', 'made-up']) {
    i += 1; ahead += MIN; await phone(running({ taskId, sessionId: `s${i}` })); assert.equal(my.engine.s.sessionId, `s${i}`); assert.equal(my.engine.s.taskId, null, taskId);
    await phone(['session', { id: `t${i}`, tagId: 'reading', start: Date.now() - 20 * MIN, end: Date.now(), focusSec: 1200, plannedSec: 1200, mode: 'countdown', status: 'done', taskId, updatedAt: Date.now() }]); assert.equal(my.store.data.sessions.find((s) => s.id === `t${i}`).taskId, null, taskId);
  }
  // But one that was started here for a goal is still for that goal after a pause on the phone
  ahead += MIN; my.engine.giveUp(); timer.startTask(goal.id); const there = await until(async () => { const r = await has('running', 'running'); return r.sessionId === my.engine.s.sessionId && r; });
  ahead += MIN; await phone(['running', { ...there, pausedAt: Date.now(), updatedAt: Date.now() }]); assert.ok(my.engine.s.pausedAt); assert.equal(my.engine.s.taskId, goal.id);
});

test('iPhone: a session started there runs here, and ends the same on both', async () => {
  let asked = 0; bus.on('changed', () => { asked += 1; }); my.phone.phones = 1;
  await phone(running()); assert.equal(my.engine.s.phase, 'focus'); assert.equal(my.engine.s.tagId, 'reading'); assert.ok(asked); assert.equal(ringsHere(), false);
  const { at } = my.store.data.shared; ahead = 26 * MIN; my.engine.tick(); assert.equal(my.engine.s.phase, 'done'); assert.deepEqual(rung, [false]); // the phone rings
  assert.equal(live('sessions')[0].updatedAt, at); // what the phone saves for the same session is the same record
  my.store.data.sessions[0].note = 'Good one'; await phone(['session', { ...live('sessions')[0], note: '', status: 'abandoned', updatedAt: at + 9 }]);
  assert.deepEqual(live('sessions').map((s) => [s.status, s.note]), [['abandoned', 'Good one']]);
  my.engine.startBreak(); assert.equal(ringsHere(), true); await until(async () => (await has('running', 'running')).phase === 'break');
});

test('iPhone: without notifications there, this Mac rings', async () => { await phone(running()); assert.equal(ringsHere(), true); await phone(running({ bell: 'clock', updatedAt: Date.now() + 9 })); assert.equal(ringsHere(), false); });

test('iPhone: what a person does later wins, and nothing gets lost', async () => {
  timer.start({ tagId: 'design', minutes: 25 }); const mine = my.engine.s.sessionId; const early = Date.now() - 1000;
  await phone(running({ updatedAt: early })); assert.equal(my.engine.s.sessionId, mine); // older news
  ahead = 10 * MIN; await phone(running({ startedAt: Date.now(), updatedAt: Date.now() })); assert.equal(my.engine.s.sessionId, 'from-phone');
  assert.deepEqual(live('sessions').map((s) => [s.id, s.status, Math.round(s.focusSec / 60)]), [[mine, 'abandoned', 10]]);
  timer.giveUp(); assert.ok(my.store.data.sessions.find((s) => s.id === 'from-phone').deleted); await until(async () => (await has('running', 'running')).phase === 'idle');
  const before = { ...my.store.data.shared }; timer.pause(); assert.deepEqual(my.store.data.shared, before); // there was nothing to pause
});

test('iPhone: without one, everything is as before', async () => {
  await my.phone.disconnect(true); delete my.store.data.shared; timer.start({ minutes: 25 }); assert.equal(my.store.data.shared, undefined); assert.equal(ringsHere(), true);
  ahead = 26 * MIN; my.engine.tick(); assert.ok(live('sessions')[0].updatedAt > realNow() + 25 * MIN); assert.deepEqual(snapshot().phone, { step: null });
});

// ---- What somebody could do who has the code of a phone ----
const DAY = 864e5; const at = (n = 0) => Date.now() + n;

test('iPhone: no statistics, notes, ratings, goals or earlier sessions ever leave this Mac', async () => {
  const [read] = live('tasks'); const [stretch] = live('habits'); const { store } = my; const old = Date.now() - 40 * DAY;
  store.upsertSession({ id: 'past', tagId: 'reading', start: old, end: old + 15e5, focusSec: 1500, plannedSec: 1500, mode: 'countdown', status: 'done', note: 'SECRET session note', taskId: read.id });
  store.saveRating({ id: '2026-12-01', day: '2026-12-01', note: 'SECRET day note' }); store.saveRating({ id: '2026-12-01|reading', day: '2026-12-01', tagId: 'reading', score: 7 });
  store.upsertSkill({ id: 'skill', name: 'SECRET skill' }); store.upsertTask({ id: 'goals', text: 'SECRET heading', goal: true }); store.upsertTask({ id: 'week', text: 'SECRET weekly goal', week: '2026-12-27' }); store.upsertTask({ id: 'file', text: 'SECRET file', file: true });
  store.upsertTask({ id: 'long-ago', text: 'SECRET finished task', done: old }); store.upsertTask({ id: read.id, extraSec: 4321 });
  for (let n = 0; n < 60; n += 1) { const day = dayKey(Date.now() - n * DAY); store.saveHabit({ id: `${day}|${stretch.id}`, day, habit: stretch.id }); }
  changed({ data: true }); await until(() => has('habit', `${dayKey(Date.now())}|${stretch.id}`)); await until(() => !my.phone.busy);
  const all = await opened(); const text = JSON.stringify(all); assert.ok(!/SECRET|4321|"note"|"score"|extraSec/.test(text)); assert.ok(!text.includes('past'));
  assert.deepEqual([...new Set(all.map(([kind]) => kind))].sort(), ['habit', 'running', 'settings', 'tag', 'task']); assert.equal(all.filter(([, r]) => r.day).length, 8);
});

test('iPhone: what is over is taken off the service', async () => {
  const [read] = live('tasks'); const [stretch] = live('habits'); const day = dayKey(Date.now());
  tasks.saveTask({ id: read.id, done: true }); habits.markHabit({ habit: stretch.id, day, kept: true }); await until(async () => (await has('task', read.id)).done && has('habit', `${day}|${stretch.id}`));
  await phone(['session', { id: 'done-there', tagId: 'reading', start: at(-2e6), end: at(-5e5), focusSec: 1500, plannedSec: 1500, mode: 'countdown', status: 'done', updatedAt: at() }]);
  assert.ok(live('sessions').some((s) => s.id === 'done-there')); await until(async () => !(await has('session', 'done-there'))); // only this Mac has it now
  ahead = 10 * DAY; changed(); await until(async () => !(await has('task', read.id)) && !(await has('habit', `${day}|${stretch.id}`))); assert.ok(live('tasks').some((t) => t.id === read.id) && live('habits').some((r) => r.day === day));
});

test('iPhone: it has no way to settings, tags, goals, ratings, notes or old sessions', async () => {
  const { store } = my; const before = Date.now() - 3 * DAY; const thesis = live('tasks')[1];
  store.upsertSession({ id: 'past', tagId: 'reading', start: before, end: before + 15e5, focusSec: 1500, plannedSec: 1500, mode: 'countdown', status: 'done', note: 'Mine' }); store.upsertTask({ id: 'old', text: 'Old', done: before }); store.saveRating({ id: '2026-12-01', day: '2026-12-01', note: 'Mine' }); changed({ data: true }); await until(() => !my.phone.busy);
  const mine = () => JSON.stringify([settings(), store.data.tags, store.data.ratings, store.data.skills, store.data.habits, store.data.sessions, store.data.tasks.filter((t) => ['old', thesis.id].includes(t.id))], (k, v) => (k === 'updatedAt' ? undefined : v)); const was = mine();
  const [stretch] = live('habits'); const gone = (kind, id) => [kind, { id, deleted: true, updatedAt: at(9) }]; const long = (kind, r) => [kind, { updatedAt: at(9), ...r }];
  await phone(gone('task', thesis.id), gone('task', 'old'), gone('habit', stretch.id), gone('session', 'past'), gone('tag', 'reading'), gone('ratings', '2026-12-01'), gone('sessions', 'past'), gone('running', 'running'), gone('habit', `2026-12-01|${stretch.id}`), gone('__proto__', 'x'), gone('constructor', 'x'),
    long('task', { id: thesis.id, text: 'Changed', created: 1, done: null }), long('settings', { id: 'settings', cycle: 1, shortBreak: 1, longBreak: 1, hour24: true, lastTagId: null, lastMinutes: 1 }), long('settings', { id: 'settings', blockMode: 'all' }), long('tag', { id: 'reading', name: 'Changed', color: '#000000' }),
    long('session', { id: 'past', tagId: 'music', start: before, end: before + 1, focusSec: 0, plannedSec: 0, mode: 'countdown', status: 'abandoned' }), long('session', { id: 'past', tagId: 'music', start: at(-1e6), end: at(-1e5), focusSec: 9, plannedSec: 0, mode: 'countdown', status: 'abandoned' }),
    long('habit', { id: `${dayKey(Date.now())}|nobody`, day: dayKey(Date.now()), habit: 'nobody' }), long('skill', { id: 's', name: 'x' }));
  assert.equal(mine(), was); await until(async () => !(await has('tag', 'reading')).deleted && (await has('settings', 'settings')).cycle === 4 && !(await has('habit', stretch.id)).deleted); // the phone gets ours back
  assert.equal({}.deleted, undefined); assert.equal(my.engine.s.phase, 'idle');
  await until(async () => !(await opened()).some((x) => x && ['skill', 'ratings', 'sessions', '__proto__'].includes(x[0]))); // and the service doesn't keep it either
});

test('iPhone: a session that was finished stays finished', async () => {
  timer.start({ tagId: 'reading', minutes: 25 }); const id = my.engine.s.sessionId; const begun = my.engine.s.startedAt; ahead = 26 * MIN; my.engine.tick(); assert.equal(live('sessions').length, 1);
  await phone(['session', { id, deleted: true, updatedAt: at(9) }]); assert.equal(live('sessions').length, 1);
  // Keep Going on another session would write over this one
  await phone(running({ sessionId: id, startedAt: at(-6e4), phase: 'done', completedAt: at(), updatedAt: at(10) })); assert.equal(my.engine.s.startedAt, begun); await until(async () => (await has('running', 'running')).startedAt === begun); // the phone gets ours back
  await phone(running({ sessionId: 'x', startedAt: at(-20 * DAY), phase: 'done', completedAt: at(), updatedAt: at(20) })); assert.equal(my.engine.s.startedAt, begun);
  await phone(running({ tagId: 'nobody', taskId: 'nothing', updatedAt: at(30) })); assert.deepEqual([my.engine.s.phase, my.engine.s.tagId, my.engine.s.taskId], ['focus', null, null]);
});

test('iPhone: words are only words, and a time from far ahead locks nothing', async () => {
  const [read] = live('tasks'); const nasty = '<img src=x onerror=alert(1)>\u202e\n$(rm -rf ~)';
  await phone(['task', { ...read, text: nasty, file: true, goal: true, week: '2026-12-27', away: true, extraSec: 1e9, updatedAt: at(9) }], ['task', { id: '../../x', text: 'x'.repeat(9e4), created: 1, updatedAt: at() }], ['habit', { id: 'h2', name: 'y', color: 'url(https://example.com)', created: 1, updatedAt: at() }], ['task', { ...read, text: 'From 2099', updatedAt: at(9e11) }], ['task', { ...read, text: 'For ever', updatedAt: Number.MAX_SAFE_INTEGER }], running({ updatedAt: Number.MAX_SAFE_INTEGER }), running({ startedAt: at(1e12), updatedAt: at(5) }));
  const task = live('tasks').find((t) => t.id === read.id); assert.deepEqual(Object.keys(task).sort(), Object.keys(read).sort()); assert.equal(task.text, '<img src=x onerror=alert(1)> $(rm -rf ~)'); assert.equal(my.engine.s.phase, 'idle');
  assert.equal(live('tasks').find((t) => t.id === '../../x').text.length, 500); assert.equal(live('habits').length, 1); // an id is never a path
  tasks.saveTask({ id: read.id, text: 'Read' }); assert.equal(live('tasks').find((t) => t.id === read.id).text, 'Read'); timer.start({ minutes: 25 }); assert.equal(my.engine.s.phase, 'focus');
});

test('iPhone: a long text that the phone has cut short stays whole, and there is an end to new things', async () => {
  my.store.upsertTask({ id: 'long', text: 'y'.repeat(700) }); changed({ data: true }); const got = await until(() => has('task', 'long')); assert.equal(got.text.length, 500);
  await phone(['task', { ...got, done: at(), updatedAt: at(9) }]); const long = live('tasks').find((t) => t.id === 'long'); assert.equal(long.text.length, 700); assert.ok(long.done);
  const said = []; bus.on('phone', ([title]) => said.push(title));
  await phone(...Array.from({ length: 300 }, (_, n) => ['task', { id: `spam${n}`, text: 'Spam', created: 1, done: null, updatedAt: at() }]), ...Array.from({ length: 80 }, (_, n) => ['habit', { id: `spam${n}`, name: `Spam ${n}`, color: '#CA6C27', created: 1, updatedAt: at() }]));
  assert.ok(live('tasks').length <= 203); assert.equal(live('habits').length, 50);
  for (let n = 0; n < 130; n += 1) await my.phone.takeIn([await seal(await my.phone.ready(), ...running({ updatedAt: at(100 + n) }))]).catch(() => {}); assert.equal(my.phone.state().line, 'flood'); assert.match(said.at(-1), /paused the line/);
});
