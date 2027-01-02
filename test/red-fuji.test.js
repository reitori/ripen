import test from 'node:test';
import assert from 'node:assert/strict';
import { readTheme } from '../src/main/themes.js';

test('Red Fuji pairs each seal with its character and uses a brush for partial sessions', () => {
  const theme = readTheme(new URL('../src/themes/red-fuji/', import.meta.url).pathname, 'red-fuji', true);
  const { done, abandoned, names } = theme.pieces;
  assert.equal(new Set(done.images).size, 12);
  assert.equal(names.length, done.images.length);
  assert.ok(names.every(([, reading]) => /^\p{Script=Han}/u.test(reading)));
  assert.equal(theme.clockArt.painter, 'enso');
  assert.equal(abandoned.draw, 'enso');
});
