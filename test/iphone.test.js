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
  const what = url.split('/api/')[1]; const { since, records = [] } = JSON.parse(body);
  if (what !== 'sync') return Response.json({ ok: true });
  for (const r of records) if (!(service.get(r.id)?.at >= r.at)) service.set(r.id, r);
  return Response.json({ records: [], rev: since, phones: service.phones || 0 });
}
const has = async (kind, id) => { const keys = await my.phone.ready(); for (const r of service.values()) { const got = await open(keys, r); if (got?.[0] === kind && got[1].id === id) return got[1]; } return null; };
/** The phone has done something. */
const phone = async (...records) => { const keys = await my.phone.ready(); await line.onmessage({ data: JSON.stringify({ records: await Promise.all(records.map(([kind, r]) => seal(keys, kind, r))), from: 0, rev: 0 }) }); await soon(5); };
const running = (over) => ['running', { id: 'running', device: 'phone', updatedAt: Date.now(), phase: 'focus', mode: 'countdown', tagId: 'reading', plannedSec: 1500, startedAt: Date.now(), pausedAt: null, pausedMs: 0, extending: false, sessionId: 'from-phone', completedAt: null, breakKind: null, breakSec: 0, taskId: null, asked: 0, askedAt: null, unanswered: false, cyclePos: 0, cycleDay: null, ...over }];
const live = (list) => my.store.data[list].filter((x) => !x.deleted);

beforeEach(async () => {
  my.phone?.stop(); ahead = 0; service = new Map(); n = 0; rung = [];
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
  tasks.saveTask({ id: thesis.id, done: true }); timer.startTask(thesis.id); await until(() => has('task', thesis.id)); // the phone shows what a session is for
  assert.equal((await has('running', 'running')).device, 'mac');
});

test('iPhone: tasks and habits from the phone, and what it deletes', async () => {
  const [read] = live('tasks'); const [stretch] = live('habits'); const day = dayKey(Date.now()); const at = Date.now() + 5; const seen = my.store.changes;
  await phone(['task', { ...read, done: at, updatedAt: at }], ['task', { id: 'new', text: 'Milk', created: at, done: null, updatedAt: at }], ['habit', { id: `${day}|${stretch.id}`, day, habit: stretch.id, updatedAt: at }]);
  assert.deepEqual(live('tasks').map((t) => [t.text, !!t.done]), [['Read', true], ['Thesis', false], ['Milk', false]]); assert.equal(live('habits').length, 2); assert.ok(my.store.changes > seen); // so the windows get the new lists
  await phone(['task', { id: 'new', deleted: true, updatedAt: at + 1 }], ['task', { ...read, text: 'Older', updatedAt: 5 }], ['task', { id: 'bad', updatedAt: at }], ['tag', { id: 'reading', deleted: true, updatedAt: at }]);
  assert.deepEqual(live('tasks').map((t) => t.text), ['Read', 'Thesis']); assert.ok(!my.store.data.tags.find((t) => t.id === 'reading').deleted);
  tasks.deleteTasks([read.id]); await until(async () => (await has('task', read.id)).deleted);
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
  await my.phone.disconnect(); delete my.store.data.shared; timer.start({ minutes: 25 }); assert.equal(my.store.data.shared, undefined); assert.equal(ringsHere(), true);
  ahead = 26 * MIN; my.engine.tick(); assert.ok(live('sessions')[0].updatedAt > realNow() + 25 * MIN); assert.deepEqual(snapshot().phone, { step: null });
});
