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

/** The part of the key that decides how bright the picture is. */
const lookNow = () => [2, app.s.themeStamp, document.documentElement.dataset.mode].join();

/** What the picture shows. While this stays the same, the old one will do. The number goes up when the way of taking it changes. */
function keyOf(scene) {
  const pieces = [...scene.items.values()].map((i) => `${i.id ?? ''}${i.status}${Math.round((i.r || i.own || 0) * 10)}`);
  let sum = 0; for (const c of [...scene.items.keys(), ...pieces].join()) sum = (Math.imul(sum, 31) + c.charCodeAt(0)) >>> 0;
  return [lookNow(), innerWidth, innerHeight, devicePixelRatio, pieces.length, sum].join();
}

let tinted;
/** Another theme, or light instead of dark: the wallpaper gets the new color at once, on any page, so the menu bar can be read. The picture follows. */
export function tintNow() {
  if (!app.s.still) { tinted = null; return; }
  const look = lookNow();
  if (look === tinted || app.s.still.key.startsWith(`${look},`)) return;
  tinted = look;
  const c = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true });
  for (const color of [getComputedStyle(document.documentElement).getPropertyValue('--bg'), document.documentElement.dataset.mode === 'light' ? 'rgba(255,255,255,.6)' : 'rgba(0,0,0,.4)']) { c.fillStyle = color; c.fillRect(0, 0, 1, 1); } // the second as at the top of the picture, in style.css
  cmd('tint', { key: `${look},plain`, rgb: [...c.getImageData(0, 0, 1, 1).data].slice(0, 3) });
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
