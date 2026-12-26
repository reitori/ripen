import test from 'node:test';
import assert from 'node:assert/strict';
import { anchors, arrange, cluster, seeded } from '../src/renderer/clusters.js';

const random = seeded('test');
const group = (d, n) => Array.from({ length: n }, (_, i) => ({ id: `${d}-${i}`, r: 36 + random() * 45, linked: random() > 0.2 }));
const [w, h] = [1020, 760];
const area = { x0: -w / 2 + 10, x1: w / 2 - 10, y0: -h + 14, y1: -h * 0.11 };
const boxes = [{ x: 0, y: -500, w: 170, h: 57 }, { x: 0, y: -188, w: 72, h: 34 }];

test('a day keeps its shape when one more session joins it', () => {
  const items = group('a', 9);
  const less = cluster('a', items.slice(0, 8)); const more = cluster('a', items);
  assert.deepEqual(cluster('a', items), more);
  const step = [more.at[0].x - less.at[0].x, more.at[0].y - less.at[0].y];
  less.at.forEach((p, i) => { assert.ok(Math.abs(more.at[i].x - p.x - step[0]) < 1e-6); assert.ok(Math.abs(more.at[i].y - p.y - step[1]) < 1e-6); });
});

test('the pieces of a day lie apart, inside its circle, and one line leads to each finished one', () => {
  for (const n of [1, 2, 5, 14]) {
    const items = group(`n${n}`, n); const c = cluster(`n${n}`, items);
    c.at.forEach((p, i) => {
      assert.ok(Math.hypot(p.x, p.y) + items[i].r * 0.6 <= c.r + 1e-6);
      for (let j = 0; j < i; j++) assert.ok(Math.hypot(p.x - c.at[j].x, p.y - c.at[j].y) > (items[i].r + items[j].r) * 0.65);
    });
    const linked = items.filter((it) => it.linked).length;
    assert.equal(c.from.filter((f) => f >= 0).length, Math.max(0, linked - 1));
    c.from.forEach((f, i) => { if (f >= 0) assert.ok(items[i].linked && items[f].linked); });
  }
});

test('a month of days fits without two touching, clear of the clock and the button', () => {
  for (const n of [1, 3, 12, 31]) {
    const all = Array.from({ length: n }, (_, d) => cluster(`d${d}`, group(`d${d}`, 1 + Math.floor(random() * 9))));
    const found = arrange(anchors(Array(n).fill(null), area, boxes, 'm'), (zoom) => all.map((c) => Math.min(c.r * zoom, 150)), area, boxes, { full: 0.54, least: 0.2 });
    assert.equal(found.at.length, n);
    assert.ok(found.gap > 0, `${n} days: ${found.gap}`);
  }
});

test('days start out far from each other, and a new one leaves the others where they were', () => {
  const few = anchors(Array(6).fill(null), area, boxes, 'm'); const more = anchors([...few, null], area, boxes, 'm');
  assert.deepEqual(more.slice(0, 6), few);
  assert.ok(more.every((a, i) => more.every((b, j) => i === j || Math.hypot(a.x - b.x, a.y - b.y) > 120)));
});
