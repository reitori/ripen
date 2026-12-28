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
  m.now = (to = null) => { if (to && !m.stuck) m.spaces[m.at] = { url: to.url, scaling: to.scaling, clipping: to.clipping }; return { done: !to || !m.stuck, ...m.spaces[m.at] }; };
  // The list that macOS keeps of all desktops. Here it is a file with their addresses.
  m.mac = {
    STORE: path.join(dir, 'Index.plist'), moving: false,
    asText: (f) => fs.readFileSync(f, 'utf8'), plain: () => !m.mac.moving,
    putAllBack(earlier) {
      if (m.mac.gone) throw new Error('no list'); m.mac.used = true; const left = new Set();
      m.spaces.forEach((s, i) => { const id = s.url?.match(/ripen-(.{36})-/)?.[1]; if (!id) return; const [was] = earlier(id); if (was) m.spaces[i] = JSON.parse(was)[i]; else left.add(id); });
      return left;
    },
  };
  m.write = () => fs.writeFileSync(m.mac.STORE, JSON.stringify(m.spaces)); m.write();
  m.open = () => new Wallpaper(path.join(dir, 'w'), { ask: async (to) => { const r = await m.ask(to); m.write(); return r; }, now: m.now, mac: m.mac, free: () => m.free, tell: (t) => { m.told = t; } });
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

test('quitting puts every wallpaper back at once', async () => {
  const m = mac(); const w = m.open(); const before = structuredClone(m.spaces); await w.want(true); await w.picture(Buffer.from('one'), 'k'); await m.go(w, 1); m.at = 0;
  w.quit(); assert.deepEqual(m.spaces, before); assert.equal(m.mac.used, true); assert.equal(w.used, false); assert.equal(m.told.quit, true); assert.equal(m.told.desktops, 0);
  assert.deepEqual(fs.readdirSync(w.dir).filter((f) => /^(ripen|before)-/.test(f)), []);
  await m.go(w, 1); await w.picture(Buffer.from('two'), 'k2'); assert.deepEqual(m.spaces, before); // nothing comes after it
  const next = m.open(); await next.want(true); assert.equal(m.shown(1), 'two'); // the next start goes on
});

test('one desktop needs no change of the list, unless its wallpaper was more than a picture', async () => {
  for (const moving of [false, true]) {
    const m = mac(); m.mac.moving = moving; const w = m.open(); await w.want(true); await w.picture(Buffer.from('one'), 'k');
    w.quit(); assert.equal(m.spaces[0].url, first); assert.equal(!!m.mac.used, moving); assert.equal(w.used, false);
  }
  const m = mac(); m.mac.moving = true; const w = m.open(); await w.want(true); await w.picture(Buffer.from('one'), 'k'); await w.want(false); assert.equal(m.mac.used, true); assert.equal(m.spaces[0].url, first); assert.equal(w.used, false);
});

test('without a list, quitting brings back the desktop in front, and the others when they are next seen', async () => {
  const m = mac(); m.mac.gone = true; let w = m.open(); await w.want(true); await w.picture(Buffer.from('one'), 'k'); await m.go(w, 1); w.quit();
  assert.equal(m.spaces[1].url, 'file:///Pictures/Lake.jpg'); assert.equal(m.shown(0), 'one'); assert.equal(w.used, true); assert.match(m.told.others, /no list/);
  w = m.open(); await m.go(w, 0); assert.equal(m.spaces[0].url, first); assert.equal(w.used, false);
});
