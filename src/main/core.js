// What the parts of the main process share: the saved data, the timer, the windows, and the state that the windows draw.
// Nothing in here needs Electron, so the commands on the data can be tested without it.
import { EventEmitter } from 'node:events';
import { isWorkout } from '../shared/ratings.js';

export const isMac = process.platform === 'darwin';
export const isWin = process.platform === 'win32';
/** Being the desktop, with a wallpaper to match, and Do Not Disturb need parts of macOS that Windows doesn't have. */
export const canDesk = !isWin;
export const canQuiet = isMac || !!process.env.RIPEN_SHORTCUTS;
export const canLinks = isMac || isWin || !!process.env.RIPEN_TOOLS;
export const canWallpaper = isMac || !!process.env.RIPEN_TOOLS;
export const canBlock = isMac || isWin;

/** `main.js` puts the first seven in at the start, and `windows.js` looks after the rest. */
export const my = {
  store: null, engine: null, google: null, phone: null, quiet: null, wallpaper: null, challenge: null,
  win: null, floatWin: null,
  desk: false, raised: 0, // whether the window is the desktop, and since when that is in front for now
  covered: false, // on a Mac: whether nobody can see any of the window
  quitting: false,
};

/**
 * What happened, for whoever wants to know:
 * - `changed` with { data }, after a change was saved and shown. `data` says that it is one for the other Macs too.
 * - `tick`, on each second while the clock runs.
 * - `desk`, when Ripen has become the desktop or a window again.
 * - `phone` with [title, body], when there is something about the iPhone that a person should know at once.
 * - `unsaved` with the error, when the data could not be saved.
 */
export const bus = new EventEmitter();

export const settings = () => my.store.data.settings;
export const liveTags = () => my.store.data.tags.filter((t) => !t.deleted);
export const tagName = (id) => my.store.data.tags.find((t) => t.id === id)?.name || 'Focus';
export const focusing = () => my.engine.s.phase === 'focus' && !my.engine.s.pausedAt;
/** During a workout nobody is asked whether they are on track, because a video to follow along is the point of it. */
export const training = () => focusing() && isWorkout(my.store.data.tags.find((t) => t.id === my.engine.s.tagId));

// ---- State shared with the windows -------------------------------------
const parts = [];
/** Add to the state that the windows get. Each part of the app gives its own piece of it. */
export function inState(part) { parts.push(part); }
/** The state, with or without the saved lists. `at` tells which lists belong to it. */
export const snapshot = (lists = true) => Object.assign({ at: my.store.changes }, lists ? my.store.live() : {}, ...parts.map((part) => part()));
export function send(channel, payload) {
  for (const w of [my.win, my.floatWin]) if (w && !w.isDestroyed()) w.webContents.send(channel, payload);
}
/** Show the windows what is new. After some years the lists are long, so they only go along when one of them has changed (see renderer/state.js). */
let shown = null;
export function share() {
  const at = my.store.changes;
  send('state', snapshot(at !== shown));
  shown = at;
}

/** Save, and show what is new. */
let saveFailed = false;
export function changed({ data = false } = {}) {
  my.store.data.engine = my.engine.s;
  try { my.store.save(); saveFailed = false; } catch (e) {
    if (!saveFailed) bus.emit('unsaved', e);
    saveFailed = true;
  }
  share();
  bus.emit('changed', { data });
}
