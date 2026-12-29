import test from 'node:test';
import assert from 'node:assert/strict';
import { Engine } from '../src/main/engine.js';
import { cutOff, hashOf, keysOf, later, nameOf, newCode, newSecret, open, readCode, ringOf, seal, showCode } from '../src/shared/phone-link.js';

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
  assert.notEqual((await seal(mine, 'tag', task)).id, locked.id); assert.equal(await nameOf(mine, 'task|a'), locked.id);
  assert.equal((await seal(mine, 'task', { ...task, text: 'Hi' })).data.length, locked.data.length); // the length gives nothing away
  assert.equal(await hashOf('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
});

test('the phone rings only for a countdown or a break that it started', () => {
  const run = { device: 'phone', phase: 'focus', mode: 'countdown', startedAt: 1000, pausedMs: 500, pausedAt: null, plannedSec: 60, cyclePos: 0, extending: false };
  assert.deepEqual(ringOf(run), { at: 61500, say: 'short' });
  assert.equal(ringOf({ ...run, cyclePos: 3 }).say, 'long');
  assert.deepEqual(ringOf({ ...run, phase: 'break', breakSec: 10 }), { at: 11500, say: 'break' });
  for (const quiet of [{ device: 'mac' }, { pausedAt: 5 }, { extending: true }, { mode: 'stopwatch' }, { phase: 'idle' }, { phase: 'done' }]) assert.equal(ringOf({ ...run, ...quiet }), null);
  assert.equal(ringOf({ ...run, bell: 'clock', pausedMs: 0 }), null); // the Clock rings
  assert.equal(ringOf({ ...run, bell: 'clock' }).at, 61500); // the Clock rang too early, because of the pause
  // For a task without an end, it asks after each hour. With a countdown it only rings at the end.
  const task = { ...run, taskId: 't', asked: 0 }; const open = { ...task, mode: 'stopwatch' };
  assert.deepEqual(ringOf(open, 4, 3600), { at: 3601500, say: 'still' }); assert.equal(ringOf({ ...open, asked: 2 }, 4, 3600).at, 3 * 3600e3 + 1500); assert.equal(ringOf({ ...task, extending: true }, 4, 3600).say, 'still');
  assert.equal(ringOf(task, 4, 3600).say, 'short'); for (const quiet of [{ device: 'mac' }, { pausedAt: 5 }, { taskId: null }, { phase: 'done' }]) assert.equal(ringOf({ ...open, ...quiet }, 4, 3600), null);
});

test('a session is kept when another device starts one without knowing of it', () => {
  const t = { v: 1e12 }; const make = (id, dev) => { const e = new Engine({ now: () => t.v, newId: () => id, getSettings: () => ({ cycle: 4 }), onSave() {}, onDrop() {}, onEvent() {} }); e.start({ tagId: dev, minutes: 25 }); return e.s; };
  const mine = make('one', 'x'); t.v += 10 * 60000;
  const theirs = { ...make('two', 'y'), updatedAt: t.v };
  assert.deepEqual(cutOff(Engine, mine, theirs), { id: 'one', tagId: 'x', start: 1e12, end: t.v, focusSec: 600, plannedSec: 1500, mode: 'countdown', status: 'abandoned' });
  assert.equal(cutOff(Engine, mine, { ...theirs, sessionId: 'one' }), null);
  assert.equal(cutOff(Engine, mine, { ...theirs, updatedAt: 1e12 + 60000 }), null); // under five minutes
  let short; cutOff(Engine, { ...mine, taskId: 'a' }, { ...theirs, updatedAt: 1e12 + 60000 }, (x) => { short = x; }); assert.deepEqual(short, { taskId: 'a', sec: 60 }); // which still count for a task
  assert.equal(cutOff(Engine, mine, { ...theirs, updatedAt: 1e12 + 3600e3 }).status, 'done'); // it had run to its end
  assert.equal(cutOff(Engine, { ...mine, phase: 'idle' }, theirs), null);
});

test('small things', () => {
  assert.equal(later({ updatedAt: 50 }, 10), 51); assert.equal(later(null, 10), 10); assert.equal(later({ updatedAt: 5 }, 10), 10);
  assert.match(newSecret(), /^[\w-]{43}$/); assert.notEqual(newSecret(), newSecret());
});
