import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FINDS, NAMES } from '../src/renderer/painters/stones.js';

const read = (file) => JSON.parse(readFileSync(new URL(`../src/themes/agate/${file}`, import.meta.url), 'utf8'));

test('every kind of stone the painter draws has a name and its facts', () => {
  const { names } = read('theme.json').pieces;
  const { entries } = read('facts.json');
  assert.equal(names.length, NAMES.length);
  for (const [name, place] of names) {
    const e = entries[name];
    assert.ok(place && e, name);
    assert.deepEqual(e.rows.map(([label]) => label), ['What it is', 'Found', 'How it forms'], name);
    assert.ok(e.rows.every(([, value]) => value.length <= 95), name);
    assert.ok(e.text.length <= 450 && e.source, name);
  }
});

test('a rare stone of its own has a drawing, its facts and a name no other stone has', () => {
  const { names, rare } = read('theme.json').pieces;
  const own = rare.filter((r) => r.own);
  assert.deepEqual(own.map((r) => r.style.stone), Object.keys(FINDS));
  for (const r of own) {
    assert.ok(r.second && r.since && r.fact.text && r.fact.source, r.id);
    assert.ok(!NAMES.includes(r.style.stone) && !names.some(([name]) => name === r.name), r.id);
  }
});
