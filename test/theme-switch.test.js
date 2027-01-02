import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { Store } from '../src/main/store.js';
import { loadThemes, themePreview } from '../src/main/themes.js';
import { slotAt } from '../src/shared/rotation.js';

test('Field Traveler replaces the old switch, including on restart and in the theme schedule', t => {
  const dir = mkdtempSync(join(tmpdir(), 'ripen-appearance-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const trail of [true, false]) {
    writeFileSync(join(dir, 'ripen-data.json'), JSON.stringify({ tags: [], sessions: [], settings: { theme: 'tea', trail } }));
    const store = new Store(dir);
    assert.equal(store.data.settings.theme, trail ? 'field-traveler' : 'tea');
    assert.ok(!('trail' in store.data.settings));
    store.data.settings.theme = 'red-fuji';
    store.save();
    assert.equal(new Store(dir).data.settings.theme, 'red-fuji');
  }
  assert.equal(slotAt([{ at: 0, theme: 'field-traveler' }], Date.now()).theme, 'field-traveler');
});

test('desktop previews use cached file URLs and omit sounds, animated layers and session data', () => {
  const { themes, problems } = loadThemes(fileURLToPath(new URL('../src/themes/', import.meta.url)), '/nowhere');
  assert.deepEqual(problems, []);
  const previews = themes.map(themePreview);
  assert.equal(previews.find(t => t.id === 'field-traveler').scene.type, 'journey');
  const guide = previews.find(t => t.id === 'field-guide');
  assert.equal(guide.pieces.done.images.length, 8);
  assert.match(guide.pieces.done.images[0], /^\.\.\/themes\/field-guide\//);
  assert.equal(guide.platePictures.images.length, guide.platePictures.names.length);
  assert.ok(themes.find(t => t.id === 'red-fuji').backgrounds.home.some(l => l.motion));
  for (const t of previews) {
    assert.ok(!('sound' in t || 'facts' in t || 'images' in t.scene));
    assert.ok(!t.backgrounds.home.some(l => l.motion));
  }
  assert.ok(Buffer.byteLength(JSON.stringify(previews)) < 100000);
});
