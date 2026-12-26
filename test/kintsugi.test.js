import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { readTheme } from '../src/main/themes.js';

const t = readTheme(path.resolve(import.meta.dirname, '../src/themes/kintsugi'), 'kintsugi', true);

test('kintsugi: every bowl has a picture, a name, a rim and facts', () => {
  const { names, done, abandoned } = t.pieces;
  assert.ok(names.length >= 49);
  assert.equal(done.images.length, names.length);
  assert.deepEqual([done.bowls.length, abandoned.bowls.length], [names.length, names.length]);
  assert.equal(new Set(names.map(([n]) => n)).size, names.length);
  for (const [name] of names) assert.ok(t.facts.entries[name], `${name} has no facts`);
  for (const { lip, clay } of done.bowls) { assert.equal(lip.length, 5); assert.match(clay, /^#[0-9a-f]{6}$/i); }
});

test('kintsugi: the first 49 bowls never change places, because a session finds its bowl by number', () => {
  const order = createHash('sha256').update(t.pieces.names.slice(0, 49).map(([n]) => n).join('|')).digest('hex').slice(0, 16);
  assert.equal(order, 'b667441b6dafedd8');
});

test('kintsugi: the theme list gets small pictures of its own', () => {
  assert.ok(t.pieces.done.thumbs.length >= 6 && t.pieces.abandoned.thumbs.length >= 2);
});
