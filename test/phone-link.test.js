import test from 'node:test';
import assert from 'node:assert/strict';
import { Engine } from '../src/main/engine.js';
import { cutOff, keysOf, later, newCode, open, readCode, recentDays, ringOf, seal, showCode } from '../src/shared/phone-link.js';
import { readAddress } from '../src/main/phone.js';

test('a code can be shown, typed and pasted', () => {
  const code = newCode();
  assert.match(code, /^[0-9A-HJKMNP-TV-Z]{25}$/);
  assert.equal(readCode(showCode(code)), code);
  assert.equal(readCode(` ${showCode(code).toLowerCase().replaceAll('-', ' ')}\n`), code);
  assert.equal(readCode(`https://ripen.example.workers.dev/#${code}`), code);
  assert.equal(readCode('oil00-00000-00000-00000-00000'), '0110000000000000000000000'); // letters that look like numbers
  for (const bad of ['', null, 'hello', `${code}A`, code.slice(1), `${code.slice(1)}U`]) assert.equal(readCode(bad), null);
  assert.equal(new Set(Array.from({ length: 200 }, newCode)).size, 200);
});

test('a record opens with the same code only, and cannot be changed on the way', async () => {
  const mine = await keysOf(newCode()); const other = await keysOf(newCode());
  const task = { id: 'a', text: 'Call the bank – späť 🍅', created: 1, done: null, updatedAt: 5 };
  const locked = await seal(mine, 'task', task);
  assert.deepEqual(await open(mine, locked), ['task', task]);
  assert.ok(!JSON.stringify(locked).includes('bank'));
  assert.equal(await open(other, locked), null);
  assert.equal(await open(mine, { ...locked, at: 6 }), null);
  const second = await seal(mine, 'task', { ...task, id: 'b' });
  assert.equal(await open(mine, { ...second, data: locked.data }), null);
  assert.equal((await seal(mine, 'task', { ...task, updatedAt: 9 })).id, locked.id); // so that the newest can replace it
  assert.notEqual((await seal(mine, 'tag', task)).id, locked.id);
});

test('the phone rings only for a countdown or a break that it started', () => {
  const run = { device: 'phone', phase: 'focus', mode: 'countdown', startedAt: 1000, pausedMs: 500, pausedAt: null, plannedSec: 60, cyclePos: 0, extending: false };
  assert.deepEqual(ringOf(run), { at: 61500, say: 'short' });
  assert.equal(ringOf({ ...run, cyclePos: 3 }).say, 'long');
  assert.deepEqual(ringOf({ ...run, phase: 'break', breakSec: 10 }), { at: 11500, say: 'break' });
  for (const quiet of [{ device: 'mac' }, { pausedAt: 5 }, { extending: true }, { mode: 'stopwatch' }, { phase: 'idle' }, { phase: 'done' }]) assert.equal(ringOf({ ...run, ...quiet }), null);
  assert.equal(ringOf({ ...run, bell: 'clock', pausedMs: 0 }), null); // the Clock rings
  assert.equal(ringOf({ ...run, bell: 'clock' }).at, 61500); // the Clock rang too early, because of the pause
});

test('a session is kept when another device starts one without knowing of it', () => {
  const t = { v: 1e12 }; const make = (id, dev) => { const e = new Engine({ now: () => t.v, newId: () => id, getSettings: () => ({ cycle: 4 }), onSave() {}, onDrop() {}, onEvent() {} }); e.start({ tagId: dev, minutes: 25 }); return e.s; };
  const mine = make('one', 'x'); t.v += 10 * 60000;
  const theirs = { ...make('two', 'y'), updatedAt: t.v };
  assert.deepEqual(cutOff(Engine, mine, theirs), { id: 'one', tagId: 'x', start: 1e12, end: t.v, focusSec: 600, plannedSec: 1500, mode: 'countdown', status: 'abandoned' });
  assert.equal(cutOff(Engine, mine, { ...theirs, sessionId: 'one' }), null);
  assert.equal(cutOff(Engine, mine, { ...theirs, updatedAt: 1e12 + 60000 }), null); // under five minutes
  assert.equal(cutOff(Engine, mine, { ...theirs, updatedAt: 1e12 + 3600e3 }).status, 'done'); // it had run to its end
  assert.equal(cutOff(Engine, { ...mine, phase: 'idle' }, theirs), null);
});

test('small things', () => {
  assert.equal(later({ updatedAt: 50 }, 10), 51); assert.equal(later(null, 10), 10); assert.equal(later({ updatedAt: 5 }, 10), 10);
  assert.equal(readAddress(' ripen.k.workers.dev/ '), 'https://ripen.k.workers.dev');
  assert.equal(readAddress('https://ripen.k.workers.dev/#ABC'), 'https://ripen.k.workers.dev');
  for (const bad of ['', 'hello', 'http://ripen.k.workers.dev', 'ftp://a.b']) assert.equal(readAddress(bad), null);
});

test('the phone gets the habits and the days of about a year', () => {
  const now = new Date(2026, 11, 28, 22).getTime();
  const list = [{ id: 'h', name: 'Stretch', created: 1 }, { id: '2026-12-28|h', day: '2026-12-28', habit: 'h' }, { id: '2025-12-28|h', day: '2025-12-28', habit: 'h' }, { id: '2025-01-01|h', day: '2025-01-01', habit: 'h' }, { id: '2024-01-01|h', deleted: true }];
  assert.deepEqual(recentDays(list, now).map((r) => r.id), ['h', '2026-12-28|h', '2025-12-28|h', '2024-01-01|h']);
});
