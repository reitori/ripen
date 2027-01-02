// The tour of the home screen. It is offered once, the first time Ripen starts on a
// Mac without any records (`welcome` in the state), and stays in Settings after that.
import { cmd, h, overlay, sheet } from './ui.js';
import { app } from './state.js';
import { pieceImg } from './pieces.js';
import { one } from './theme.js';
import { keysOf } from './settings.js';

const STEPS = () => [
  ['#clock, #clock small, #length', 'Set your time', app.s.settings.trail
    ? 'Click the clock to open the trail map. Choose a timer or stopwatch and pick a task if you like.'
    : 'This shows the time of day until you start. Click it, or the small alarm clock above it, to choose how long you want to focus. Once that is set, the name below says what you are working on.'],
  ['#main', 'Start focusing', app.s.settings.trail
    ? 'Choose Focus, then Go. As the fox walks, click the progress bar to see where you are on the trail.'
    : `Press this or the space bar. When the time is up, you get a new ${one()}. Double-click any ${one()} to read more about it and add a note.`],
  ['.edge.sw', 'Write down your tasks', 'This is your list for the day. The button bounces when something is left to do.'],
  ['.edge.n', 'Look back in the logbook', 'Keep your big goals here, and rate how each day went. Next to it, Habits keeps track of what you do every day, and the Skill Tree helps you plan how to reach your goals.'],
  ['.edge.e', 'Open your calendar', 'Every session is here, by day, week or month. You can also add one that you forgot to time.'],
  ['.edge.s', 'See where your time goes', 'Your totals and charts, for a day, a week, a month or a year.'],
  ['.edge.w', 'Make it yours', app.s.canDesk ? 'Settings has themes, ways to block distracting apps and pages, and a switch that turns Ripen into your desktop.' : 'Settings has themes, and ways to block distracting apps and pages.'],
  [null, 'That’s it', `Swipe with two fingers or use the arrow keys to move between pages.${app.s.settings.hotkey ? ` ${keysOf(app.s.settings.hotkey)} brings Ripen up from any app.` : ''} You can take this tour again from Settings.`],
];

export function startTour() {
  const home = document.getElementById('home'); const steps = STEPS();
  let at = 0; let me; let hole; let card;
  const done = () => { window.removeEventListener('resize', show); home.classList.remove('touring'); if (app.s.welcome) cmd('welcomed'); };
  const to = (n) => () => { if (n >= steps.length) { me.close(); return; } at = Math.max(0, n); show(); };
  home.classList.add('touring');
  me = overlay('Tour', () => {
    const [, title, text] = steps[at]; const last = at === steps.length - 1;
    hole = h('div', { class: 'tour-hole' });
    card = h('div', { class: 'tour-card glass' }, h('small', {}, `${at + 1} of ${steps.length}`), h('h2', {}, title), h('p', {}, text),
      h('footer', {}, !last && h('button', { class: 'btn quiet push', onclick: () => me.close() }, 'Skip'), at > 0 && h('button', { class: 'btn', onclick: to(at - 1) }, 'Back'), h('button', { class: 'btn primary', onclick: to(at + 1) }, last ? 'Done' : 'Next')));
    return [h('div', { class: 'tour-shade' }), hole, card];
  }, { onClose: done, className: 'tour' });
  /** Put the light on the part that the step is about, and the card next to it. */
  function show() {
    me.redraw();
    const parts = steps[at][0] ? [...document.querySelectorAll(steps[at][0])].map((x) => x.getBoundingClientRect()) : [];
    const [left, top] = ['left', 'top'].map((k) => Math.min(...parts.map((p) => p[k]))); // around all of them
    const spot = parts.length && { left, top, width: Math.max(...parts.map((p) => p.right)) - left, height: Math.max(...parts.map((p) => p.bottom)) - top };
    const [w, t] = [innerWidth, innerHeight]; const c = card.getBoundingClientRect(); const pad = 9; const gap = 18;
    const r = spot ? { x: spot.left - pad, y: spot.top - pad, w: spot.width + 2 * pad, h: spot.height + 2 * pad } : { x: w / 2, y: t / 2, w: 0, h: 0 };
    Object.assign(hole.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
    let x = r.x + r.w / 2 - c.width / 2; let y = r.y + r.h + gap;
    if (!spot) y = (t - c.height) / 2;
    else if (r.w < 80 && Math.abs(r.y + r.h / 2 - t / 2) < t * 0.2) { x = r.x < w / 2 ? r.x + r.w + gap : r.x - gap - c.width; y = r.y + r.h / 2 - c.height / 2; } // beside a button on the left or right edge
    else if (y + c.height > t - 14) y = r.y - gap - c.height;
    Object.assign(card.style, { left: `${Math.max(14, Math.min(w - c.width - 14, x))}px`, top: `${Math.max(14, Math.min(t - c.height - 14, y))}px` });
    card.querySelector('.primary').focus({ preventScroll: true });
  }
  window.addEventListener('resize', show);
  show();
}

let offered = false;
/** Ask someone new whether they want the tour. True while the question or the tour is up, so that nothing else asks. */
export function offerTour() {
  if (!app.s.welcome) return false;
  if (offered) return true;
  offered = true;
  let yes = false;
  const me = sheet('Welcome to Ripen', () => [
    h('div', { class: 'tour-hello' }, pieceImg('done', 92), h('p', { class: 'prose' }, `Ripen is a timer for focused work. Each session you finish gives you a ${one()} to keep. Would you like a quick look around? It takes about a minute.`)),
    h('footer', {}, h('button', { class: 'btn quiet push', title: 'You can take the tour later, from Settings', onclick: () => me.close() }, 'Skip'), h('button', { class: 'btn primary', autofocus: true, onclick: () => { yes = true; me.close(); startTour(); } }, 'Show Me Around')),
  ], { width: 420, onClose: () => { if (!yes) cmd('welcomed'); } });
  return true;
}
