// The main process starts here: it puts the parts together and listens to macOS. Each part is in a file of its own,
// and core.js holds what they share.
import { app, dialog, globalShortcut, ipcMain, net, powerMonitor, screen, shell, systemPreferences } from 'electron';
import path from 'node:path';
import { startChallenges } from './commands/challenge.js';
import { commands } from './commands/index.js';
import { bus, canBlock, canQuiet, inState, isMac, isWin, my, settings, share, snapshot } from './core.js';
import { Google } from './google.js';
import { startPhone } from './iphone.js';
import { pages } from './links.js';
import { readThemes, rotate } from './looks.js';
import { shortcuts } from './mac.js';
import { appMenu, createTray } from './menus.js';
import { gone, restNow } from './morning.js';
import { evening } from './notices.js';
import * as cloudflare from './online.js';
import { Quiet } from './quiet.js';
import { quietNow, schedule, startEngine } from './session.js';
import { Store } from './store.js';
import { driveSync, lastSync, queueSync } from './sync.js';
import { Wallpaper } from './wallpaper.js';
import { watchApps } from './watch.js';
import { cameForward, createMain, matchWallpaper, refit, see, setHotkey, setLogin, showMain, spaces, tell, tryingDesk, updateFloat, wallpaperSoon } from './windows.js';

if (process.env.RIPEN_DATA_DIR) app.setPath('userData', process.env.RIPEN_DATA_DIR);
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
const QUIT = '--quit'; // the installer for Windows starts Ripen with this, so that the one that is open makes room
if (!app.requestSingleInstanceLock()) app.quit(); else if (process.argv.includes(QUIT)) app.exit();
if (isWin) { app.setAppUserModelId('local.ripen.app'); app.setToastActivatorCLSID('{6E1B2C0A-5D0B-4B55-9C6B-5F3C7E0A71D4}'); } // the names under which Windows shows notifications

inState(() => ({ settings: settings(), google: my.google.state(), isMac, isWin, canBlock, version: app.getVersion(), dataFile: my.store.file, welcome: !!my.store.data.welcome }));
bus.on('unsaved', (e) => dialog.showErrorBox('Ripen could not save your data', `${e.message}\n\n${my.store.file}`));

ipcMain.handle('get', () => snapshot());
ipcMain.handle('cmd', async (_e, name, arg) => {
  if (!Object.hasOwn(commands, name)) return { error: 'Unknown command' };
  try { return { value: await commands[name](arg) }; } catch (e) { return { error: e.message }; }
});

/** A test can bring its own Google. */
async function readGoogle(url, options) {
  const r = await net.fetch(process.env.RIPEN_CALENDAR ? url.replace(/^https:\/\/[^/]+/, process.env.RIPEN_CALENDAR) : url, { cache: 'no-store', credentials: 'omit', signal: AbortSignal.timeout(30000), ...options });
  return { status: r.status, text: await r.text() };
}

/** A test can bring its own Cloudflare and its own service for the phone. */
const { RIPEN_CLOUDFLARE, RIPEN_PHONE } = process.env;
const online = !RIPEN_PHONE ? cloudflare : {
  known: async () => true,
  async putOnline(key, how) { return { ...await cloudflare.putOnline(key, { ...how, fetch: (url, o) => fetch(url.replace(cloudflare.API, RIPEN_CLOUDFLARE), o) }), url: RIPEN_PHONE }; },
};

app.on('second-instance', (_e, args) => { if (args.includes(QUIT)) app.quit(); else showMain(); });
app.on('activate', showMain);
app.on('did-become-active', cameForward);
app.on('will-quit', () => { globalShortcut.unregisterAll(); pages.stop(); my.challenge?.hiding.stop(); restNow(); my.phone?.stop(); my.wallpaper?.quit(); });
let ready = false; // to quit at once
app.on('before-quit', (e) => {
  my.quitting = true;
  if (my.store?.data.tryingDesk) tryingDesk(false);
  if (ready || !my.engine) return;
  ready = true;
  const calendar = lastSync();
  if (!calendar && !my.quiet.active) return;
  e.preventDefault(); // turn Do Not Disturb off first
  Promise.race([Promise.all([my.quiet.want(false), calendar]), new Promise((done) => { setTimeout(done, 5000); })]).then(() => app.quit());
});
app.on('window-all-closed', () => { if (!isMac && !isWin) app.quit(); });
app.whenReady().then(() => {
  const dir = app.getPath('userData');
  my.store = new Store(dir);
  if (my.store.data.tryingDesk) { settings().desktop = false; tryingDesk(false); }
  readThemes();
  startChallenges();
  my.google = new Google(dir, { get: readGoogle, open: (url) => shell.openExternal(url), changed: share });
  my.quiet = new Quiet({ call: shortcuts, on: my.store.data.quiet, keep: (on) => { my.store.data.quiet = on; my.store.save(); }, changed: share });
  startEngine();
  startPhone(dir, { online });
  setHotkey(); rotate(); evening();
  if (settings().login) try { setLogin(); } catch (e) { console.error(e); }
  my.wallpaper = new Wallpaper(path.join(dir, 'Wallpaper'), { free: () => my.desk && !my.covered && !!my.win?.isVisible(), tell: (now) => { if (my.win || my.quitting) tell({ wallpaper: now }); } });
  appMenu(); createTray(); createMain(); updateFloat();
  matchWallpaper(); wallpaperSoon(true);
  systemPreferences.subscribeWorkspaceNotification?.('NSWorkspaceActiveSpaceDidChangeNotification', () => { if (my.desk) spaces.moved(); wallpaperSoon(true); });
  if (canQuiet) my.quiet.look().then(quietNow);
  for (const e of ['display-metrics-changed', 'display-added', 'display-removed']) screen.on(e, refit);
  my.engine.tick();
  schedule();
  setInterval(watchApps, isWin ? 1000 : 2000); // Windows answers at once, and never says by itself that another app came forward
  systemPreferences.subscribeWorkspaceNotification?.('NSWorkspaceDidActivateApplicationNotification', () => { if (my.desk) spaces.other(); watchApps(true); });
  setInterval(driveSync, 5 * 60000);
  powerMonitor.on('resume', () => { my.engine.tick(); schedule(); rotate(); evening(); share(); });
  // Whoever waits while the Mac shuts down stops it from doing so. Do Not Disturb then goes off at the next start.
  powerMonitor.on('shutdown', () => { ready = true; lastSync(); my.quiet.want(false); });
  powerMonitor.on('suspend', () => { gone(true); my.phone.stop(); });
  powerMonitor.on('resume', () => { gone(false); my.phone.wake(); });
  powerMonitor.on('lock-screen', () => { gone(true); see(false); });
  powerMonitor.on('unlock-screen', () => { gone(false); see(!!my.win?.isVisible()); rotate(); evening(); });
  queueSync();
});
