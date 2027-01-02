import { cmd, closeTop, overlayOpen, toast } from './ui.js';
import { app, elapsedMs, follow } from './state.js';
import { clearLive, drawHome, preview, primaryAction, refreshChooser, saveDraft, showTrail, tickHome } from './home.js';
import { drawCalendar, openCalendar } from './calendar.js';
import { refreshPhone } from './iphone.js';
import { refreshGoogle } from './plans.js';
import { closeDetail, drawSummary, inDetail, openSummary, summaryTabs } from './summary.js';
import { atEnd, drawRating, openRating, pickTab, ratingTabs, saveRating, scrollRating } from './rating.js';
import { askQuiet, drawSettings, openSettings } from './settings.js';
import { alarmVolume, playNoise, ring, useSound } from './audio.js';
import { followTheme, themeChanged } from './follow-theme.js';
import { hiking, onSystemChange, theme } from './theme.js';
import { clearSprites } from './pieces.js';
import { SCENES } from './scenes.js';
import { drawPlates, watchPlates } from './plates.js';
import { refreshPanel, savePanel } from './panel.js';
import { refreshMarked } from './marks.js';
import { refreshGallery } from './gallery.js';
import { offerRecap } from './recap.js';
import { hopTasks, refreshTasks, saveTasks, tasksPopup, tickTasks, wantHop } from './tasks.js';
import { refreshFiles } from './goal-files.js';
import { askLink } from './links.js';
import { askStill } from './still-there.js';
import { offerTour } from './tour.js';
import { swipes } from './swipe.js';
import { stillSoon, tintNow } from './still.js';

const stage = document.getElementById('stage');
const home = document.getElementById('home');
const canvas = document.getElementById('pile');
const DRAW = { home: renderHome, calendar: drawCalendar, summary: drawSummary, settings: drawSettings, rating: drawRating };
const OPEN = { calendar: openCalendar, summary: openSummary, settings: openSettings, rating: openRating };
const TABS = { summary: summaryTabs, rating: ratingTabs }; // pages that are two pages side by side
let view = 'home';
let scene;
let places;
// Settings can change several times before the timer comes back into view.
// Build only the final scene, including when a swipe previews the home page.
function renderHome() {
  drawHome(go);
  if (hiking()) return;
  if (!scene) {
    scene = new (SCENES[theme.t.scene.type] || SCENES.pile)(canvas, places);
    places = null;
    showScene();
  }
  scene.sync();
  drawPlates();
}
function showScene() {
  if (!app.s) return;
  const on = seen && view === 'home';
  if (scene && scene.active !== on) scene.setActive(on);
  showTrail(on && hiking());
}
watchPlates(home, canvas, () => !!scene?.drag);

function draw() { DRAW[view](go); }
function go(next) {
  if (next === view || !DRAW[next]) return;
  while (overlayOpen()) closeTop();
  if (view === 'home') saveDraft();
  if (view === 'rating') saveRating();
  view = next;
  if (held?.to !== next || held.state !== app.s) { OPEN[next]?.(); draw(); }
  stage.dataset.view = next;
  letGo();
  if (next === 'home') { wantHop(); setTimeout(remind, 420); stillSoon(plain); } // once the page has slid in
  setTimeout(showScene, next === 'home' ? 0 : 450);
  schedule();
}

// ---- Saving power ----------------------------------------------------------
// The clock wakes the page on the second while it runs and on the minute when it
// doesn't. While nobody can see the window, only the sounds go on.
let seen = true;
let beat;
function schedule() {
  clearTimeout(beat);
  if (!app.s || !seen || view !== 'home') return;
  const { engine: e } = app.s;
  const now = Date.now();
  const waits = [60000 - (now % 60000)];
  if (['focus', 'break'].includes(e.phase) && !e.pausedAt) waits.push(1000 - (elapsedMs(e) % 1000));
  if (e.phase === 'done') waits.push(60000 - ((now - e.completedAt) % 60000));
  beat = setTimeout(() => { tickHome(); tickTasks(); schedule(); }, Math.min(...waits) + 8);
}
window.ripen.on('seen', (yes) => {
  if (yes === seen) return;
  seen = yes;
  showScene();
  if (seen) wantHop();
  if (seen && app.s) update(app.s); else schedule();
});
/** Point to the tasks that are left once the home screen is in view. */
function remind() { if (seen && view === 'home' && !overlayOpen()) hopTasks(); }
for (const back of [(f) => window.addEventListener('focus', f), (f) => window.ripen.on('back', f)]) back(() => { wantHop(); if (app.s) remind(); });

