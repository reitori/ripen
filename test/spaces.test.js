import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Spaces } from '../src/main/spaces.js';

const RIPEN = { pid: 1, path: '/Applications/Ripen.app', own: true };
const [DIA, CLAUDE, FINDER, HELPER] = ['/Applications/Dia.app', '/Applications/Claude.app', '/System/Library/CoreServices/Finder.app', '/System/Library/CoreServices/WindowManager.app'].map((path, i) => ({ pid: 10 + i, path, own: false }));
/** A Mac with a clock that only moves when told. */
function mac(front, apps, keys = 60000) {
  const m = { t: 1e6, due: [], did: [], seen: { front, apps, keys, shown: true }, raised: 0 };
  m.s = new Spaces({
    look: () => m.seen, now: () => m.t, later: (f, ms) => m.due.push([m.t + ms, f]), up: () => m.raised,
    focus: () => { m.did.push('ripen'); m.seen.front = RIPEN; }, give: (to) => { m.did.push(to.path); m.seen.front = to; }, lower: () => { m.did.push('lower'); m.raised = 0; },
  });
  m.pass = (ms) => { const end = m.t + ms; for (;;) { m.due.sort((a, b) => a[0] - b[0]); if (!m.due.length || m.due[0][0] > end) break; const [t, f] = m.due.shift(); m.t = Math.max(m.t, t); f(); } m.t = end; };
  return m;
}

test('on a desktop with only Ripen, no other app stays active', () => {
  for (const front of [DIA, CLAUDE]) { const m = mac(front, []); m.s.moved(); m.pass(0); assert.deepEqual(m.did, ['ripen']); m.pass(3000); assert.deepEqual(m.did, ['ripen']); }
  const m = mac(FINDER, []); m.s.moved(); m.pass(3000); assert.deepEqual(m.did, []); // the Finder is at home there
});

test('it also notices when the other app comes a moment later', () => {
  const m = mac(FINDER, []); m.s.moved(); m.pass(130); m.seen.front = DIA; m.s.other(); assert.deepEqual(m.did, ['ripen']);
  const late = mac(FINDER, []); late.s.moved(); late.pass(5000); late.seen.front = DIA; late.s.other(); assert.deepEqual(late.did, []); // opened by the person
});

test('where other windows are, the one on top gets the keyboard', () => {
  const m = mac(RIPEN, [HELPER, CLAUDE, DIA]); m.s.moved(); m.pass(300); assert.deepEqual(m.did, []); // the list may still be the one from before
  m.pass(2000); assert.deepEqual(m.did, [CLAUDE.path]);
  const other = mac(CLAUDE, [CLAUDE]); other.s.moved(); other.pass(2000); assert.deepEqual(other.did, []);
});

test('from an empty desktop and back again, one step each', () => {
  const m = mac(CLAUDE, [CLAUDE]); m.seen.apps = []; m.s.moved(); m.pass(1000); m.seen.apps = [CLAUDE]; m.s.moved(); m.pass(1000); assert.deepEqual(m.did, ['ripen', CLAUDE.path]);
  m.seen.apps = []; m.s.moved(); m.pass(50); m.seen.apps = [CLAUDE]; m.s.moved(); m.pass(1000); assert.deepEqual(m.did.slice(2), ['ripen', CLAUDE.path]);
});

test('in front of the others, it goes behind them when the desktop changes, but not when it caused that', () => {
  const m = mac(RIPEN, [CLAUDE]); m.raised = m.t - 5000; m.s.moved(); assert.deepEqual(m.did, ['lower']); m.pass(1000); assert.deepEqual(m.did, ['lower', CLAUDE.path]);
  const own = mac(RIPEN, [CLAUDE]); own.raised = own.t - 400; own.s.moved(); own.pass(1000); assert.deepEqual(own.did, []);
});

test('Ripen comes in front with Cmd+Tab, and not when macOS made it the active app', () => {
  const asked = (m, ago = 250) => m.s.asked(m.t - ago);
  assert.equal(asked(mac(RIPEN, [CLAUDE], 300)), true);
  assert.equal(asked(mac(RIPEN, [CLAUDE], 9000)), false); // no key was touched
  assert.equal(asked(mac(RIPEN, [], 300)), false); // nothing is in the way
  let m = mac(RIPEN, [CLAUDE], 300); m.s.moved(); m.pass(400); assert.equal(asked(m), false); m.pass(3000); assert.equal(asked(m), true);
  m = mac(RIPEN, [CLAUDE], 300); const then = m.t; m.pass(200); m.s.moved(); assert.equal(m.s.asked(then), true); // out of the full screen of another app
  m = mac(DIA, []); m.s.moved(); m.pass(2000); m.seen.apps = [CLAUDE]; m.seen.keys = 100; m.s.steppedAt = m.t - 300; assert.equal(asked(m), false); // Ripen itself did it
});

test('without a list of windows it only looks at the time', () => {
  const m = mac(RIPEN, []); m.seen = null; m.s.moved(); m.s.other(); m.pass(600); assert.equal(m.s.asked(m.t), false); m.pass(3000); assert.equal(m.s.asked(m.t), true); m.s.giveWay(); assert.deepEqual(m.did, []);
});
