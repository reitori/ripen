// The celebration when a big goal is done: the pieces the person has earned fly up
// like a fountain, in whatever artwork the theme has, around a rare one made for the
// occasion. The drawing stops once everything has fallen. A task of the day gets a
// very small one: a few pieces spring from its circle.
import { h, overlay } from './ui.js';
import { app } from './state.js';
import { ring } from './audio.js';
import { lookOf, pieceImg, sprite } from './pieces.js';
import { tagColor, word } from './theme.js';
import { TAG_COLORS } from '../shared/colors.js';
import { longDate } from '../shared/stats.js';

const FALL = 760; const PIECES = 64; const EVERY = 48; // px/s², how many fly, ms between two of them
const BURSTS = [[60, 0.5, 0.42], [1000, 0.24, 0.3], [1700, 0.76, 0.3]]; // when and where glitter goes off
const some = (a, b) => a + Math.random() * (b - a);

function fountain(cv, looks) {
  const dpr = Math.min(2, devicePixelRatio || 1); const [w, t] = [innerWidth, innerHeight];
  cv.width = w * dpr; cv.height = t * dpr;
  const c = cv.getContext('2d'); const colors = [...TAG_COLORS.map(tagColor), '#ffd873', '#fff1c4'];
  const flying = []; const bursts = [...BURSTS]; const big = Math.min(1.25, Math.max(0.8, w / 1200));
  let start = 0; let last = 0; let sent = 0;
  const frame = (now) => {
    if (!cv.isConnected) return;
    start ||= now; const dt = Math.min(0.04, (now - (last || now)) / 1000); last = now;
    // One at a time, since some artwork takes a moment to draw.
    if (sent < PIECES && now - start >= sent * EVERY) {
      const up = some(0.95, 1.35) * Math.sqrt(2 * FALL * t * 0.52);
      flying.push({ im: sprite('done', looks[sent % looks.length], [15, 20, 27][sent % 3] * big, dpr), x: w / 2, y: t * 0.46, vx: some(-0.52, 0.52) * w * 0.62, vy: -up * 0.8, a: some(0, 6), va: some(-3, 3), fall: FALL });
      sent += 1;
    }
    while (bursts.length && now - start >= bursts[0][0]) {
      const [, x, y] = bursts.shift();
      for (let i = 0; i < 90; i += 1) { const a = some(0, Math.PI * 2); const v = some(90, 620); flying.push({ color: colors[i % colors.length], s: some(3, 7), x: x * w, y: y * t, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 160, a: some(0, 6), va: some(-9, 9), fall: 330, slow: 1.5, left: some(1.4, 2.9) }); }
    }
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, cv.width, cv.height);
    for (let i = flying.length - 1; i >= 0; i -= 1) {
      const p = flying[i];
      p.vy += p.fall * dt; if (p.slow) { p.vx -= p.vx * p.slow * dt; p.vy -= p.vy * p.slow * dt; p.left -= dt; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.a += p.va * dt;
      if (p.y > t + 60 || p.left <= 0) { flying.splice(i, 1); continue; }
      c.setTransform(dpr, 0, 0, dpr, p.x * dpr, p.y * dpr); c.rotate(p.a);
      if (p.im) c.drawImage(p.im, -p.im.width / dpr / 2, -p.im.height / dpr / 2, p.im.width / dpr, p.im.height / dpr);
      else { c.globalAlpha = Math.min(1, p.left * 2); c.fillStyle = p.color; c.fillRect(-p.s / 2, -p.s / 3, p.s, p.s * 0.66 * Math.abs(Math.cos(p.a * 1.7)) + 0.6); c.globalAlpha = 1; }
    }
    if (flying.length || sent < PIECES || bursts.length) requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

const made = (id) => ({ id, status: 'done', start: Date.now(), focusSec: 3600, plannedSec: 3600 });
/** The looks of the latest pieces, or of some made up ones when there are none yet. */
function latest(n) {
  const done = app.s.sessions.filter((s) => s.status === 'done').sort((a, b) => b.start - a.start).slice(0, n);
  return (done.length ? done : [0, 1, 2, 3, 4, 5].map((i) => made(`cheer ${i}`))).map(lookOf);
}
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** `from` is where the circle was on the screen. */
export function sprout(from) {
  if (calm()) return;
  const looks = latest(7); const x = from.left + from.width / 2; const y = from.top + from.height / 2;
  for (let i = 0; i < 7; i += 1) {
    const cv = pieceImg('done', some(13, 20), looks[i % looks.length]);
    cv.classList.add('sprout'); cv.removeAttribute('role'); cv.removeAttribute('aria-label'); cv.setAttribute('aria-hidden', 'true');
    Object.assign(cv.style, { left: `${x}px`, top: `${y}px` });
    document.body.append(cv);
    const dx = (i - 3) * 13 + some(-7, 7) + 12; const up = some(30, 58); const turn = some(-140, 140);
    const at = (px, py, size, a) => `translate(-50%, -50%) translate(${px}px, ${py}px) scale(${size}) rotate(${a}deg)`;
    const move = cv.animate([
      { transform: at(0, 0, 0.2, 0), opacity: 1, easing: 'cubic-bezier(.15,.7,.4,1)' },
      { transform: at(dx * 0.7, -up, 1, turn * 0.6), opacity: 1, offset: 0.42, easing: 'cubic-bezier(.5,0,.9,.6)' },
      { transform: at(dx * 1.25, some(4, 18), 0.8, turn), opacity: 0 },
    ], { duration: some(700, 950), delay: i * 14, fill: 'backwards' });
    move.onfinish = () => cv.remove();
  }
}

export function cheer(goal) {
  const looks = latest(24);
  const cv = h('canvas', { 'aria-hidden': 'true' });
  overlay('Goal reached', (me) => [cv, h('div', { class: 'cheer' }, pieceImg('done', 190, lookOf({ ...made(`goal ${goal.id}`), rare: true })),
    h('small', {}, `Goal reached on ${longDate(Date.now())}`), h('h2', {}, word('goalDone', 'You did it')), h('p', {}, goal.text),
    h('button', { class: 'btn primary', onclick: () => me.close() }, 'Onward'))]);
  if (!app.s.settings.mute) ring(app.s.settings.reminderSound);
  if (!calm()) fountain(cv, looks);
}
