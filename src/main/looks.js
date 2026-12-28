// The theme in use, and the schedule that changes it.
import { app } from 'electron';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { slotAt } from '../shared/rotation.js';
import { changed, inState, my, settings } from './core.js';
import { loadThemes } from './themes.js';

/** The themes that can be used, and what is wrong with the others. */
export const looks = { themes: [], problems: [] };
export const ownThemes = path.join(path.dirname(fileURLToPath(import.meta.url)), '../themes');
export const themeDir = () => path.join(app.getPath('userData'), 'Themes');
export const pictureDir = () => path.join(app.getPath('userData'), 'Pictures');
export function readThemes() { Object.assign(looks, loadThemes(ownThemes, themeDir(), pictureDir())); }
export const currentTheme = () => looks.themes.find((t) => t.id === settings().theme) || looks.themes.find((t) => t.id === 'regular');

/** Changes when the theme's files change, so windows only load a theme when they need to. */
const stamps = new WeakMap();
function themeStamp(t) {
  if (!stamps.has(t)) stamps.set(t, createHash('sha256').update(JSON.stringify(t)).digest('hex'));
  return stamps.get(t);
}

/** Put on the theme that the person's schedule names for this time. Each entry is applied once, so one picked by hand stays until the next. */
let turn;
export const slotNow = () => (settings().rotate ? slotAt(settings().rotation, Date.now()) : null);
export function rotate() {
  clearTimeout(turn);
  const slot = slotNow();
  if (!slot) return;
  const again = (at) => { turn = setTimeout(rotate, Math.max(50, at - Date.now() + 50)); };
  if (slot.since > (my.store.data.rotated || 0)) {
    // A session keeps its theme to the end, and so does the card that shows what it grew.
    const { phase, completedAt } = my.engine.s;
    if (phase === 'focus') return;
    if (phase === 'done' && Date.now() < completedAt + 15 * 60000) { again(completedAt + 15 * 60000); return; }
    my.store.data.rotated = slot.since;
    if (looks.themes.some((t) => t.id === slot.theme) && settings().theme !== slot.theme) { settings().theme = slot.theme; changed(); }
  }
  again(slot.until);
}

inState(() => ({ themeStamp: themeStamp(currentTheme()) }));
