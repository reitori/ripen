import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { hidingScript } from '../src/main/hide.js';

/** A page just large enough for the script. */
function pageAt(host, search = '') {
  const page = { styles: [], clicks: 0, timers: [], next: null };
  const button = { click: () => { page.clicks += 1; } };
  const document = {
    getElementById: (id) => page.styles.find((s) => s.id === id) || null,
    querySelector: (q) => (q.includes('cancel') ? page.next && button : page.next),
    createElement: () => { const s = { dataset: {}, remove: () => { page.styles = page.styles.filter((x) => x !== s); } }; return s; },
    documentElement: { appendChild: (s) => page.styles.push(s) },
  };
  page.run = (end) => vm.runInNewContext(hidingScript(end), { document, location: { hostname: host, search }, setTimeout: (f, ms) => page.timers.push([f, ms]), Date });
  return page;
}

test('parts of YouTube are hidden once, until the challenge ends', () => {
  const page = pageAt('www.youtube.com'); const end = Date.now() + 3600e3;
  assert.equal(page.run(end), 'hidden'); assert.equal(page.run(end), 'hidden');
  assert.equal(page.styles.length, 1); assert.equal(page.timers.length, 1);
  for (const part of ['page-subtype="home"', '#related', 'ytd-comments', 'ytd-reel-shelf-renderer', '.ytp-ce-element']) assert.ok(page.styles[0].textContent.includes(part), part);
  assert.ok(!/#secondary|playlist|chapters/.test(page.styles[0].textContent), 'the list of a course stays');
  // Another end, and then it is over. What the first one had planned changes nothing.
  assert.equal(page.run(end + 1000), 'hidden'); assert.equal(page.styles.length, 1); assert.equal(page.styles[0].dataset.end, String(end + 1000));
  page.timers[0][0](); assert.equal(page.styles.length, 1);
  page.timers[1][0](); assert.equal(page.styles.length, 0);
  // A timer can't be longer than 24 days, so it comes back at the next look.
  const long = pageAt('www.youtube.com'); long.run(Date.now() + 300 * 864e5); assert.ok(long.timers[0][1] < 2 ** 31);
});

test('other sites are left alone, and the next video waits outside a playlist', () => {
  for (const host of ['ocw.mit.edu', 'music.youtube.com', 'www.youtube.com.example.org']) { const page = pageAt(host); assert.equal(page.run(1), ''); assert.equal(page.styles.length, 0); }
  const next = (search, display) => { const page = pageAt('www.youtube.com', search); page.next = { style: { display } }; page.run(Date.now() + 1000); return page.clicks; };
  assert.deepEqual([next('?v=a', ''), next('?v=a', 'none'), next('?v=a&list=PL1', '')], [1, 0, 0]);
});
