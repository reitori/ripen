// The windows: Ripen itself, as a window or as the desktop, and the floating timer. Also the shortcut that brings Ripen forward.
import { app, BrowserWindow, globalShortcut, screen } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bus, canDesk, canWallpaper, changed, inState, isMac, isWin, my, send, settings, share } from './core.js';
import { behind, deskOptions, dontLook, edges, fill, give, inFront, look, report } from './desktop.js';
import { openAtLogin } from './mac.js';
import { raise as raiseOnPC } from './pc.js';
import { Spaces } from './spaces.js';
import { driveSync } from './sync.js';
import { frontApp, isHome, returnTo } from './system.js';

const here = path.dirname(fileURLToPath(import.meta.url));
/** Keeps the desktop in its place while the person moves between Spaces. */
export const spaces = new Spaces({ look: () => (my.desk && my.win ? look() : null), focus: () => app.focus({ steal: true }), give: (to) => give(to.pid), up: () => my.raised, lower, tell: (moves) => { if (my.desk && my.win) tell({ moves }); } });
export let hotkey = ''; export let hotkeyTaken = false; // the shortcut that is in use, and whether another app has it already
let cameFrom = null; // the app that was in front before the shortcut
let clickedAt = 0;

const webPreferences = { preload: path.join(here, 'preload.cjs'), backgroundThrottling: false, spellcheck: isMac };
function lock(w) {
  w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  w.webContents.on('will-navigate', (e) => e.preventDefault());
}
/** If Ripen ever crashes while it becomes the desktop, the next start is in a window again. */
export function tryingDesk(on) { my.store.data.tryingDesk = on; my.store.save(); }
/** And if it crashes when it first asks macOS who else is there, it does without that until the next version. */
function tryLook() {
  if (!report.native) return;
  if (my.store.data.tryingLook === app.getVersion()) { dontLook(); return; }
  my.store.data.tryingLook = app.getVersion(); my.store.save(); look();
  my.store.data.tryingLook = null; my.store.save();
}
const replaced = new WeakSet();
/** Whether Ripen should be the desktop. */
export const wantsDesk = () => canDesk && settings().desktop;
/** On Windows the buttons to minimize and close the window lie on top of the page, in this strip at its upper edge. */
const BAR = 32;
let barLight = false;
const bar = () => ({ color: '#00000000', symbolColor: barLight ? '#2a2c36' : '#f2f2f5', height: BAR });
/** The page is light or dark now, and those buttons have to go with it. */
export function barFor(light) { barLight = !!light; if (isWin && my.win && !my.win.isDestroyed()) my.win.setTitleBarOverlay(bar()); }
export function createMain() {
  my.desk = wantsDesk(); my.raised = 0; my.covered = false;
  if (my.desk) { tryLook(); tryingDesk(true); }
  const w = my.win = new BrowserWindow({
    ...(my.desk ? deskOptions() : {
      width: 1020, height: 760, minWidth: 760, minHeight: 600,
      titleBarStyle: isMac ? 'hiddenInset' : 'hidden', trafficLightPosition: { x: 14, y: 11 }, ...(isWin ? { titleBarOverlay: bar() } : {}),
    }), show: false, backgroundColor: '#1c1e27', title: 'Ripen', webPreferences,
  });
  lock(w);
  w.loadFile(path.join(here, '../renderer/index.html'));
  w.once('ready-to-show', () => {
    if (!my.desk) { w.show(); return; }
    fill(w); behind(w); w.showInactive(); behind(w);
    tell();
    setTimeout(() => tryingDesk(false), 5000);
  });
  w.on('close', (e) => {
    if (my.quitting || replaced.has(w) || !(isMac || isWin)) return;
    e.preventDefault(); // the timer lives on in the menu bar, or next to the clock on Windows
    if (my.desk) return;
    if (isWin) bus.emit('away');
    if (w.isFullScreen()) { w.once('leave-full-screen', () => w.hide()); w.setFullScreen(false); } else w.hide();
  });
  w.on('focus', driveSync);
  if (isWin) {
    w.on('focus', () => w.flashFrame(false));
    w.on('minimize', () => see(false)); w.on('restore', () => see(true));
    w.on('session-end', () => { my.quitting = true; });
  }
  // On a Mac these also come when other windows cover it completely, and when they no longer do.
  for (const [event, yes] of [['show', true], ['hide', false]]) w.on(event, () => { if (my.win === w) { my.covered = !yes; see(yes); if (yes) wallpaperSoon(); } });
  w.webContents.on('before-mouse-event', (_e, mouse) => { if (mouse.type === 'mouseDown') clickedAt = Date.now(); });
  // Right after it came forward, macOS may still be passing the keyboard around.
  w.on('blur', () => setTimeout(() => { if (my.raised && my.win === w && !w.isDestroyed() && !w.isFocused()) lower(); }, Math.max(80, my.raised + 600 - Date.now())));
  w.on('closed', () => { if (my.win === w) my.win = null; });
}
/** Tell the page whether anyone can see it, so it can stop drawing. */
export function see(yes) { if (my.win && !my.win.isDestroyed()) my.win.webContents.send('seen', yes); }
/** Change between a window and the desktop. The old one goes once the new one is there. */
export function swapMain() {
  const old = my.win;
  createMain();
  bus.emit('desk');
  my.win.webContents.once('did-finish-load', () => {
    if (my.desk) setTimeout(() => send('say', 'Ripen is your desktop now. To go back, use Settings or the Ripen icon in the menu bar.'), 900);
  });
  my.win.once('show', () => { if (old && !old.isDestroyed()) { replaced.add(old); old.close(); } });
}
export function lower() { my.raised = 0; if (my.desk && my.win) behind(my.win); wallpaperSoon(); }
/** Each desktop has its own wallpaper, and only the one in front can be changed. This waits until macOS is done with changing desktops. */
let wallpaperTimer;
export function wallpaperSoon(another) {
  if (another) my.wallpaper.due = true;
  clearTimeout(wallpaperTimer); wallpaperTimer = setTimeout(() => my.wallpaper.go(), 700);
}
export const matchWallpaper = () => my.wallpaper.want(canWallpaper && my.desk && settings().wallpaper);
/** For finding out why the desktop might not work on somebody's Mac. */
const told = {};
export function tell(more) {
  Object.assign(told, { version: app.getVersion(), macOS: process.getSystemVersion(), arch: process.arch, ...(more ? {} : report), ...(my.win ? { window: my.win.getBounds() } : {}), screens: screen.getAllDisplays().map((d) => [d.bounds, d.workArea]) }, more);
  const file = path.join(app.getPath('userData'), 'desktop-report.txt'); const text = `${JSON.stringify(told, null, 1)}\n`;
  if (my.win) fs.writeFile(file, text, () => {}); else try { fs.writeFileSync(file, text); } catch { /* it is only a report */ }
}
/** Bring the desktop forward, and look again a moment later whether it got there. */
function raise() {
  const since = my.raised = Date.now();
  inFront(my.win);
  const state = () => ({ placed: report.placed, covered: my.covered, focused: my.win.isFocused(), active: app.isActive?.() });
  const first = state();
  // If it isn't where the person is, they are in the full screen of another app. As an ordinary window it makes macOS leave that.
  setTimeout(() => { if (my.raised === since && my.win && !my.win.isDestroyed() && look()?.shown === false) { inFront(my.win, { leave: true }); app.focus({ steal: true }); } }, 220);
  setTimeout(() => {
    if (my.raised !== since || !my.win || my.win.isDestroyed()) return;
    const then = state();
    if (my.covered) { my.win.hide(); inFront(my.win, { leave: !look()?.shown }); } // shown anew, it comes to where the person is
    if (my.covered || !my.win.isFocused()) app.focus({ steal: true });
    setTimeout(() => { if (my.win && !my.win.isDestroyed()) tell({ forward: [first, then, { ...state(), stillUp: my.raised === since }] }); }, 700);
  }, 450);
}
export function showMain() {
  if (!my.win) { createMain(); return; }
  if (my.win.isMinimized()) my.win.restore();
  if (my.desk) raise(); else my.win.show();
  if (isWin) { my.win.focus(); raiseOnPC(my.win); } else app.focus({ steal: true });
  send('back');
}
/** The keyboard shortcut: forward from wherever the person is, and back there again. */
export async function toggleMain() {
  if (my.win?.isVisible() && (my.desk ? my.raised && !my.covered : my.win.isFocused())) {
    if (my.desk) lower();
    else if (isWin) { my.win.minimize(); return; } // Windows goes back to the last app by itself
    else if (my.floatWin && !my.win.isFullScreen()) my.win.hide();
    else { app.hide(); return; } // macOS goes back to the last app by itself
    if (isMac && cameFrom) returnTo(cameFrom); else if (my.desk) spaces.giveWay();
    return;
  }
  const seen = my.desk ? look() : null;
  cameFrom = seen ? seen.front.path : isMac ? await frontApp().catch(() => null) : null;
  if (isHome(cameFrom)) cameFrom = null;
  if (seen && !seen.apps.some((a) => a.pid === seen.front.pid)) cameFrom = null; // it has no window here, and would take them to the desktop where it has one
  showMain();
}
/** Also at each start, in case the app was moved. */
export function setLogin() {
  if (!app.isPackaged) return;
  if (isWin) { app.setLoginItemSettings({ openAtLogin: settings().login, path: process.execPath }); return; }
  if (!isMac) return;
  try { openAtLogin(settings().login, path.resolve(process.execPath, '../../..')); } catch (e) { settings().login = false; changed(); throw e; }
}
export function setHotkey() {
  const want = settings().hotkey;
  if (want === hotkey) return;
  if (hotkey) globalShortcut.unregister(hotkey);
  hotkey = want;
  try { hotkeyTaken = !!want && !globalShortcut.register(want, toggleMain); } catch { hotkeyTaken = true; }
}
/** Cmd+Tab makes Ripen the active app, but a desktop stays behind. A click on the desktop does too, and there it should. */
export function cameForward() {
  if (!my.desk || my.raised || !my.win?.isVisible()) return; // not while it opens
  const at = Date.now();
  setTimeout(() => { if (my.desk && !my.raised && clickedAt < at - 300 && !my.floatWin?.isFocused() && spaces.asked(at)) showMain(); }, 250);
}
/** The screen, the menu bar or the Dock changed size. macOS can say so many times in a row when nothing has changed. */
let fitted = '';
export function refit() {
  if (!my.desk || !my.win) { fitted = ''; return; }
  fill(my.win);
  const now = JSON.stringify([my.win.getBounds(), edges()]);
  if (now !== fitted) share();
  fitted = now;
}
export function updateFloat() {
  const want = settings().floatingTimer;
  if (!want) { my.floatWin?.destroy(); my.floatWin = null; return; }
  if (my.floatWin) return;
  const area = screen.getPrimaryDisplay().workArea;
  my.floatWin = new BrowserWindow({
    width: 190, height: 64, x: area.x + area.width - 210, y: area.y + 20, frame: false, resizable: false,
    transparent: true, alwaysOnTop: true, skipTaskbar: true, fullscreenable: false, hasShadow: false, show: false, webPreferences,
  });
  lock(my.floatWin);
  my.floatWin.setAlwaysOnTop(true, 'floating');
  if (isMac) my.floatWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true });
  my.floatWin.loadFile(path.join(here, '../renderer/float.html'));
  my.floatWin.once('ready-to-show', () => my.floatWin?.showInactive());
}

inState(() => ({ desk: my.desk ? edges() : null, bar: isWin ? BAR : 0, canDesk, canWallpaper, still: my.wallpaper.on ? { key: my.wallpaper.key } : null, hotkeyTaken }));
