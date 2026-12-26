import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ISLES } from '../src/renderer/painters/isles.js';

const read = (file) => JSON.parse(readFileSync(new URL(`../src/themes/old-maps/${file}`, import.meta.url), 'utf8'));

test('every island the painter draws has a name and its facts', () => {
  const { names } = read('theme.json').pieces;
  const { entries } = read('facts.json');
  assert.deepEqual(names.map(([name]) => name), ISLES.map((i) => i.name));
  assert.equal(new Set(ISLES.map((i) => i.name)).size, ISLES.length);
  for (const [name, place] of names) {
    const e = entries[name];
    assert.ok(place && e?.source, name);
    assert.deepEqual(e.rows.map(([label]) => label), ['When', 'Said to lie', 'What it was'], name);
    assert.ok(e.rows.every(([, value]) => value.length <= 95) && e.text.length <= 450, name);
  }
});
