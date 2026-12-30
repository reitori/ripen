import test from 'node:test';
import assert from 'node:assert/strict';
import { gather } from '../src/shared/gallery.js';

const gilded = { id: 'gilded', name: 'Gilded' }; const foxfire = { id: 'foxfire', name: 'Foxfire', images: ['x'] };
const grew = (id, start, face, rare = null) => [{ id, start }, { face, rare }];
const ids = (item) => item.sessions.map((s) => s.id).join();

test('the gallery has every kind once, the rare finds and then the latest first', () => {
  const { found, left } = gather([grew('a', 1, 2), grew('b', 5, 0), grew('c', 9, 2), grew('d', 7, 1, gilded), grew('e', 8, 1, foxfire)],
    { kinds: 4, rares: [gilded, foxfire], alone: (look) => !!look.rare.images });
  assert.deepEqual(found.map((x) => [x.key, ids(x)]), [['rare foxfire', 'e'], ['rare gilded', 'd'], ['kind 2', 'c,a'], ['kind 1', 'd'], ['kind 0', 'b']]);
  assert.deepEqual(left.map((x) => x.key), ['kind 3']);
});

test('a theme that does not name its pieces has one kind and its rare finds', () => {
  const { found, left } = gather([grew('a', 1, 3), grew('b', 2, 0)], { kinds: 1, rares: [gilded] });
  assert.deepEqual(found.map((x) => [x.key, ids(x)]), [['kind 0', 'b,a']]);
  assert.deepEqual(left.map((x) => x.key), ['rare gilded']);
  assert.equal(gather([], { kinds: 1 }).left.length, 1);
});

test('a kind or a rare find that the theme no longer has is left out', () => {
  const { found, left } = gather([grew('a', 1, 9), grew('b', 2, 1, { id: 'gone' })], { kinds: 3, rares: [gilded] });
  assert.deepEqual(found.map((x) => x.key), ['kind 1']);
  assert.equal(left.length, 3);
});
