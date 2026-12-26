import test from 'node:test';
import assert from 'node:assert/strict';
import { swipes } from '../src/renderer/swipe.js';

/**
 * Wheel events shaped like a Mac trackpad: the fingers speed up for `press` ms,
 * then the movement glides out over more than a second. `speed` is in px per ms.
 */
function flick(at, angle, { speed = 1.6, press = 110, glide = 325, hz = 120, wobble = 0.15 } = {}) {
  const step = 1000 / hz, out = [], a = (angle * Math.PI) / 180;
  let seed = at + 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  for (let ms = step; ms < press + glide * 5; ms += step) {
    const v = ms < press ? speed * Math.sin((ms / press) * 1.9) * (1 + rnd() * wobble) : speed * 0.95 * Math.exp(-(ms - press) / glide);
    const x = Math.round(v * step * Math.cos(a)), y = Math.round(v * step * Math.sin(a));
    if (x || y) out.push([at + ms, x, y]);
  }
  return out;
}
/** New fingers on the trackpad stop the glide of the swipe before. */
const then = (...pushes) => pushes.flatMap((p, i) => p.filter(([t]) => !pushes[i + 1] || t < pushes[i + 1][0][0] - 45));

const PLACES = { home: { left: 'settings', right: 'calendar', down: 'summary' }, settings: { right: 'home' }, calendar: { left: 'home' }, summary: { up: 'home' } };
function play(events, from = 'home', busy = 0) {
  let view = from; const path = [], times = []; let shown = 0, dropped = 0, now = 0;
  const feed = swipes({ ways: () => PLACES[view], follow: () => shown++, drop: () => dropped++, take: (to) => { view = to; path.push(to); times.push(now); } });
  // While the app is busy, waiting wheel events are merged into one.
  let hold = -1, sum = [0, 0];
  for (const [t, x, y] of events) {
    if (t < hold) { sum = [sum[0] + x, sum[1] + y]; continue; }
    const n = path.length; now = t; feed(t, x + sum[0], y + sum[1]); sum = [0, 0];
    if (path.length > n && busy) hold = t + busy;
  }
  return { path, times, shown, dropped };
}
const R = 0, D = 90, L = 180, U = 270;

test('one swipe turns one page, in every direction, at any strength', () => {
  for (const hz of [60, 120]) for (const speed of [0.5, 0.8, 1.6, 3, 6]) for (const press of [60, 110, 220]) for (const busy of [0, 60, 200]) {
    const f = (a, from) => play(flick(0, a, { hz, speed, press }), from, busy).path.join();
    const what = `${hz} Hz, speed ${speed}, ${press} ms, busy ${busy}`;
    assert.equal(f(R), 'calendar', what); assert.equal(f(L), 'settings', what); assert.equal(f(D), 'summary', what); assert.equal(f(U), '', what);
    assert.equal(f(R, 'settings'), 'home', what); assert.equal(f(L, 'calendar'), 'home', what); assert.equal(f(U, 'summary'), 'home', what);
  }
});
test('a slanted swipe counts for the side it leans to', () => {
  for (const off of [-40, -25, 25, 40]) {
    assert.equal(play(flick(0, R + off)).path.join(), 'calendar'); assert.equal(play(flick(0, L + off), 'calendar').path.join(), 'home');
    assert.equal(play(flick(0, D + off)).path.join(), 'summary'); assert.equal(play(flick(0, U + off), 'summary').path.join(), 'home');
  }
});
test('the next swipe counts while the last one still glides', () => {
  for (const wait of [250, 350, 500, 800, 1200]) for (const speed of [0.8, 1.6, 3]) for (const next of [0.8, 1.6, 3]) {
    const two = (a, b, from) => play(then(flick(0, a, { speed }), flick(wait, b, { speed: next })), from).path.join();
    const what = `${wait} ms later, speed ${speed} then ${next}`;
    assert.equal(two(R, L), 'calendar,home', what); assert.equal(two(D, U), 'summary,home', what); assert.equal(two(L, R), 'settings,home', what);
    assert.equal(two(R, R, 'settings'), 'home,calendar', what); assert.equal(two(L, D, 'calendar'), 'home,summary', what); assert.equal(two(U, R, 'summary'), 'home,calendar', what);
  }
});
test('the page turns early in the swipe', () => {
  assert.ok(play(flick(0, R)).times[0] < 75); assert.ok(play(flick(0, R, { speed: 0.8 })).times[0] < 100);
});
test('a slow drag moves the page, and a short one lets it go back', () => {
  const drag = (px) => Array.from({ length: px }, (_, i) => [i * 10, 1, 0]);
  const short = play([...drag(20), [900, 0, 1]]);
  assert.deepEqual([short.path.length, short.dropped], [0, 1]); assert.ok(short.shown > 5);
  assert.equal(play(drag(60)).path.join(), 'calendar');
});
test('scrolling a list with a little drift stays on the page', () => {
  assert.deepEqual(play([...flick(0, 78, { speed: 4 }), ...flick(2500, 282, { speed: 4 })], 'settings').path, []);
  // Scrolling and then swiping without a pause still works.
  assert.equal(play(then(flick(0, 90, { speed: 4 }), flick(400, R)), 'settings').path.join(), 'home');
});
