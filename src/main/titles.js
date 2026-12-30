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

let taught;
function loadTaught() {
  const { title, tags, channel, ...rest } = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '../shared/teach-words.json'), 'utf8'));
  const table = ({ words, weights }) => { const raw = Buffer.from(weights, 'base64'); return new Map(words.split('|').map((w, i) => [w, raw.readInt8(i)])); };
  return { ...rest, title: table(title), tags: table(tags), channel: table(channel) };
}
/** The words of the tags that a video was given. Those that only repeat the name of its channel say nothing about it. */
function tagWords(tags, channel) {
  const own = plain(channel);
  const about = tags.filter((t) => { const p = plain(t); return p && !own.includes(p) && !(own && p.includes(own)); });
  return new Set(plain(about.join(' , ').slice(0, 300)).match(/[a-z0-9+#']+/g));
}
/**
 * How much a video looks like it explains something: above 0 when it likely does. `lesson` is
 * what its title says by itself (see hints() in shared/challenge.js). The category, the tags and
 * the words in the name of the channel say much more, when they are known.
 */
export function readTaught(title, { lesson, category = null, channel = '', tags = [] }) {
  const { base, filed, scale, ...table } = (taught ||= loadTaught());
  const within = (n, most) => Math.max(-6, Math.min(most, n));
  let sum = 0;
  const add = (from, words) => { for (const w of words) sum += from.get(w) || 0; };
  add(table.title, features(title));
  if (category) { add(table.tags, tagWords(tags, channel)); add(table.channel, new Set(plain(channel).match(/[a-z]+/g))); }
  return base + sum * scale + within(lesson, 8) * table.lesson + within(readTitle(title).learn, 6) * table.learn + (category ? filed[category] || 0 : 0);
}
readTitle.taught = readTaught; // what is given readTitle can ask for this too
