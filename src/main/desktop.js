// Ripen as the desktop: a window without a frame that fills the main screen,
// above the desktop icons and below every other window. Nothing about the
// desktop itself is changed, so closing the window brings it back as it was.
import { screen } from 'electron';
import { createRequire } from 'node:module';

// See native/place.c. Without it Electron's own calls do nearly the same.
let place = null;
try { if (process.platform === 'darwin') place = createRequire(import.meta.url)(`./native/place-${process.arch}.node`); } catch (e) { console.error(e); }
// NSWindowCollectionBehavior: on every Space (1), stays put like the desktop (16), left out of the window cycle (64), no full screen (512).
const LIKE_DESKTOP = 1 + 16 + 64 + 512;
// In front it is an ordinary window that belongs to one Space (4). A window on every Space can't cover another
// app's full screen, and macOS doesn't leave the full screen for one either, so nothing would seem to happen.
const LIKE_WINDOW = 4 + 512;
export const report = { native: !!place, placed: null }; // what macOS made of it, for finding out why it might not work
function put(w, level, behavior) {
  if (!place) return false;
  try { report.placed = place(w.getNativeWindowHandle(), level, behavior); return true; } catch (e) { report.placed = e.message; return false; }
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
export function inFront(w) { if (!put(w, 1, LIKE_WINDOW)) w.setAlwaysOnTop(true, 'normal', 1); w.showInactive(); w.show(); w.moveTop(); }
export function fill(w) { w.setBounds(screen.getPrimaryDisplay().bounds); }

/** How much of each edge the menu bar and the Dock cover. */
export function edges() {
  const { bounds: b, workArea: a } = screen.getPrimaryDisplay();
  return { top: a.y - b.y, left: a.x - b.x, right: b.x + b.width - a.x - a.width, bottom: b.y + b.height - a.y - a.height };
}