// ---- State ---------------------------------------------------------------
function sound() {
  alarmVolume(app.s.settings.alarmVolume);
  const { engine: e, settings: s } = app.s;
  const on = preview.on || (e.phase === 'focus' && !e.pausedAt);
  playNoise(on ? s.noise : 'off', s.noiseVolume).catch((e) => toast(e.message, 'error'));
}
preview.change = sound;
async function refreshTheme() {
  await followTheme();
  clearSprites(); clearLive(); useSound(theme.t.sound);
  if (scene) { places = scene.where?.(); scene.destroy(); scene = null; }
}
/** The scene, when only the home page is in view. */
const plain = () => (seen && view === 'home' && !overlayOpen() && !document.querySelector('.roaming, .panel') ? scene : null);
function drawAll() {
  draw();
  showScene();
  refreshChooser();
  refreshPanel(); refreshMarked(); refreshGallery();
  refreshTasks();
  refreshGoogle(); refreshPhone();
  refreshFiles();
}
/** One theme melts into the next. Nothing moves, so it suits a desktop too. */
async function changeTheme() {
  if (!scene || !seen || view !== 'home' || overlayOpen() || matchMedia('(prefers-reduced-motion: reduce)').matches) { await refreshTheme(); drawAll(); return; }
  const change = document.startViewTransition(async () => { await refreshTheme(); drawAll(); scene?.settle?.(); });
  change.ready.catch(() => { /* it was skipped, and the new theme is there all the same */ });
  await change.updateCallbackDone;
}
/** Windows draws the buttons of the window over the page, dark on a light one. */
let barMode;
function fitBar() {
  const { mode } = document.documentElement.dataset;
  if (!app.s.bar || mode === barMode) return;
  barMode = mode; cmd('barFor', mode === 'light');
  document.body.classList.add('pc'); document.body.style.setProperty('--bar-height', `${app.s.bar}px`);
}
let queue = Promise.resolve();
function update(s) {
  queue = queue.then(async () => {
    if (!app.s) wantHop(); else if (app.s.engine.phase === 'focus' && ['done', 'break'].includes(s.engine.phase)) wantHop();
    app.s = s;
    if (!seen) { if (themeChanged()) await changeTheme(); tintNow(); sound(); return; } // the rest waits until it can be seen
    document.body.classList.toggle('desk', !!s.desk);
    for (const [side, px] of Object.entries(s.desk || {})) document.body.style.setProperty(`--e-${side}`, `${px}px`);
    if (themeChanged()) await changeTheme(); else drawAll();
    fitBar();
    tintNow();
    sound();
    askLink(); askStill();
    if (!offerTour()) { askQuiet(); offerRecap(); }
    remind();
    schedule();
    stillSoon(plain);
  }).catch((e) => { console.error(e); toast(`Something went wrong: ${e.message}`, 'error'); });
}
onSystemChange(() => { if (app.s) update(app.s); });
window.ripen.on('go', (to) => { if (to === 'tasks') { go('home'); tasksPopup(); return; } const page = { rating: 'log', habits: 'habits', skills: 'skills' }[to]; if (page) { pickTab(page); if (view === 'rating') draw(); } go(page ? 'rating' : to); });
window.ripen.on('say', (text) => toast(text, 'long'));
window.ripen.on('bell', () => { const { alarm, mute, reminderSound } = app.s.settings; if (!mute) ring(reminderSound); if (alarm) go('home'); });
let lastBlock = 0;
window.ripen.on('blocked', ({ name }) => { go('home'); if (Date.now() - lastBlock > 4000) toast(`${name} is blocked while you focus. Pause to use it.`); lastBlock = Date.now(); });
await follow(update);
setInterval(() => { if (seen && view === 'calendar' && !overlayOpen()) draw(); }, 60000);
let day = new Date().toDateString();
setInterval(() => { if (!seen) return; const d = new Date().toDateString(); if (d !== day) { day = d; draw(); offerRecap(); } }, 30000);

// ---- Pointer: controls appear on the home screen when it moves ------------
let idle;
function wake(ms = 2600) { home.classList.add('awake'); clearTimeout(idle); idle = setTimeout(() => home.classList.remove('awake'), ms); }
window.addEventListener('pointermove', () => wake());
window.addEventListener('pointerdown', () => wake());
wake(7000);

