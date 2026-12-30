import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { contrast, fitting, toHex, toLch } from '../src/shared/fit-color.js';

const EVENTS = ['#7986CB', '#33B679', '#8E24AA', '#E67C73', '#F6BF26', '#F4511E', '#039BE5', '#616161', '#3F51B5', '#0B8043', '#D50000'];
const MORE = ['#795548', '#EF6C00', '#F09300', '#009688', '#7CB342', '#C0CA33', '#E4C441', '#4285F4', '#B39DDB', '#A79B8E', '#AD1457', '#D81B60', '#9E69AF', '#ffffff', '#000000', '#00ff00', '#ffff00', '#0000ff'];
const root = new URL('../src/themes/', import.meta.url);
const looks = readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory()).flatMap(({ name }) => {
  const t = JSON.parse(readFileSync(new URL(`${name}/theme.json`, root), 'utf8'));
  const look = (light, { bg, text }) => ({ name: `${name}, ${light ? 'light' : 'dark'}`, light, tagColors: t.tagColors, soft: t.soft, bg, text });
  return t.light ? [look(false, t.colors), look(true, { ...t.colors, ...t.light.colors })] : [look(t.mode === 'light', t.colors)];
}).concat({ name: 'a theme without tag colors', light: false }, { name: 'a grey theme', light: false, tagColors: ['#777777', '#888888'] }, { name: 'a neon theme', light: false, tagColors: ['#ff00ff', '#00ffff', '#39ff14'] });

const mixed = (fill) => { // what color-mix() makes of it on the page
  const [, a, k, b] = /color-mix\(in srgb, (#\w{6}) (\d+)%, (#\w{6})\)/.exec(fill) || [null, fill, 100, fill];
  return `#${[1, 3, 5].map((i) => Math.round((parseInt(a.slice(i, i + 2), 16) * k + parseInt(b.slice(i, i + 2), 16) * (100 - k)) / 100).toString(16).padStart(2, '0')).join('')}`;
};
const flat = ([l, c, h]) => [l, c * Math.cos((h * Math.PI) / 180), c * Math.sin((h * Math.PI) / 180)];
const apart = (a, b) => Math.hypot(...flat(toLch(a)).map((x, i) => x - flat(toLch(b))[i]));

test('fit color: there and back', () => { for (const c of [...EVENTS, ...MORE]) assert.equal(toHex(toLch(c)), c.toLowerCase()); });

// Two colors 0.02 apart can just be told from each other.
test('fit color: in every theme the hue stays, the words can be read, and Google’s colors stay apart', () => {
  assert.ok(looks.length >= 13);
  for (const look of looks) {
    const fit = fitting(look);
    for (const color of [...EVENTS, ...MORE]) {
      const { c, fill, edge, ink } = fit(color); const [, strong, hue] = toLch(color);
      assert.ok(contrast(ink, mixed(fill)) >= 4.5, `${look.name}: words on ${color}`);
      if (strong < 0.04) assert.ok(toLch(c)[1] < 0.04, `${look.name}: ${color} stays grey`);
      else for (const x of [c, edge]) assert.ok(Math.abs(((toLch(x)[2] - hue + 540) % 360) - 180) < 5, `${look.name}: the hue of ${color}`);
    }
    EVENTS.forEach((a, i) => EVENTS.slice(i + 1).forEach((b) => { assert.ok(Math.max(apart(mixed(fit(a).fill), mixed(fit(b).fill)), apart(fit(a).edge, fit(b).edge)) > (look.name.startsWith('a ') ? 0.03 : 0.045), `${look.name}: ${a} and ${b}`); }));
  }
});

test('fit color: a vivid green is a pastel in the soft theme and deep in a dark one', () => {
  const of = (name) => fitting(looks.find((l) => l.name === name));
  const [soft, day, night] = ['regular, dark', 'regular, light', 'night-sky, dark'].map((n) => toLch(mixed(of(n)('#00C853').fill)));
  for (const [l, c] of [soft, day]) assert.ok(l > 0.8 && c < 0.14, `${l} ${c}`);
  assert.ok(night[0] < 0.6 && night[1] < 0.16);
});
