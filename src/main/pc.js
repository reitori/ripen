// Everything that talks to Windows outside Electron. mac.js has the same functions for macOS (see system.js).
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';

const { win32 } = path; // so that the tests can run on any system
/** See native/pc.c. Without it Ripen can't tell which app is in front, and everything else still works. */
export let native = null;
export function loadNative() {
  if (process.platform !== 'win32') return null;
  try { native ??= createRequire(import.meta.url)('./native/pc-x64.node'); } catch (e) { console.error(e); }
  return native;
}
loadNative();

// ---- iCloud Drive -------------------------------------------------------
/** Where Apple's iCloud for Windows puts it. */
export const drive = { dir: path.join(os.homedir(), 'iCloudDrive'), missing: 'iCloud Drive is not on this PC yet. Get iCloud from the Microsoft Store, sign in and turn on iCloud Drive there.' };

// ---- Apps ---------------------------------------------------------------
const file = (app) => win32.basename(app || '').toLowerCase();
/** The app itself, whatever its folder is called. An app from the Microsoft Store has its version in the path, and more than one can have the same file name, so those go by the name of their package. */
export function idOf(app) {
  const store = /\\WindowsApps\\([^_\\]+)_[^\\]*__([a-z0-9]+)(?:\\|$)/i.exec(app || '') || /^store:([^_!]+)_([a-z0-9]+)/i.exec(app || '');
  return store ? `store:${store[1]}_${store[2]}`.toLowerCase() : file(app);
}
const NAMES = { 'chrome.exe': 'Chrome', 'msedge.exe': 'Edge', 'brave.exe': 'Brave', 'opera.exe': 'Opera', 'vivaldi.exe': 'Vivaldi', 'firefox.exe': 'Firefox', 'chromium.exe': 'Chromium' };
export const nameOf = (app) => {
  const store = /^store:([^_]+)/i.exec(idOf(app)) && (/\\WindowsApps\\([^_\\]+)_/i.exec(app) || /^store:([^_!]+)/i.exec(app))?.[1].split('.').at(-1);
  const plain = win32.basename(app || '').replace(/\.exe$/i, '');
  return NAMES[file(app)] || store || plain.charAt(0).toUpperCase() + plain.slice(1);
};
/** Ripen itself or the desktop: nothing to go back to. */
export const isHome = (app) => ['ripen.exe', 'explorer.exe', 'electron.exe'].includes(file(app));

export async function frontApp() {
  if (!native) throw new Error('Ripen can’t see which app is open on this PC.');
  return native.front()?.[1] || null;
}
/** The window of an app that is on top of its others, or null. */
export function windowOf(app) {
  const list = native?.windows() || []; const id = idOf(app);
  for (let i = 0; i < list.length; i += 2) if (idOf(list[i + 1]) === id) return list[i];
  return null;
}
/** Every app with a window, the top one first. */
export const openApps = () => [...new Set((native?.windows() || []).filter((_, i) => i % 2))];
/** Give the keyboard back to an app that is running. */
export async function returnTo(app) { const w = windowOf(app); if (w) native.give(w); }
/** Put one of Ripen's own windows in front of the others. Windows keeps an app that wasn't used last from doing that, so this asks in another way than Electron. */
export const raise = (w) => !!native?.raise(w.getNativeWindowHandle());

// Without these the PC can't be used, or they are no app at all.
const NEVER = ['explorer.exe', 'ripen.exe', 'electron.exe', 'systemsettings.exe', 'taskmgr.exe', 'lockapp.exe', 'logonui.exe', 'searchhost.exe', 'searchapp.exe', 'startmenuexperiencehost.exe', 'shellexperiencehost.exe', 'shellhost.exe', 'textinputhost.exe', 'applicationframehost.exe', 'consent.exe', 'credentialuibroker.exe', 'pickerhost.exe', 'screenclippinghost.exe'];
export function isBlocked(app, { blockMode, blockList, allowList }) {
  if (!app || blockMode === 'off' || NEVER.includes(file(app))) return false;
  const id = idOf(app); const has = (list) => list.some((p) => idOf(p) === id);
  return blockMode === 'block' ? has(blockList) : !has(allowList);
}

/** The program behind an entry of the Start menu, or null for anything that isn't an app of its own. Discord, Slack and others start through a helper that is told which program to open. */
export function programOf({ target = '', args = '' }) {
  const other = /--?process-?start[ =]+"?([^"]+?\.exe)/i.exec(args)?.[1];
  if (other) return win32.join(win32.dirname(target), other);
  if (!/\.exe$/i.test(target) || /\\(windows|winsxs)\\/i.test(target)) return null;
  if (/^unins|(^|[_ -])(uninstall\w*|setup|update|updater|helper|crash\w*|chrome_proxy|msedge_proxy|brave_proxy)\.exe$/i.test(win32.basename(target))) return null;
  return target;
}
function shortcutsIn(dir, deep = 4) {
  let all = [];
  try { all = fs.readdirSync(dir, { withFileTypes: true }); } catch { return []; }
  return all.flatMap((f) => (f.isDirectory() ? (deep ? shortcutsIn(path.join(dir, f.name), deep - 1) : []) : /\.lnk$/i.test(f.name) ? [path.join(dir, f.name)] : []));
}
/** Apps from the Microsoft Store have no shortcut that can be read, but Windows can list them. */
const storeApps = () => new Promise((done) => {
  const ask = '[Console]::OutputEncoding = [Text.Encoding]::UTF8; Get-StartApps | Where-Object { $_.AppID -like "*_*!*" } | Select-Object Name, AppID | ConvertTo-Json -Compress';
  execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ask], { timeout: 15000, windowsHide: true, maxBuffer: 4e6 }, (_err, out) => done(readStoreApps(out)));
});
export function readStoreApps(json) {
  let list; try { list = JSON.parse(json || '[]'); } catch { return []; }
  return [list].flat().filter((a) => a?.Name && /^[^_\s]+_[a-z0-9]+!/i.test(a.AppID)).map((a) => ({ name: a.Name, path: `store:${a.AppID.split('!')[0]}` }));
}
/** What is in the Start menu, by name. */
export async function installedApps() {
  const { shell } = await import('electron');
  const menus = [process.env.ProgramData, process.env.APPDATA].filter(Boolean).map((d) => path.join(d, 'Microsoft/Windows/Start Menu/Programs'));
  const out = new Map();
  const take = (name, app) => { if (!NEVER.includes(file(app)) && !out.has(idOf(app))) out.set(idOf(app), { name, path: app }); };
  for (const link of menus.flatMap((d) => shortcutsIn(d))) {
    let app = null;
    try { app = programOf(shell.readShortcutLink(link)); } catch { /* it leads nowhere */ }
    if (app) take(path.basename(link).replace(/\.lnk$/i, ''), app);
  }
  for (const a of await storeApps()) take(a.name, a.path);
  return [...out.values()].sort((a, b) => a.name.localeCompare(b.name));
}
