import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { Wallpaper } from '../src/main/wallpaper.js';

/** A Mac with a few desktops, each with its own wallpaper. */
function mac() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wall-'));
  const m = { dir, spaces: ['file:///Pictures/Ink%20monk.heic', 'file:///Pictures/Lake.jpg', null].map((url) => ({ url, scaling: 1, clipping: false })), at: 0, asked: 0, free: true, stuck: false, told: null };
  m.ask = async (to) => { m.asked += 1; if (to && !m.stuck) m.spaces[m.at] = { url: to.url, scaling: to.scaling, clipping: to.clipping }; return { done: !to || !m.stuck, ...m.spaces[m.at] }; };
  m.open = () => new Wallpaper(path.join(dir, 'w'), { ask: m.ask, free: () => m.free, tell: (t) => { m.told = t; } });
  m.go = (w, at) => { m.at = at; return w.look(); };
  m.shown = (at) => fs.readFileSync(fileURLToPath(m.spaces[at].url), 'utf8');
  return m;
}
const first = 'file:///Pictures/Ink%20monk.heic';

test('every desktop gets the picture when it is visited, and its own wallpaper back', async () => {
  const m = mac(); const w = m.open();
  await w.want(true); assert.equal(m.spaces[0].url, first); // no picture yet
  await w.picture(Buffer.from('one'), 'k1'); assert.equal(m.shown(0), 'one'); assert.equal(w.key, 'k1');
  await m.go(w, 1); assert.equal(m.shown(1), 'one'); assert.notEqual(m.spaces[0].url, m.spaces[1].url);
  await w.picture(Buffer.from('two'), 'k2'); assert.equal(m.shown(1), 'two'); assert.equal(m.shown(0), 'one');
  await m.go(w, 0); assert.equal(m.shown(0), 'two');
  assert.equal(fs.readdirSync(w.dir).filter((f) => f.endsWith('.jpg')).length, 3);
  await w.want(false); assert.deepEqual(m.spaces[0], { url: first, scaling: 1, clipping: false }); assert.equal(m.shown(1), 'two'); assert.equal(w.used, true);
  await m.go(w, 1); assert.equal(m.spaces[1].url, 'file:///Pictures/Lake.jpg'); assert.equal(w.used, false);
  const asked = m.asked; await m.go(w, 0); assert.equal(m.asked, asked); // nothing is left to look for
});

test('it goes on after a restart, also with putting back', async () => {
  const m = mac(); let w = m.open(); await w.want(true); await w.picture(Buffer.from('one'), 'k1');
  w = m.open(); assert.equal(w.key, 'k1'); await w.want(true); const { url } = m.spaces[0]; assert.equal(m.shown(0), 'one');
  await m.go(w, 0); assert.equal(m.spaces[0].url, url);
  w = m.open(); await w.look(); assert.equal(m.spaces[0].url, first);
});

test('it waits for a desktop with Ripen on it, and leaves alone what it could not put back', async () => {
  const m = mac(); const w = m.open(); await w.want(true); m.free = false; await w.picture(Buffer.from('one'), 'k'); assert.equal(m.asked, 0);
  m.free = true; await w.go(); assert.equal(m.shown(0), 'one'); const { asked } = m; await w.go(); assert.equal(m.asked, asked);
  await m.go(w, 2); assert.equal(m.spaces[2].url, null);
});

test('a wallpaper chosen in the meantime is the one that comes back', async () => {
  const m = mac(); const w = m.open(); await w.want(true); await w.picture(Buffer.from('one'), 'k');
  m.spaces[0] = { url: 'file:///Pictures/New.jpg', scaling: 3, clipping: true }; await m.go(w, 0); assert.equal(m.shown(0), 'one');
  await w.want(false); assert.equal(m.spaces[0].url, 'file:///Pictures/New.jpg');
});

test('when macOS refuses, nothing is lost and it is told', async () => {
  const m = mac(); const w = m.open(); await w.want(true); m.stuck = true; await w.picture(Buffer.from('one'), 'k');
  assert.match(m.told.error, /old wallpaper/); assert.equal(m.spaces[0].url, first); assert.equal(w.used, false);
  m.stuck = false; await m.go(w, 0); m.stuck = true; await w.want(false); assert.match(m.told.error, /back/); assert.equal(w.used, true);
  m.stuck = false; await m.go(w, 0); assert.equal(m.spaces[0].url, first);
});
