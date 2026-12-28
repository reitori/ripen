import assert from 'node:assert/strict';
import test from 'node:test';
import { isRecent, only, words } from '../src/shared/phone-records.js';

const now = new Date(2026, 11, 28, 22).getTime(); const DAY = 864e5;
const pass = (kind, r) => only(kind, { id: 'a', updatedAt: now, ...r }, now);
const run = { phase: 'focus', mode: 'countdown', tagId: 'reading', plannedSec: 1500, startedAt: now, pausedAt: null, pausedMs: 0, extending: false, sessionId: 's', completedAt: null, breakKind: null, breakSec: 0, taskId: null, asked: 0, askedAt: null, unanswered: false, cyclePos: 0, cycleDay: 'Mon Dec 28 2026', device: 'phone' };
const session = { tagId: 'reading', start: now - 15e5, end: now, focusSec: 1500, plannedSec: 1500, mode: 'countdown', status: 'done' };

test('only the fields that have a place on the phone go over', () => {
  const more = { note: 'private', extraSec: 900, score: 9, from: 'file', week: '2026-12-27', rare: true, minutes: 25 };
  assert.deepEqual(pass('task', { text: 'Read', created: 1, done: null, ...more }), { id: 'a', text: 'Read', created: 1, done: null, updatedAt: now });
  assert.deepEqual(pass('tag', { name: 'Reading', color: '#CA6C27', order: 1, archived: false, ...more }), { id: 'a', name: 'Reading', color: '#CA6C27', order: 1, archived: false, updatedAt: now });
  assert.deepEqual(pass('habit', { name: 'Stretch', color: '#CA6C27', created: 1, ...more }), { id: 'a', name: 'Stretch', color: '#CA6C27', created: 1, updatedAt: now });
  assert.deepEqual(pass('session', { ...session, ...more }), { id: 'a', ...session, updatedAt: now });
  assert.deepEqual(pass('running', { ...run, ...more }), { id: 'a', ...run, updatedAt: now });
  assert.deepEqual(pass('task', { deleted: true, text: 'Read' }), { id: 'a', deleted: true, updatedAt: now });
});

test('nothing else is a record, whatever it is called', () => {
  for (const kind of ['rating', 'ratings', 'skill', 'goal', '__proto__', 'constructor', 'toString', null, undefined]) assert.equal(pass(kind, { text: 'x', created: 1, day: '2026-12-28', score: 9, name: 'x', color: '#CA6C27' }), null);
  for (const r of [null, 5, 'x', [], {}]) assert.equal(only('task', r, now), null);
  for (const kind of ['settings', 'running']) assert.equal(pass(kind, { deleted: true }), null);
});

test('what has the wrong shape is refused', () => {
  const bad = (kind, good, ...changes) => { assert.ok(pass(kind, good)); for (const c of changes) assert.equal(pass(kind, { ...good, ...c }), null, JSON.stringify(c)); };
  bad('task', { text: 'Read', created: 1 }, { text: '' }, { text: 7 }, { text: '\u202e\n' }, { created: 'x' }, { done: 'yes' }, { done: now + 3 * DAY }, { id: '' }, { id: 'a\nb' }, { id: 'x'.repeat(121) }, { id: {} }, { updatedAt: now + 2 * DAY }, { updatedAt: 1.5 }, { updatedAt: -1 }, { updatedAt: Number.MAX_SAFE_INTEGER });
  bad('habit', { name: 'Stretch', color: '#CA6C27', created: 1 }, { color: 'url(https://example.com/x)' }, { name: ' ' }, { id: '2026-12-28|x' });
  bad('running', run, { phase: 'x' }, { mode: 'x' }, { device: 'tv' }, { plannedSec: 1e9 }, { plannedSec: NaN }, { startedAt: 0 }, { startedAt: now + 2 * DAY }, { pausedMs: -1 }, { pausedAt: 'x' }, { sessionId: {} }, { cyclePos: Infinity });
  bad('session', session, { start: 0 }, { end: now - 2e6 }, { end: now + 2 * DAY }, { focusSec: 1e6 }, { focusSec: -1 }, { status: 'x' }, { mode: 'x' }, { tagId: 5 });
});

test('the phone knows a week of the habits, and can change no other day', () => {
  const mark = (day, more) => only('habit', { id: `${day}|h`, day, habit: 'h', updatedAt: now, ...more }, now);
  assert.ok(mark('2026-12-28')); assert.ok(mark('2026-12-22')); assert.equal(mark('2026-12-20'), null); assert.equal(mark('2026-12-30'), null); assert.equal(mark('2026-13-01'), null);
  assert.equal(mark('2026-12-28', { habit: 'other' }), null); // its id says something else
  assert.ok(mark('2026-12-27', { deleted: true })); assert.equal(mark('2026-01-05', { deleted: true }), null);
  assert.equal(isRecent('2026-12-21', now), true); assert.equal(isRecent('yesterday', now), false);
});

test('words come without marks that hide something, and not too many', () => {
  assert.equal(words(' Call\nthe\u202ebank\u0000 ', 50), 'Call the bank'); assert.equal(words('x'.repeat(900), 500).length, 500); assert.equal(words('späť 🍅 <b>', 50), 'späť 🍅 <b>'); assert.equal(words({}, 5), '');
});
