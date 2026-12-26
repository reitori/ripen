import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { entryFor, readFacts } from '../src/shared/facts.js';

const facts = readFacts(JSON.parse(readFileSync(new URL('../src/themes/zen/facts.json', import.meta.url), 'utf8')));

test('every Zen entry is complete, and its letters are in the brush font', () => {
  assert.equal(new Set(facts.entries.map((e) => e.id)).size, facts.entries.length);
  for (const e of facts.entries) {
    for (const k of ['id', 'badge', 'quote', 'by', 'source']) assert.ok(e[k], `${e.id} has no ${k}`);
    assert.equal(e.text.length, 1, e.id);
    assert.match(e.quote, /^[\x20-\x7e\n‘’“”–…·]+$/, e.id); // the letters that clock.woff2 has
  }
});

test('a circle keeps its words, and a year of sessions uses all of them', () => {
  const seen = new Set();
  for (let i = 0; i < 2000; i++) {
    const e = entryFor(facts, `session-${i}`);
    assert.equal(entryFor(facts, `session-${i}`), e);
    seen.add(e.id);
  }
  assert.equal(seen.size, facts.entries.length);
});
