// How much a title sounds like something to learn from, music, a game or sports.
// The table was learned from the titles of public YouTube videos and the category
// each one was filed under (see shared/TITLES.md). It is read from disk
// the first time it is needed, and a title is only ever compared with it here.
import fs from 'node:fs';
import path from 'node:path';
import { plain } from '../shared/links.js';

let table;
function load() {
  const { words, asks, scale, base, weights } = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '../shared/title-words.json'), 'utf8'));
  const raw = Buffer.from(weights, 'base64');
  return { asks, scale, base, weights: new Int8Array(raw.buffer, raw.byteOffset, raw.length), at: new Map(words.split('|').map((w, i) => [w, i])) };
}

/** The words of a title and its pairs of words, and what it looks like. Numbers all count as 0. */
export function features(title) {
  const words = (plain(title).match(/[a-z0-9]+(?:'[a-z]+)?(?:\+\+|#(?![a-z0-9]))?/g) || []).map((w) => (/^\d+$/.test(w) ? '0' : w));
  const out = new Set([...words, ...words.slice(1).map((w, i) => `${words[i]} ${w}`)]);
  const shouts = (title.match(/\b[A-Z]{3,}\b/g) || []).length;
  for (const [mark, on] of [['!', title.includes('!')], ['?', title.includes('?')], ['CAPS2', shouts > 1], ['CAPS1', shouts === 1], ['EMOJI', /[\u2600-\u27bf\u{1f000}-\u{1faff}]/u.test(title)], ['#', title.includes('#')], ['...', /\.\.\.|…/.test(title)], ['|', false], [':', title.includes(':')]]) if (on) out.add(`_${mark}`);
  out.add(words.length <= 4 ? '_short' : words.length >= 12 ? '_long' : '_mid');
  return out;
}

/** { learn, music, games, sports }: above 0 means more likely than not. */
export function readTitle(title) {
  table ||= load();
  const { asks, scale, base, weights, at } = table;
  const sum = asks.map(() => 0);
  for (const f of features(title)) {
    const i = at.get(f);
    if (i !== undefined) for (let k = 0; k < sum.length; k += 1) sum[k] += weights[i * sum.length + k];
  }
  return Object.fromEntries(asks.map((ask, k) => [ask, base[k] + sum[k] * scale[k]]));
}
