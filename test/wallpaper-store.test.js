import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isPlain, ours, parse, without } from '../src/main/wallpaper-store.js';

const id = (n) => `${String(n).repeat(8)}-0000-4000-8000-000000000000`;
const mine = (n) => `file:///Users/me/Library/Application%20Support/Ripen/Wallpaper/ripen-${id(n)}-7.jpg`;
/** One wallpaper, the way macOS writes it: a picture has its address in a list inside <data>. */
const choice = (what) => (what.startsWith('file:')
  ? `<dict><key>Configuration</key><data>\n${Buffer.from(`bplist00 url relative ${what} x`).toString('base64').replace(/.{40}/g, '$&\n\t\t')}\n</data><key>Files</key><array/><key>Provider</key><string>com.apple.wallpaper.choice.image</string></dict>`
  : `<dict><key>Configuration</key><data></data><key>Files</key><array/><key>Provider</key><string>${what}</string></dict>`);
const slot = (what) => `<dict><key>Content</key><dict><key>Choices</key><array>${choice(what)}</array><key>Shuffle</key><string>$null</string></dict><key>LastSet</key><date>2026-12-27T18:00:00Z</date></dict>`;
const section = (what, kind = 'Desktop') => `<dict>${what ? `<key>${kind}</key>${slot(what)}` : ''}${kind === 'Desktop' ? `<key>Idle</key>${slot('default')}` : ''}<key>Type</key><string>${what ? 'individual' : 'idle'}</string></dict>`;
const dict = (o) => (Object.keys(o).length ? `<dict>${Object.entries(o).map(([k, v]) => `<key>${k}</key>${v}`).join('')}</dict>` : '<dict/>');
const list = ({ all = section(null), first = section('default', 'Linked'), screens = {}, spaces = {} }) => `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0">\n${dict({ AllSpacesAndDisplays: all, Displays: dict(screens), Spaces: dict(Object.fromEntries(Object.entries(spaces).map(([k, [def, on]]) => [k, dict({ Default: def, Displays: dict(on) })]))), SystemDefault: first })}\n</plist>\n`;

test('every desktop gets back what it had, and the rest of the list stays the same', () => {
  const [lake, city] = ['file:///Pictures/Lake.jpg', 'file:///Pictures/City%20%26%20sea.jpg'].map((f) => section(f)); const other = section('file:///Pictures/Other.jpg');
  const old = list({ spaces: { '': [lake, { S: lake, T: other }], B: [city, { S: city }], C: [other, { S: other }] } });
  const later = list({ spaces: { '': [section(mine(1)), { S: section(mine(1)), T: other }], B: [city, { S: city }], C: [other, { S: other }] } });
  const now = list({ spaces: { '': [section(mine(1)), { S: section(mine(1)), T: other }], B: [section(mine(2)), { S: section(mine(2)) }], C: [other, { S: other }] } });
  assert.deepEqual(ours(parse(now)), [id(1), id(2)]);
  assert.equal(without(now, (i) => (i === id(1) ? [old] : [later])), old);
});

test('a desktop without an entry of its own had the wallpaper of all desktops', () => {
  const lake = section('file:///Pictures/Lake.jpg'); const now = list({ spaces: { A: [section(mine(1)), { S: section(mine(1)) }] } });
  assert.equal(without(now, () => [list({ all: lake })]), list({ spaces: { A: [lake, { S: lake }] } }));
  // The one of the screen comes before the one of all.
  const city = section('file:///Pictures/City.jpg');
  assert.equal(without(now, () => [list({ all: lake, screens: { S: city } })]), list({ spaces: { A: [lake, { S: city }] } }));
  // Nothing was ever chosen: the one that the Mac came with.
  const first = section('default', 'Linked'); assert.equal(without(now, () => [list({})]), list({ spaces: { A: [first, { S: first }] } }));
});

test('an older list steps in, and what nobody knows is left alone', () => {
  const lake = section('file:///Pictures/Lake.jpg'); const now = list({ spaces: { A: [section(mine(1)), {}], B: [section(mine(2)), {}] } });
  const useless = list({ first: section(mine(3)), spaces: { A: [section(mine(3)), {}] } });
  assert.equal(without(now, (i) => (i === id(1) ? [useless, list({ all: lake })] : [])), list({ spaces: { A: [lake, {}], B: [section(mine(2)), {}] } }));
});

test('it knows a plain picture from a wallpaper that moves', () => {
  const now = list({ spaces: { A: [section(mine(1)), {}] } });
  assert.equal(isPlain(now, id(1), [list({ all: section('file:///Pictures/Lake.jpg') })]), true);
  assert.equal(isPlain(now, id(1), [list({ all: section('com.apple.wallpaper.choice.aerials', 'Linked') })]), false);
  assert.equal(isPlain(now, id(1), []), true); // nothing says otherwise
});

test('a broken list is refused instead of written back', () => {
  assert.throws(() => parse('<plist><dict><key>a</key>')); assert.throws(() => parse('<plist><dict><string>a</string></dict></plist>'));
});
