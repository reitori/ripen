// A still picture of the home page for the wallpaper, without the clock, the
// buttons and the running session (see main/wallpaper.js). It is taken a while
// after something changed on the page, when everything has come to rest.
import { cmd } from './ui.js';
import { app } from './state.js';

const REST = 7000; // ms after a change
const AGAIN = 3000;
const FADE = 260;
let timer;
const wait = (ms) => new Promise((done) => { setTimeout(done, ms); });

/** What the picture shows. While this stays the same, the old one will do. The number goes up when the way of taking it changes. */
function keyOf(scene) {
  const pieces = [...scene.items.values()].map((i) => `${i.id ?? ''}${i.status}${Math.round((i.r || i.own || 0) * 10)}`);
  let sum = 0; for (const c of [...scene.items.keys(), ...pieces].join()) sum = (Math.imul(sum, 31) + c.charCodeAt(0)) >>> 0;
  return [2, app.s.themeStamp, document.documentElement.dataset.mode, innerWidth, innerHeight, devicePixelRatio, pieces.length, sum].join();
}

/** Take a new picture soon if it is needed. `free` gives the scene when nothing but the home page is in view. */
export function stillSoon(free, ms = REST) {
  clearTimeout(timer);
  if (!app.s.still) return;
  timer = setTimeout(async () => {
    const scene = free();
    if (!scene || !document.getElementById('live').hidden) return; // the next change, or coming back to the home page, asks again
    const key = keyOf(scene);
    if (key === app.s.still.key) return;
    const home = document.getElementById('home');
    if (scene.running || home.classList.contains('awake')) { stillSoon(free, AGAIN); return; }
    document.body.classList.add('still');
    await wait(FADE + 60);
    try { if (free() === scene && !home.classList.contains('awake')) await cmd('still', key); else stillSoon(free, AGAIN); } finally { document.body.classList.remove('still'); }
  }, ms);
}
