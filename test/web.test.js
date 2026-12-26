import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { bridges, burst, dotSize } from '../src/renderer/web-layout.js';
import { seeded } from '../src/renderer/clusters.js';
import { knotOf } from '../src/renderer/painters/knot.js';
import { readFacts } from '../src/shared/facts.js';

const random = seeded('web');
const some = (days) => Array.from({ length: days }, (_, d) => Array.from({ length: 1 + Math.floor(random() * 4) }, () => ({ day: `d${d}`, r: dotSize(300 + random() * 5000) }))).flat();

test('web: dots lie apart and inside the circle, and each day hangs together on its first dot', () => {
  for (const days of [1, 3, 12, 31]) {
    const items = some(days); const { hub, at, up, r } = burst(`tag${days}`, 10, items, 30);
    assert.deepEqual(burst(`tag${days}`, 10, items, 30).at, at);
    at.forEach((p, i) => {
      assert.ok(Math.hypot(p.x, p.y) + items[i].r <= r + 1.5);
      assert.ok(Math.hypot(p.x - hub.x, p.y - hub.y) > 10 + items[i].r);
      for (let j = 0; j < i; j++) assert.ok(Math.hypot(p.x - at[j].x, p.y - at[j].y) > items[i].r + items[j].r, `${days} days: ${i} and ${j}`);
      const first = items.findIndex((it) => it.day === items[i].day); assert.equal(up[i], first === i ? -1 : first);
    });
  }
});

test('web: one more session leaves the others about where they were', () => {
  const items = some(14); const less = burst('a', 10, items.slice(0, -1)); const more = burst('a', 10, items);
  const moved = less.at.map((p, i) => Math.hypot(p.x - less.hub.x - (more.at[i].x - more.hub.x), p.y - less.hub.y - (more.at[i].y - more.hub.y)));
  assert.ok(moved.sort((a, b) => a - b)[Math.floor(moved.length / 2)] < 12, `${moved.at(-1)}`);
});

test('web: hubs that share days are joined, never through the clock and never across the window', () => {
  const hub = (x, y, ...days) => ({ x, y, mx: x, my: y, radius: 40, days: new Set(days) });
  const clock = { x: 0, y: 0, w: 100, h: 40 };
  assert.deepEqual(bridges([hub(-300, 0, 'a'), hub(300, 0, 'a')], [clock]), []);
  assert.deepEqual(bridges([hub(-300, 200, 'a', 'b'), hub(300, 200, 'a', 'b')], [clock]), [[0, 1, 2]]);
  assert.deepEqual(bridges([hub(-300, 200, 'a'), hub(300, 200, 'a')], [clock], 500), []);
  assert.deepEqual(bridges([hub(-300, 200, 'a'), hub(300, 200, 'b')], [clock]), []);
});

test('web: a knot stays the same for a session and holds together', () => {
  for (const n of [3, 5, 16]) {
    const { dots, lines } = knotOf(77 + n, n); assert.equal(dots.length, n);
    const seen = new Set([0]); for (let k = 0; k < n; k++) for (const [a, b] of lines) if (seen.has(a) || seen.has(b)) { seen.add(a); seen.add(b); }
    assert.equal(seen.size, n);
  }
});

test('web: the theme has its sound and notes, and the rare finds keep their ids', () => {
  const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../src/themes/web'); const t = JSON.parse(fs.readFileSync(path.join(dir, 'theme.json'), 'utf8'));
  assert.ok(fs.existsSync(path.join(dir, t.sound.file))); assert.equal(t.tagColors.length, 11);
  assert.deepEqual(t.pieces.rare.slice(0, 3).map((r) => r.id), ['golden-thread', 'mystic-rose', 'orb-web']);
  const { entries } = readFacts(JSON.parse(fs.readFileSync(path.join(dir, t.facts), 'utf8'))); assert.equal(new Set(entries.map((e) => e.id)).size, entries.length); for (const e of entries) assert.ok(e.id && e.title && e.text.length);
});
