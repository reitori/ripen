// Exercise the actual web build with an in-memory browser store and a controllable clock.
import assert from 'node:assert/strict';
import { readdirSync, mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { phoneApp } from '../phone/files.mjs';

test('browser-only sessions survive reload, stay separate and never wait for upload', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'ripen-web-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, 'package.json'), '{"type":"module"}');
  for (const [file, bytes] of phoneApp().files) {
    if (!file.endsWith('.js')) continue;
    const target = join(dir, file);
    mkdirSync(dirname(target), { recursive: true }); writeFileSync(target, bytes);
  }
  const storage = new Map();
  const globals = {
    localStorage: { getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v) },
    location: new URL('https://example.test/'), document: { documentElement: { hasAttribute: () => false } },
  };
  for (const [key, value] of Object.entries(globals)) {
    const old = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => { if (old) Object.defineProperty(globalThis, key, old); else delete globalThis[key]; });
  }
  let time = Date.now();
  t.mock.method(Date, 'now', () => time);
  const url = pathToFileURL(join(dir, 'db.js')).href;
  const { db, solo } = await import(url);
  assert.ok(solo);
  assert.equal(db.theme, 'regular');
  db.theme = 'red-fuji';
  const { act, tick } = await import(pathToFileURL(join(dir, 'clock.js')).href);
  act('start', { minutes: 10, tagId: db.tags[0].id });
  time += 600000; tick();
  const saved = (await import(url + '?reload')).db;
  assert.equal(saved.theme, 'red-fuji');
  assert.equal(saved.running.phase, 'done');
  assert.equal(saved.sessions.length, 1);
  assert.equal(saved.sessions[0].focusSec, 600);
  assert.deepEqual(saved.out, {});
  assert.equal(storage.has('ripen'), false);

  storage.set('ripen.cedar', JSON.stringify({ trail: true }));
  assert.equal((await import(url + '?hiking')).db.theme, 'field-traveler');
  storage.set('ripen.cedar', JSON.stringify(saved));
  location.search = '?connect';
  assert.equal((await import(url + '?connect')).solo, false);
  location.search = ''; location.hash = 'A'.repeat(25);
  assert.equal((await import(url + '?qr')).solo, false);
  location.hash = ''; storage.set('ripen', JSON.stringify({ code: 'B'.repeat(25) }));
  const paired = await import(url + '?paired');
  assert.equal(paired.solo, false);
  assert.equal(paired.db.sessions, undefined);
  location.search = '?local';
  assert.equal((await import(url + '?local')).db.sessions.length, 1);
});

test('the offline web build includes all bundled desktop themes, artwork and bells', async () => {
  const { files } = phoneApp();
  const source = files.get('ripen/look.js').toString('base64');
  const { THEMES } = await import('data:text/javascript;base64,' + source);
  const dirs = readdirSync(new URL('../src/themes/', import.meta.url), { withFileTypes: true });
  assert.deepEqual(Object.keys(THEMES).sort(), dirs.filter(d => d.isDirectory()).map(d => d.name).sort());
  const cached = JSON.parse(files.get('sw.js').toString().match(/const FILES = (\[.*?\]);/)[1]);
  const assets = Object.values(THEMES).map(t => t.sound);
  for (const match of files.get('look.css').toString().matchAll(/url\("([^"]+)"\)/g)) assets.push(match[1]);
  for (const asset of assets) {
    assert.ok(files.get(asset)?.length, asset);
    assert.ok(cached.includes('/' + asset), asset);
  }
});
