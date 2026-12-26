import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { readFacts } from '../src/shared/facts.js';
const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../src/themes/tea');
const read = (f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));

// A session finds its tea by number, so the order must stay as it was released. New teas go at the end, with a start date.
const ORDER = ['Assam', 'Matcha', 'Sencha', 'Gyokuro', 'Hojicha', 'Genmaicha', 'Barley tea', 'Cherry blossom tea', 'Dragon Well', 'Bi Luo Chun', 'Jasmine tea', 'Silver Needle', 'White Peony', 'Junshan Yinzhen', 'Tieguanyin', 'Da Hong Pao', 'Phoenix Dan Cong', 'Keemun', 'Lapsang Souchong', 'Dian Hong', 'Raw Pu-erh', 'Ripe Pu-erh', 'Chrysanthemum tea', 'Whisked tea', 'Bohea', 'Dong Ding', 'Oriental Beauty', 'Hadong green tea', 'Omija-cha', 'Lotus tea', 'Darjeeling', 'Masala chai', 'Noon chai', 'Kahwa', 'Ceylon', 'Butter tea', 'Kenyan black', 'Rooibos', 'Karkade', 'Mint tea', 'Turkish tea', 'Persian tea', 'Russian Caravan', 'Earl Grey', 'Breakfast tea', 'East Frisian tea', 'Chamomile', 'Linden blossom', 'Thai tea', 'Butterfly pea', 'Milk tea', 'Mate'];

test('tea: the 52 teas keep their order, and each has its cup and notes', () => {
  const t = read('theme.json'); const facts = readFacts(read('facts.json')); const { done, abandoned, names } = t.pieces;
  assert.deepEqual(names.slice(0, ORDER.length).map(([n]) => n), ORDER);
  assert.equal(done.images.length, names.length); assert.equal(done.cups.length, names.length); assert.equal(abandoned.cups.length, names.length);
  for (const f of [...done.images, ...done.thumbs, ...abandoned.thumbs, t.sound.file]) assert.ok(fs.existsSync(path.join(dir, f)), f);
  for (const [name, place] of names) {
    assert.ok(place, name); const e = facts.entries[name]; assert.ok(e?.text && e.source, name);
    for (const row of ['Water', 'Leaf', 'Steep', 'Taste', 'This cup']) assert.ok(e.rows.some(([k, v]) => k === row && v), `${name}: ${row}`);
  }
});

test('tea: the plates beside the clock have a picture, a name and a Latin name, and every tea points to one of them', () => {
  const t = read('theme.json'); const { images, names, of, one } = t.platePictures;
  assert.ok(one); assert.equal(images.length, names.length); assert.equal(of.length, t.pieces.names.length);
  for (const f of images) assert.ok(fs.existsSync(path.join(dir, f)), f);
  for (const [name, latin] of names) assert.ok(name && latin);
  for (const i of of) assert.ok(i === -1 || images[i]);
  for (const name of t.plates) assert.ok(names.some((n) => n.includes(name)), name);
});

test('tea: the rare finds keep their ids', () => {
  assert.deepEqual(read('theme.json').pieces.rare.slice(0, 2).map((r) => r.id), ['lucky-stalk', 'golden-cup']);
});
