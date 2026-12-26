import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Quiet } from '../src/main/quiet.js';

/** A stand-in for macOS: which Focus is on, and the shortcuts that exist. */
function mac({ names = ['Ripen Focus'], focus = '' } = {}) {
  const m = { focus, names, calls: [], kept: [], fail: null };
  m.quiet = (on = null) => new Quiet({
    on, keep: (x) => m.kept.push(x), changed: () => {},
    async call([what, name], input) {
      if (m.fail) throw new Error(m.fail);
      if (what === 'list') return `Other\n${m.names.join('\n')}\n`;
      const word = name === 'Ripen On' ? 'on' : name === 'Ripen Off' ? 'off' : input.trim();
      m.calls.push(word);
      if (word === 'on') m.focus = 'Do Not Disturb';
      if (word === 'off') m.focus = '';
      return word === 'status' && m.focus ? `${m.focus}\n` : '';
    },
  });
  return m;
}

test('Do Not Disturb goes on and off with the session', async () => {
  const m = mac(); const q = m.quiet();
  await q.want(true); assert.equal(m.focus, 'Do Not Disturb'); assert.deepEqual(m.kept, ['Do Not Disturb']);
  await q.want(true); assert.equal(m.calls.length, 3, 'asks macOS only once');
  await q.want(false); assert.equal(m.focus, ''); assert.equal(m.kept.at(-1), null);
});
test("a Focus of the person's own is left alone", async () => {
  const m = mac({ focus: 'Work' }); const q = m.quiet();
  await q.want(true); await q.want(false); assert.equal(m.focus, 'Work'); assert.ok(!m.calls.includes('off'));
  const n = mac(); const p = n.quiet();
  await p.want(true); n.focus = 'Sleep'; await p.want(false); assert.equal(n.focus, 'Sleep');
});
test('quick changes end in the right state', async () => {
  const m = mac(); const q = m.quiet();
  q.want(true); q.want(false); q.want(true); await q.want(false); assert.equal(m.focus, '');
  q.want(false); await q.want(true); assert.equal(m.focus, 'Do Not Disturb');
});
test('it is turned off after a crash', async () => {
  const m = mac({ focus: 'Do Not Disturb' }); await m.quiet('Do Not Disturb').want(false); assert.equal(m.focus, '');
});
test('nothing happens without the shortcut, and it is found later', async () => {
  const m = mac({ names: [] }); const q = m.quiet();
  await q.want(true); assert.equal(q.state.ready, false); assert.deepEqual(m.calls, []);
  m.names = ['Ripen On', 'Ripen Off']; await q.want(false); await q.want(true); assert.equal(m.focus, 'Do Not Disturb');
  await q.want(false); assert.equal(m.focus, '');
});
test('an error is told and tried again next time', async () => {
  const m = mac(); const q = m.quiet(); await q.look();
  m.fail = 'no'; await q.want(true); assert.equal(q.state.error, 'no');
  m.fail = null; await q.want(false); await q.want(true); assert.equal(m.focus, 'Do Not Disturb'); assert.equal(q.state.error, null);
});
