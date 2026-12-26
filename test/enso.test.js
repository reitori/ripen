import test from 'node:test';
import assert from 'node:assert/strict';
import { describeEnso, inkMap, settledUpTo } from '../src/renderer/painters/enso-brush.js';

const size = 260;
const radius = 100;
const TAU = Math.PI * 2;
/** Ink found along a ray from the center, at a distance along the stroke. */
function inkAt(map, seed, along) {
  const angle = describeEnso(seed, radius).start + along; // both kinds of stroke land in the same place
  let most = 0;
  for (let d = radius * 0.5; d < radius * 1.1; d++) {
    const x = Math.floor(size / 2 + Math.cos(angle) * d);
    const y = Math.floor(size / 2 + Math.sin(angle) * d);
    most = Math.max(most, map[y * size + x]);
  }
  return most;
}

test('the same session always gets the same circle, and others differ', () => {
  assert.deepEqual(inkMap({ seed: 42, size, radius }), inkMap({ seed: 42, size, radius }));
  assert.notDeepEqual(inkMap({ seed: 42, size, radius }), inkMap({ seed: 43, size, radius }));
});

/** The widest stretch of clean paper along the circle, in radians. */
function widestGap(map, seed) {
  let run = 0;
  let widest = 0;
  for (let along = 0.3; along < TAU + 0.3; along += 0.05) {
    run = inkAt(map, seed, along % TAU) < 0.12 ? run + 0.05 : 0;
    widest = Math.max(widest, run);
  }
  return widest;
}

test('a finished circle is closed all the way round', () => {
  for (let seed = 1; seed <= 200; seed++) {
    const gap = widestGap(inkMap({ seed, size, radius }), seed);
    assert.ok(gap === 0, `seed ${seed} has a gap of ${gap.toFixed(2)}`);
  }
});

test('an unfinished circle stops where the session stopped and is always clearly open', () => {
  for (const progress of [0.1, 0.25, 0.5, 0.75, 0.9, 0.99]) {
    for (const seed of [5, 12, 20, 31, 40, 77]) {
      const map = inkMap({ seed, progress, size, radius });
      assert.ok(inkAt(map, seed, progress * TAU * 0.35) > 0.5, `seed ${seed} at ${progress} has ink before the end`);
      const gap = widestGap(map, seed);
      assert.ok(gap > 1.1, `seed ${seed} at ${progress} has a gap of only ${gap.toFixed(2)}`);
    }
  }
});

test('what is painted stays put while the live circle grows', () => {
  for (const seed of [3, 8, 21]) {
    const upTo = settledUpTo(seed, radius, 0.4);
    const early = inkMap({ seed, progress: 0.4, size, radius, live: true, window: [-1, upTo] });
    const late = inkMap({ seed, progress: 0.9, size, radius, live: true, window: [-1, upTo] });
    assert.deepEqual(early, late);
  }
});

test('ink stays inside the square Ripen gives each piece', () => {
  for (let seed = 1; seed <= 60; seed++) {
    const box = 156;
    const map = inkMap({ seed, size: box, radius: (box / 2.6) * 1.02 });
    for (let i = 0; i < box; i++) assert.ok(map[i] + map[(box - 1) * box + i] + map[i * box] + map[i * box + box - 1] === 0, `seed ${seed} touches the edge`);
  }
});