// ---- Two-finger swipes ----------------------------------------------------
// The next page follows the fingers for the first few pixels, then slides in.
let held = null;
/** Where a swipe sideways leads within a page, such as { right: 'tab skills' }. */
const beside = () => Object.fromEntries(Object.entries(TABS[view]?.beside() || {}).map(([way, id]) => [way, id && `tab ${id}`]));
const tabOf = (to) => to.startsWith('tab ') && to.slice(4);
function hold(to, px) {
  if (to === 'back') return;
  if (tabOf(to)) { TABS[view].follow(tabOf(to), px); return; }
  if (held?.to !== to) {
    letGo();
    OPEN[to]?.();
    DRAW[to](go);
    held = { to, state: app.s, side: document.getElementById(to === 'home' ? view : to) };
    for (const page of [held.side, home]) page.classList.add('held');
  }
  clearTimeout(held.timer);
  held.timer = setTimeout(letGo, 160);
  const { id } = held.side;
  const [axis, size] = ['summary', 'rating'].includes(id) ? ['Y', innerHeight] : ['X', innerWidth];
  const sign = ['settings', 'rating'].includes(id) ? -1 : 1;
  const shown = to === 'home' ? size - px : px;
  held.side.style.transform = `translate${axis}(${sign * (size - shown)}px)`;
  home.style.transform = `translate${axis}(${-sign * 0.3 * shown}px)`;
}
/** The pages slide from where they are to where they belong. */
function letGo() {
  TABS[view]?.drop();
  if (!held) return;
  clearTimeout(held.timer);
  for (const page of [held.side, home]) { page.classList.remove('held'); page.style.transform = ''; }
  held = null;
}
/** The glide after a swipe should not scroll the page that has just arrived. */
let gliding;
function free() { clearTimeout(gliding); stage.classList.remove('gliding'); }
let over; // what the fingers move over
const swipe = swipes({
  ways() {
    if (view !== 'summary') return { home: { left: 'settings', right: 'calendar', down: 'summary', up: 'rating' }, calendar: { left: 'home' }, settings: { right: 'home' }, rating: { down: atEnd(over) && 'home', ...beside() } }[view];
    const atTop = !(document.querySelector('#summary .on .scroll')?.scrollTop > 24);
    return inDetail() ? { left: 'back', up: atTop && 'back' } : { up: atTop && 'home', ...beside() };
  },
  follow: hold,
  take(to) { stage.classList.add('gliding'); if (to === 'back') { closeDetail(); draw(); } else if (tabOf(to)) TABS[view].turn(tabOf(to)); else go(to); },
  drop: letGo,
  free,
});
window.addEventListener('wheel', (e) => {
  if (e.ctrlKey || overlayOpen()) return;
  const own = e.target.closest?.('textarea, .goal-list');
  if (own && own.scrollHeight > own.clientHeight) return;
  over = e.target;
  swipe(e.timeStamp, e.deltaX, e.deltaY);
  clearTimeout(gliding);
  gliding = setTimeout(free, 120);
}, { passive: true });

// ---- Keyboard -------------------------------------------------------------
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { if (overlayOpen()) closeTop(); else if (view === 'summary' && closeDetail()) draw(); else if (view !== 'home') go('home'); else if (app.s.desk) cmd('back'); return; }
  if (overlayOpen() || e.metaKey || e.ctrlKey || e.altKey || e.target.matches('input, textarea, select')) return;
  if (e.key === ' ' && view === 'home') {
    if (e.target.matches('button') && e.target.matches(':focus-visible') && e.target.id !== 'main') return;
    e.preventDefault();
    if (!e.repeat) primaryAction();
    return;
  }
  const to = { home: { ArrowLeft: 'settings', ArrowRight: 'calendar', ArrowDown: 'summary', ArrowUp: 'rating' }, settings: { ArrowRight: 'home' }, calendar: { ArrowLeft: 'home' }, summary: { ArrowUp: 'home' }, rating: { ArrowDown: atEnd() && 'home' } }[view][e.key];
  const next = !e.defaultPrevented && !(view === 'summary' && inDetail()) && beside()[{ ArrowLeft: 'left', ArrowRight: 'right' }[e.key]];
  if (next) { e.preventDefault(); TABS[view].turn(tabOf(next)); return; }
  const scroller = view === 'summary' && document.querySelector('#summary .on .scroll');
  if (to && !(scroller && scroller.scrollTop > 0)) { e.preventDefault(); if (view === 'summary' && closeDetail()) draw(); else go(to); }
  else if (view === 'rating' && /^Arrow(Up|Down)$/.test(e.key)) { e.preventDefault(); scrollRating(e.key === 'ArrowUp' ? -110 : 110); }
});
window.addEventListener('beforeunload', () => { saveDraft(); savePanel(); saveRating(); saveTasks(); });
let resizeTimer;
window.addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => { if (app.s && view === 'summary') draw(); }, 120); });
