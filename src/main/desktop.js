// Ripen as the desktop: a window without a frame that fills the main screen,
// above the desktop icons and below every other window. Nothing about the
// desktop itself is changed, so closing the window brings it back as it was.
import { screen } from 'electron';
import { createRequire } from 'node:module';

// See native/place.c. Without it Electron's own calls do nearly the same.
let mac = null;
const native = process.env.RIPEN_NATIVE || (process.platform === 'darwin' && `./native/place-${process.arch}.node`); // the first one is for tests
try { if (native) mac = createRequire(import.meta.url)(native); } catch (e) { console.error(e); }
// NSWindowCollectionBehavior: on every Space (1), stays put like the desktop (16), left out of the window cycle (64), no full screen (512).
const LIKE_DESKTOP = 1 + 16 + 64 + 512;
// In front, it comes to the Space where the person is (2) instead of taking them to its own, and Mission Control
// leaves it out (8). There the wallpaper with the picture of Ripen takes its place.
const IN_FRONT = 2 + 8 + 64 + 512;
// That can't cover another app's full screen. An ordinary window (4) can't either, but macOS leaves the full screen for it.
const LIKE_WINDOW = 4 + 512;
export const report = { native: !!mac, placed: null }; // what macOS made of it, for finding out why it might not work
function put(w, level, behavior) {
  if (!mac) return false;
  try { report.placed = mac.place(w.getNativeWindowHandle(), level, behavior); return true; } catch (e) { report.placed = e.message; return false; }
}

export const deskOptions = () => ({
  ...screen.getPrimaryDisplay().bounds,
  // This type keeps the window in place when macOS moves the others aside, on every
  // Space and out of Mission Control. It starts out below the wallpaper and without
  // a keyboard, which `behind` changes.
  type: 'desktop',
  frame: false, roundedCorners: false, hasShadow: false, enableLargerThanScreen: true,
  acceptFirstMouse: true, // the first click counts, because the desktop is rarely the active window
  resizable: false, movable: false, minimizable: false, maximizable: false, fullscreenable: false,
});

/** One level under normal windows. Desktop icons and widgets are far lower. */
export function behind(w) { w.setFocusable(true); if (!put(w, -1, LIKE_DESKTOP)) w.setAlwaysOnTop(true, 'normal', -1); }
/** One level over normal windows, so that it is in front even before macOS makes Ripen the active app. */
export function inFront(w, { leave = false } = {}) { if (!put(w, 1, leave ? LIKE_WINDOW : IN_FRONT)) w.setAlwaysOnTop(true, 'normal', 1); w.showInactive(); w.show(); w.moveTop(); }

/**
 * Who is on the main screen, on the Space in front: { keys, shown, front, apps }. `keys` is the time since a key
 * was used, `shown` whether Ripen's own window is there, `front` the active app and `apps` the others with a
 * window there, the top one first. Null if macOS can't be asked.
 */
let blind = !mac;
export function look() {
  if (blind) return null;
  try {
    const [keys, own, ...list] = mac.look();
    const [front, ...apps] = Array.from({ length: list.length / 2 }, (_, i) => ({ pid: list[i * 2], path: list[i * 2 + 1], own: list[i * 2] === process.pid }));
    return { keys, shown: own > 0, front, apps };
  } catch (e) { report.look = e.message; blind = true; return null; }
}
/** Never ask macOS that again, because Ripen crashed the first time. */
export function dontLook() { blind = true; report.look = 'crashed'; }
/** Make another app the active one, without bringing up all its windows. */
export function give(pid) { try { return !!mac?.give(pid); } catch (e) { report.give = e.message; return false; } }

export function fill(w) { w.setBounds(screen.getPrimaryDisplay().bounds); }

/** How much of each edge the menu bar and the Dock cover. */
export function edges() {
  const { bounds: b, workArea: a } = screen.getPrimaryDisplay();
  return { top: a.y - b.y, left: a.x - b.x, right: b.x + b.width - a.x - a.width, bottom: b.y + b.height - a.y - a.height };
}
