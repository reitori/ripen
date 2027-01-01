import assert from 'node:assert/strict';
import test from 'node:test';
import { approved, BrowserVisits, chooseBrowser, enabled } from '../src/main/browsers.js';
import { browserApps, browserAt, browserKey, Pages } from '../src/main/pages.js';
import { DEFAULT_SETTINGS } from '../src/main/store.js';

const [first, second] = browserApps;
const app = (id) => `/Applications/${id}`;

test('ask on returning to a browser, even without a session, but only once per visit', () => {
  const s = { ...DEFAULT_SETTINGS };
  const visits = new BrowserVisits();
  visits.visit(app(first), s);
  assert.equal(visits.prompt, null);
  s.linkMode = 'some';
  visits.visit(app(first), s);
  const question = visits.prompt;
  assert.equal(question.id, first);
  assert.equal(approved(app(first), s), false);
  visits.visit(process.platform === 'win32' ? 'Ripen.exe' : 'Ripen.app', s); // the prompt came forward
  assert.equal(visits.prompt, question);
  visits.prompt = null; // Not Now
  visits.visit(app(first), s);
  visits.visit(app(first), s);
  assert.equal(visits.prompt, null);
  visits.visit('Notes', s);
  visits.visit(app(first), s);
  assert.equal(visits.prompt.id, first);
  visits.visit('Notes', s); // switching away without answering dismisses the question
  assert.equal(visits.prompt, null);
  visits.visit(app(first), s);
  assert.equal(visits.prompt.id, first);
  s.linkMode = 'off';
  visits.visit(app(first), s);
  assert.equal(visits.prompt, null);
});

test('Morning Block alone enables questions, with permanent choices per browser and a way to change them', () => {
  const s = { ...DEFAULT_SETTINGS, morning: true };
  assert.ok(enabled(s));
  chooseBrowser(s, first, 'never');
  chooseBrowser(s, second, 'allow');
  const saved = JSON.parse(JSON.stringify(s));
  const visits = new BrowserVisits();
  for (const id of [first, second, first]) {
    visits.visit(app(id), saved);
    assert.equal(visits.prompt, null);
    assert.equal(approved(app(id), saved), id === second);
  }
  chooseBrowser(saved, first, 'allow');
  assert.ok(approved(app(first), saved));
  chooseBrowser(saved, second, 'ask');
  visits.visit(app(second), saved);
  assert.equal(visits.prompt.id, second);
  assert.equal(approved(app(second), saved), false);
  assert.deepEqual(DEFAULT_SETTINGS.linkBrowsers, {});
});

test('a challenge alone enables browser prompts while respecting per-browser choices', () => {
  const s = { ...DEFAULT_SETTINGS };
  const visits = new BrowserVisits();
  chooseBrowser(s, first, 'never');
  visits.visit(app(first), s, true);
  assert.equal(visits.prompt, null);
  visits.visit(app(second), s, true);
  assert.equal(visits.prompt.id, second);
  assert.equal(approved(app(second), s), false);
  visits.visit(app(second), s, false);
  assert.equal(visits.prompt, null);
  assert.equal(visits.last, null);
});

test('a system refusal stops approval and brings back the question with an explanation on the next visit', () => {
  const s = { ...DEFAULT_SETTINGS, linkMode: 'strict' };
  const visits = new BrowserVisits();
  chooseBrowser(s, first, 'allow');
  visits.visit(app(first), s);
  const pages = new Pages({ changed() {}, denied: (file) => chooseBrowser(s, browserKey(file), 'denied') });
  pages.app = app(first);
  pages.hear({ error: 'denied' });
  assert.equal(approved(pages.app, s), false);
  visits.visit(pages.app, s);
  assert.equal(visits.prompt, null);
  visits.visit('Notes', s);
  visits.visit(pages.app, s);
  assert.ok(visits.prompt.denied);
});

test('only supported browsers are offered and the list uses the watcher’s identifiers', () => {
  const s = { ...DEFAULT_SETTINGS, linkMode: 'some' };
  for (const id of browserApps) assert.ok(browserAt(app(id)));
  const visits = new BrowserVisits();
  for (const id of ['Notes.app', 'notepad.exe', 'constructor', 'toString']) {
    visits.visit(app(id), s);
    assert.equal(visits.prompt, null);
    assert.throws(() => chooseBrowser(s, id, 'allow'), /Unknown browser/);
  }
});
