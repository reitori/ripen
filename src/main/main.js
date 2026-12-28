import electron, { app, BrowserWindow, clipboard, globalShortcut, Menu, Notification, Tray, dialog, ipcMain, nativeImage, net, powerMonitor, powerSaveBlocker, screen, shell, systemPreferences } from 'electron';
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ANSWER_SEC, Engine, MIN_SAVE_SEC } from './engine.js';
import { DEFAULT_SETTINGS, Store, isData } from './store.js';
import { loadThemes, pictureFile } from './themes.js';
import { fallbackNotice, frontApp, installedApps, isBlocked, openAtLogin, returnTo, shortcuts, syncCalendar, syncDrive } from './mac.js';
import { Pages, browserApps, explain, isSilent } from './pages.js';
import { behind, deskOptions, dontLook, edges, fill, give, inFront, look, report } from './desktop.js';
import { Spaces } from './spaces.js';
import { Wallpaper } from './wallpaper.js';
import { NAME as QUIET_SHORTCUT, Quiet } from './quiet.js';
import { Google } from './google.js';
import { readSessions, writeSessions } from '../shared/csv.js';
import { fmtClock, fmtTime } from '../shared/stats.js';
import { compare, readGoals, template, writeGoals } from '../shared/goal-files.js';
import { isWeekly, timeSpent } from '../shared/tasks.js';
import { dayKey, isDay, isScore, isWorkout, ratingId } from '../shared/ratings.js';
import { skillPart } from '../shared/skills.js';
import { MOST as HABIT_NAME, markId } from '../shared/habits.js';
import { TAG_COLORS } from '../shared/colors.js';
import { NOISES } from '../shared/noises.js';
import { isFind } from '../shared/finds.js';
import { readRotation, slotAt } from '../shared/rotation.js';
import { remindAt } from '../shared/evening.js';
import { judge, readLink, readRule, topicOf, videoOf } from '../shared/links.js';
import { MAX_MORNING, MIN_MORNING, startsMorning } from '../shared/morning.js';
import { readTitle } from './titles.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const isMac = process.platform === 'darwin';
const PRESETS = [15, 25, 30, 45, 60, 90];

if (process.env.RIPEN_DATA_DIR) app.setPath('userData', process.env.RIPEN_DATA_DIR);
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
if (!app.requestSingleInstanceLock()) app.quit();

let store; let engine; let win; let floatWin; let tray; let quitting = false; let awake = null;
let desk = false; let raised = 0; // whether the window is the desktop, and since when that is in front for now
let covered = false; // on a Mac: whether nobody can see any of the window
let quiet; let wallpaper; let google;
const spaces = new Spaces({ look: () => (desk && win ? look() : null), focus: () => app.focus({ steal: true }), give: (to) => give(to.pid), up: () => raised, lower, tell: (moves) => { if (desk && win) tell({ moves }); } });
const canShare = isMac && !!electron.ShareMenu; // the system's share menu
const canQuiet = isMac || !!process.env.RIPEN_SHORTCUTS;
const canLinks = isMac || !!process.env.RIPEN_TOOLS;
const canWallpaper = canLinks;
let blockError = null;
let hotkey = ''; let hotkeyTaken = false; let cameFrom = null; let clickedAt = 0;
const sync = { icloud: null, calendar: null, icloudAt: null, calendarAt: null };

const settings = () => store.data.settings;
const liveTags = () => store.data.tags.filter((t) => !t.deleted);
const tagName = (id) => store.data.tags.find((t) => t.id === id)?.name || 'Focus';

// ---- Themes ---------------------------------------------------------------
let themes = []; let themeProblems = [];
const themeDir = () => path.join(app.getPath('userData'), 'Themes');
const pictureDir = () => path.join(app.getPath('userData'), 'Pictures');
function readThemes() { ({ themes, problems: themeProblems } = loadThemes(path.join(here, '../themes'), themeDir(), pictureDir())); }
const currentTheme = () => themes.find((t) => t.id === settings().theme) || themes.find((t) => t.id === 'regular');

/** Changes when the theme's files change, so windows only load a theme when they need to. */
const stamps = new WeakMap();
function themeStamp(t) {
  if (!stamps.has(t)) stamps.set(t, createHash('sha256').update(JSON.stringify(t)).digest('hex'));
  return stamps.get(t);
}

/** Put on the theme that the person's schedule names for this time. Each entry is applied once, so one picked by hand stays until the next. */
let turn;
const slotNow = () => (settings().rotate ? slotAt(settings().rotation, Date.now()) : null);
function rotate() {
  clearTimeout(turn);
  const slot = slotNow();
  if (!slot) return;
  const again = (at) => { turn = setTimeout(rotate, Math.max(50, at - Date.now() + 50)); };
  if (slot.since > (store.data.rotated || 0)) {
    // A session keeps its theme to the end, and so does the card that shows what it grew.
    const { phase, completedAt } = engine.s;
    if (phase === 'focus') return;
    if (phase === 'done' && Date.now() < completedAt + 15 * 60000) { again(completedAt + 15 * 60000); return; }
    store.data.rotated = slot.since;
    if (themes.some((t) => t.id === slot.theme) && settings().theme !== slot.theme) { settings().theme = slot.theme; changed(); }
  }
  again(slot.until);
}

// ---- State shared with the windows -------------------------------------
function snapshot() {
  return {
    settings: settings(), tags: store.data.tags, sessions: store.data.sessions.filter((s) => !s.deleted), ratings: store.data.ratings.filter((r) => !r.deleted), tasks: store.data.tasks.filter((t) => !t.deleted), skills: store.data.skills.filter((s) => !s.deleted), habits: store.data.habits.filter((r) => !r.deleted),
    engine: engine.s, nextBreak: engine.nextBreakKind(), sync, google: google.state(), blockError, isMac, themeStamp: themeStamp(currentTheme()), version: app.getVersion(),
    minSaveSec: MIN_SAVE_SEC, dataFile: store.file, desk: desk ? edges() : null, canWallpaper, still: wallpaper.on ? { key: wallpaper.key } : null, hotkeyTaken, canShare, quiet: canQuiet ? quiet.state : null,
    welcome: !!store.data.welcome, canLinks, linkError: pages.error, link: asking?.card || null, morningUntil: shut() ? morningEnd() : null,
  };
}
function send(channel, payload) {
  for (const w of [win, floatWin]) if (w && !w.isDestroyed()) w.webContents.send(channel, payload);
}
let saveFailed = false;
function changed({ data = false } = {}) {
  store.data.engine = engine.s;
  try { store.save(); saveFailed = false; } catch (e) {
    if (!saveFailed) dialog.showErrorBox('Ripen could not save your data', `${e.message}\n\n${store.file}`);
    saveFailed = true;
  }
  send('state', snapshot());
  refreshTray();
  if (data) queueSync();
  evening();
}

// ---- Sync ---------------------------------------------------------------
let syncTimer; let calendarBusy = false; let calendarAgain = false;
function queueSync() { clearTimeout(syncTimer); syncTimer = setTimeout(() => { syncNow(); }, 1500); }
function driveSync() {
  if (!settings().icloud) return;
  try {
    const got = syncDrive(store);
    sync.icloud = null; sync.icloudAt = Date.now();
    if (got) store.save();
  } catch (e) { sync.icloud = e.message; }
  send('state', snapshot());
}
async function calSync() {
  if (!settings().calendarSync) return;
  if (calendarBusy) { calendarAgain = true; return; }
  calendarBusy = true;
  try {
    await syncCalendar(store, tagName);
    sync.calendar = null; sync.calendarAt = Date.now();
  } catch (e) {
    sync.calendar = /not allowed|-1743/i.test(e.message)
      ? 'Allow Ripen to use Calendar in System Settings > Privacy & Security > Automation.' : e.message;
  }
  calendarBusy = false;
  send('state', snapshot());
  if (calendarAgain) { calendarAgain = false; await calSync(); }
}
async function syncNow() { driveSync(); await calSync(); }

// ---- Google Calendar (see google.js) ------------------------------------
const GOOGLE = 'https://calendar.google.com';
/** A test can bring its own calendar server. */
async function readGoogle(url) {
  const r = await net.fetch(url.replace(GOOGLE, process.env.RIPEN_CALENDAR || GOOGLE), { cache: 'no-store', credentials: 'omit', signal: AbortSignal.timeout(30000) });
  return { status: r.status, text: await r.text() };
}

// ---- Notices ------------------------------------------------------------
const after = (ms) => new Promise((done) => { setTimeout(done, ms); });
async function notify(title, body, click = showMain, always = false) {
  if (!always && !settings().reminder) return;
  if (quiet.on && !quiet.wanted) { // Do Not Disturb is about to end, and would hide it
    await Promise.race([quiet.busy, after(10000)]);
    await after(400); // macOS needs a moment
  }
  if (!Notification.isSupported()) { if (isMac) fallbackNotice(title, body); return; }
  const n = new Notification({ title, body, silent: true });
  n.on('click', click);
  n.on('failed', () => { if (isMac) fallbackNotice(title, body); });
  n.show();
}
/** Ask for a rating of the day, once, when its time has come. Never during a session, and not on top of its finished card. */
let dusk;
function evening() {
  clearTimeout(dusk);
  const now = Date.now(); const { phase, completedAt } = engine.s;
  const due = remindAt(store.data, now);
  if (due === null || phase === 'focus') return; // looked at again after the session, and after any change
  const at = phase === 'done' ? Math.max(due, completedAt + 10 * 60000) : due;
  if (at > now) { dusk = setTimeout(evening, at - now + 50); return; }
  store.data.reminded = dayKey(now); store.save();
  notify('How was your focus today?', 'Take a moment to rate your day.', () => { showMain(); send('go', 'rating'); }, true);
}
function onEngine(event, info) {
  quietNow();
  if (!focusing() && !shut()) letLinksGo();
  if (event === 'completed') {
    const rare = store.data.sessions.find((s) => s.id === engine.s.sessionId)?.rare;
    notify(currentTheme().words.doneTitle || 'Focus complete', `${rare ? 'You found something rare. ' : ''}Time for a ${info.kind} break.`);
    send('bell', { kind: 'focus' });
    if (settings().alarm) showMain();
    else if (isMac) app.dock?.bounce('informational');
  }
  if (event === 'breakEnded') {
    notify('Break is over', currentTheme().words.breakOver || `Ready for the next ${currentTheme().pieces.one}?`);
    send('bell', { kind: 'break' });
    if (settings().alarm) showMain();
  }
  if (event === 'ask') askStill();
  if (event === 'unanswered') notify('Your session has stopped', `No answer for ${ANSWER_SEC / 60} minutes, so it ended at ${fmtTime(engine.s.completedAt, settings().hour24)}. Keep Going brings it back.`);
  if (raised && event === 'started') lower();
  // Only a countdown has a bell that must ring on time.
  const timed = focusing() && engine.s.mode === 'countdown' && !engine.s.extending;
  if (timed && awake === null) awake = powerSaveBlocker.start('prevent-app-suspension');
  if (!timed && awake !== null) { powerSaveBlocker.stop(awake); awake = null; }
  changed();
  schedule();
  rotate();
}
/** After an hour on a task: is the person still working on it? The card for it is drawn from `askedAt`. */
let askedOver = null; // set while Ripen came forward to ask: { app }, the one that was in front
async function askStill() {
  const task = store.data.tasks.find((t) => t.id === engine.s.taskId && !t.deleted);
  // OPEN QUESTION: the question makes no sound. Should the alarm of the theme play once with it? Then send('bell') here.
  notify('Are you still working on this?', `${task ? `${task.text}\n` : ''}Without an answer by ${fmtTime(engine.s.askedAt + ANSWER_SEC * 1000, settings().hour24)}, the session stops.`);
  if (win?.isFocused() && win.isVisible()) { askedOver = null; return; }
  const front = await frontApp().catch(() => null);
  if (!engine.s.askedAt) return;
  askedOver = { app: /\/(Finder|Ripen)\.app$/.test(front || '') ? null : front }; // Finder would open a window
  showMain();
}
/** Look at the clock on each second while it runs. When it stands still, nothing needs to wake up. */
let beat;
function schedule() {
  clearTimeout(beat);
  if (!['focus', 'break'].includes(engine.s.phase) || engine.s.pausedAt) return;
  beat = setTimeout(() => { engine.tick(); trayTitle(); schedule(); }, 1005 - (engine.elapsedMs() % 1000));
}

// ---- Do Not Disturb -----------------------------------------------------
function quietNow() { quiet.want(canQuiet && settings().quiet && engine.s.phase === 'focus'); }
/** Open the shortcut in Shortcuts, where the person presses Add Shortcut, and wait for it to appear. */
let waiting;
async function addQuietShortcut() {
  const file = path.join(app.getPath('userData'), `${QUIET_SHORTCUT}.shortcut`);
  fs.writeFileSync(file, fs.readFileSync(path.join(here, 'shortcut/focus.shortcut')));
  const failed = await shell.openPath(file);
  if (failed) throw new Error(failed);
  clearInterval(waiting);
  const until = Date.now() + 5 * 60000;
  waiting = setInterval(async () => {
    const found = await quiet.look();
    if (!found && Date.now() < until) return;
    clearInterval(waiting);
    if (found) { send('say', 'Do Not Disturb now turns on when you focus, and off when you finish.'); quiet.wanted = false; quietNow(); }
  }, 2000);
}

// ---- App blocking: bring Ripen forward when a blocked app is opened -----
const focusing = () => engine.s.phase === 'focus' && !engine.s.pausedAt;
/** During a workout nobody is asked whether they are on track, because a video to follow along is the point of it. */
const training = () => focusing() && isWorkout(store.data.tags.find((t) => t.id === engine.s.tagId));
let hears = false; let rest = 0; let asked = 0;
/** Runs every two seconds, and at once with `moved` when macOS says that another app came to the front. Once it has said so, asking for the app is only a safety net and happens every ten seconds. */
async function watchApps(moved = false) {
  if (moved) { hears = true; rest = 0; }
  const s = settings();
  wake();
  const links = canLinks && (shut() || (focusing() && s.linkMode !== 'off' && !training()));
  if (!links && pages.app) { letLinksGo(); send('state', snapshot()); } // the morning is over, or the session is of another kind now
  if (!links && !(focusing() && isMac && s.blockMode !== 'off')) {
    rest = 0;
    return;
  }
  if (rest > 0 && !(pages.app && !pages.child)) { rest -= 1; lookAtPage(); return; }
  rest = hears && !moved ? 4 : 0;
  const mine = asked += 1;
  try {
    const front = await frontApp();
    if (mine !== asked) return; // a newer look is on its way
    if (blockError) { blockError = null; send('state', snapshot()); }
    if (engine.s.phase === 'focus' && isBlocked(front, s)) {
      showMain();
      send('blocked', { name: path.basename(front, '.app') });
      pages.stop();
    } else if (links) { pages.follow(front); hush(isSilent(front) ? front : null); lookAtPage(); }
  } catch (e) {
    if (blockError === e.message) return;
    blockError = e.message;
    send('state', snapshot());
  }
}

// ---- The morning block: for a while after a night's rest, distracting pages are closed ----
let usedAt = 0; let usedSaved = 0; let away = false; // `away` while the Mac sleeps or is locked, because it can wake for a moment by itself
const morningEnd = () => (store.data.morning?.at || 0) + settings().morningMinutes * 60000;
const shut = () => settings().morning && Date.now() < morningEnd();
/** Notice when the Mac is used, and whether that starts the day. */
function wake() {
  if (!settings().morning || !canLinks) { usedAt = 0; return; }
  const now = Date.now();
  usedAt ||= store.data.usedAt || now;
  if (away || powerMonitor.getSystemIdleTime() > 30) return;
  if (startsMorning({ used: usedAt, day: store.data.morning?.day }, now)) {
    store.data.morning = { day: dayKey(now), at: now };
    changed();
    notify('Good morning', `Distracting pages are blocked until ${fmtTime(morningEnd(), settings().hour24)}.`);
  }
  usedAt = now;
  if (now - usedSaved > 10 * 60000) restNow();
}
/** Remember when the Mac was last used, for after a restart. */
function restNow() {
  if (!settings().morning || !usedAt) return;
  usedSaved = Date.now(); store.data.usedAt = usedAt;
  try { store.save(); } catch { /* it is only an estimate */ }
}

// ---- Distracting links: ask about a page that doesn't look like work ----
const LEAVE = 20000; // time to get away from a page after answering, before it is asked about again
let asking = null; // the page the card is about: { page, app, url, key, at, card }
let left = { key: null, url: null, at: 0 };
let kept = { session: null, keys: new Set() }; // what is for work in this session. Never saved.
let cannotClose = false;
let lookAgain; let checking = false;
const pages = new Pages({ changed: (_page, news) => { if (news) send('state', snapshot()); lookAtPage(); } });
function keptNow() {
  if (kept.session !== engine.s.sessionId) kept = { session: engine.s.sessionId, keys: new Set() };
  return kept.keys;
}
function letLinksGo() { clearTimeout(lookAgain); pages.stop(); asking = null; }
/** Say in the settings that the browser in front can't be asked. */
function hush(app) {
  const error = app && explain({ error: 'silent' }, app);
  if (!app || pages.error === error) return;
  pages.error = error; send('state', snapshot());
}
/** In the morning, what was for work in a session doesn't count, and outside a session YouTube and Reddit are closed as a whole. */
function decide(page, s = settings()) {
  if (!shut()) return judge(page, s, keptNow(), { read: readTitle });
  // OPEN QUESTION: a workout during the morning block. YouTube stays open for it, and everything else is closed as always.
  // Should the block close YouTube too (then take this line out), or should a workout switch the whole block off?
  if (training() && /(^|\.)youtube\.com$/.test(readLink(page.url)?.host ?? '')) return null;
  return judge(page, s.linkMode === 'off' ? { ...s, linkMode: 'some' } : s, new Set(), { read: readTitle, shut: !focusing() });
}
/** What an answer counts for, in words. */
function reach(found, page) {
  if (found.key === readLink(page.url).key) return 'this page';
  return found.key === page.channelKey ? page.channel || 'this channel' : found.key;
}
/** Whether knowing the channel could still open a page that its title speaks against. */
const mayOpen = () => [...keptNow(), ...settings().linkAllow].some((rule) => { const { link } = readRule(rule) || {}; return !link || /\/(@|channel\/)/.test(link); });
/** Ask what the video in front is about, while its title is still coming. */
async function askAbout(page, from, video) {
  page.asked = true;
  Object.assign(page, await pages.about(from, video), { told: true });
  if (pages.page === page) lookAtPage();
  if (asking?.page !== page || !page.channelKey || asking.key !== readLink(page.url).key) return;
  asking.key = page.channelKey; // the card was faster: from now on its answer counts for the channel
  if (asking.card.reach) Object.assign(asking.card, { category: page.category, reach: page.channel || 'this channel' });
  send('state', snapshot());
}
/** Close the page. When it only went on to another link of the same site, as it does while it loads, close that. */
async function shutPage(from, url, key) {
  let end = 'moved';
  for (let i = 0; i < 3 && end === 'moved' && url; i += 1) {
    end = await pages.close(from, url);
    if (end === 'moved') { const { page } = await pages.peek(from) || {}; url = page && decide(page)?.key === key ? page.url : null; }
  }
  return end;
}
async function lookAtPage() {
  clearTimeout(lookAgain);
  const { page, app: from } = pages; const morning = shut();
  if (!page || !(morning || focusing())) return;
  const video = videoOf(page.url); const { title } = page;
  if (video && !page.asked) askAbout(page, from, video);
  // The page itself knows the title of a video before the tab shows it.
  const seen = page.name && pages.settling() > 0 ? { ...page, title: page.name } : page;
  const found = decide(seen);
  // A video can say more than its title, unless that is already clear. It gets a moment for it.
  const late = pages.settling() + 1500;
  const ready = !video || page.told || late <= 0 || (!!found && (found.sure || (!!found.word && !mayOpen())));
  const wait = found?.sure || seen !== page ? 0 : pages.settling(found?.by === 'guess' && !page.category);
  const now = Date.now(); const same = (it) => !!found && (it.key === found.key || it.url === page.url);
  if (asking && !asking.card.until && !same(asking) && ((ready && wait <= 0) || asking.url !== page.url)) { asking = null; send('state', snapshot()); } // they went on by themselves
  if (!found) return; // it looks again when the title changes
  if (!ready) { lookAgain = setTimeout(lookAtPage, late + 20); return; }
  if ((!morning || cannotClose) && now - (asking ? asking.at : same(left) ? left.at : 0) < LEAVE) return;
  if (wait > 0) { lookAgain = setTimeout(lookAtPage, wait + 20); return; }
  if (checking) return;
  checking = true;
  const front = await frontApp().catch(() => from);
  checking = false;
  if (front !== from) return; // they have just left it
  if (pages.page !== page || page.title !== title || !(shut() || focusing())) { lookAtPage(); return; }
  const topic = topicOf(found.topic);
  const it = asking = {
    page, app: from, url: page.url, key: found.key, at: Date.now(),
    card: {
      id: now, by: found.by, topic: topic?.name, browser: path.basename(from, '.app'), closes: !cannotClose, until: morning ? morningEnd() : null,
      ...(topic?.hide ? {} : { site: readLink(page.url).host, title: seen.title, word: found.word, what: found.what, category: found.category, reach: reach(found, page) }),
    },
  };
  pages.stop();
  send('state', snapshot());
  showMain();
  if (!morning) return;
  // The card is there at once, and the page goes behind it.
  checking = true;
  const end = await shutPage(from, page.url, found.key);
  checking = false;
  if (end !== 'moved') cannotClose = end === 'open';
  if (asking === it) {
    if (end === 'moved') { asking = null; if (desk) lower(); returnTo(from); } // they had gone on by themselves
    it.card.closes = !cannotClose;
    send('state', snapshot());
  }
  lookAtPage();
}

// ---- Windows ------------------------------------------------------------
const webPreferences = { preload: path.join(here, 'preload.cjs'), backgroundThrottling: false, spellcheck: isMac };
function lock(w) {
  w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  w.webContents.on('will-navigate', (e) => e.preventDefault());
}
/** If Ripen ever crashes while it becomes the desktop, the next start is in a window again. */
function tryingDesk(on) { store.data.tryingDesk = on; store.save(); }
/** And if it crashes when it first asks macOS who else is there, it does without that until the next version. */
function tryLook() {
  if (!report.native) return;
  if (store.data.tryingLook === app.getVersion()) { dontLook(); return; }
  store.data.tryingLook = app.getVersion(); store.save(); look();
  store.data.tryingLook = null; store.save();
}
const replaced = new WeakSet();
function createMain() {
  desk = settings().desktop; raised = 0; covered = false;
  if (desk) { tryLook(); tryingDesk(true); }
  const w = win = new BrowserWindow({
    ...(desk ? deskOptions() : {
      width: 1020, height: 760, minWidth: 760, minHeight: 600,
      titleBarStyle: isMac ? 'hiddenInset' : 'hidden', trafficLightPosition: { x: 14, y: 11 },
    }), show: false, backgroundColor: '#1c1e27', title: 'Ripen', webPreferences,
  });
  lock(w);
  w.loadFile(path.join(here, '../renderer/index.html'));
  w.once('ready-to-show', () => {
    if (!desk) { w.show(); return; }
    fill(w); behind(w); w.showInactive(); behind(w);
    tell();
    setTimeout(() => tryingDesk(false), 5000);
  });
  w.on('close', (e) => {
    if (quitting || replaced.has(w) || !isMac) return;
    e.preventDefault(); // the timer lives on in the menu bar
    if (desk) return;
    if (w.isFullScreen()) { w.once('leave-full-screen', () => w.hide()); w.setFullScreen(false); } else w.hide();
  });
  w.on('focus', driveSync);
  // On a Mac these also come when other windows cover it completely, and when they no longer do.
  for (const [event, yes] of [['show', true], ['hide', false]]) w.on(event, () => { if (win === w) { covered = !yes; see(yes); if (yes) wallpaperSoon(); } });
  w.webContents.on('before-mouse-event', (_e, mouse) => { if (mouse.type === 'mouseDown') clickedAt = Date.now(); });
  // Right after it came forward, macOS may still be passing the keyboard around.
  w.on('blur', () => setTimeout(() => { if (raised && win === w && !w.isDestroyed() && !w.isFocused()) lower(); }, Math.max(80, raised + 600 - Date.now())));
  w.on('closed', () => { if (win === w) win = null; });
}
/** Tell the page whether anyone can see it, so it can stop drawing. */
function see(yes) { if (win && !win.isDestroyed()) win.webContents.send('seen', yes); }
/** Change between a window and the desktop. The old one goes once the new one is there. */
function swapMain() {
  const old = win;
  createMain();
  appMenu();
  win.webContents.once('did-finish-load', () => {
    if (desk) setTimeout(() => send('say', 'Ripen is your desktop now. To go back, use Settings or the Ripen icon in the menu bar.'), 900);
  });
  win.once('show', () => { if (old && !old.isDestroyed()) { replaced.add(old); old.close(); } });
}
function lower() { raised = 0; if (desk && win) behind(win); wallpaperSoon(); }
/** Each desktop has its own wallpaper, and only the one in front can be changed. This waits until macOS is done with changing desktops. */
let wallpaperTimer;
function wallpaperSoon(another) {
  if (another) wallpaper.due = true;
  clearTimeout(wallpaperTimer); wallpaperTimer = setTimeout(() => wallpaper.go(), 700);
}
const matchWallpaper = () => wallpaper.want(canWallpaper && desk && settings().wallpaper);
/** For finding out why the desktop might not work on somebody's Mac. */
const told = {};
function tell(more) {
  Object.assign(told, { version: app.getVersion(), macOS: process.getSystemVersion(), arch: process.arch, ...(more ? {} : report), ...(win ? { window: win.getBounds() } : {}), screens: screen.getAllDisplays().map((d) => [d.bounds, d.workArea]) }, more);
  const file = path.join(app.getPath('userData'), 'desktop-report.txt'); const text = `${JSON.stringify(told, null, 1)}\n`;
  if (win) fs.writeFile(file, text, () => {}); else try { fs.writeFileSync(file, text); } catch { /* it is only a report */ }
}
/** Bring the desktop forward, and look again a moment later whether it got there. */
function raise() {
  const since = raised = Date.now();
  inFront(win);
  const state = () => ({ placed: report.placed, covered, focused: win.isFocused(), active: app.isActive?.() });
  const first = state();
  // If it isn't where the person is, they are in the full screen of another app. As an ordinary window it makes macOS leave that.
  setTimeout(() => { if (raised === since && win && !win.isDestroyed() && look()?.shown === false) { inFront(win, { leave: true }); app.focus({ steal: true }); } }, 220);
  setTimeout(() => {
    if (raised !== since || !win || win.isDestroyed()) return;
    const then = state();
    if (covered) { win.hide(); inFront(win, { leave: !look()?.shown }); } // shown anew, it comes to where the person is
    if (covered || !win.isFocused()) app.focus({ steal: true });
    setTimeout(() => { if (win && !win.isDestroyed()) tell({ forward: [first, then, { ...state(), stillUp: raised === since }] }); }, 700);
  }, 450);
}
function showMain() {
  if (!win) { createMain(); return; }
  if (win.isMinimized()) win.restore();
  if (desk) raise(); else win.show();
  app.focus({ steal: true });
  send('back');
}
/** The keyboard shortcut: forward from wherever the person is, and back there again. */
async function toggleMain() {
  if (win?.isVisible() && (desk ? raised && !covered : win.isFocused())) {
    if (desk) lower();
    else if (floatWin && !win.isFullScreen()) win.hide();
    else { app.hide(); return; } // macOS goes back to the last app by itself
    if (isMac && cameFrom) returnTo(cameFrom); else if (desk) spaces.giveWay();
    return;
  }
  const seen = desk ? look() : null;
  cameFrom = seen ? seen.front.path : isMac ? await frontApp().catch(() => null) : null;
  if (/\/(Finder|Ripen)\.app$/.test(cameFrom || '')) cameFrom = null; // Finder would open a window
  if (seen && !seen.apps.some((a) => a.pid === seen.front.pid)) cameFrom = null; // it has no window here, and would take them to the desktop where it has one
  showMain();
}
/** Also at each start, in case the app was moved. */
function setLogin() {
  if (!isMac || !app.isPackaged) return;
  try { openAtLogin(settings().login, path.resolve(process.execPath, '../../..')); } catch (e) { settings().login = false; changed(); throw e; }
}
function setHotkey() {
  const want = settings().hotkey;
  if (want === hotkey) return;
  if (hotkey) globalShortcut.unregister(hotkey);
  hotkey = want;
  try { hotkeyTaken = !!want && !globalShortcut.register(want, toggleMain); } catch { hotkeyTaken = true; }
}
/** Cmd+Tab makes Ripen the active app, but a desktop stays behind. A click on the desktop does too, and there it should. */
function cameForward() {
  if (!desk || raised || !win?.isVisible()) return; // not while it opens
  const at = Date.now();
  setTimeout(() => { if (desk && !raised && clickedAt < at - 300 && !floatWin?.isFocused() && spaces.asked(at)) showMain(); }, 250);
}
/** The screen, the menu bar or the Dock changed size. macOS can say so many times in a row when nothing has changed. */
let fitted = '';
function refit() {
  if (!desk || !win) { fitted = ''; return; }
  fill(win);
  const now = JSON.stringify([win.getBounds(), edges()]);
  if (now !== fitted) send('state', snapshot());
  fitted = now;
}
function updateFloat() {
  const want = settings().floatingTimer;
  if (!want) { floatWin?.destroy(); floatWin = null; return; }
  if (floatWin) return;
  const area = screen.getPrimaryDisplay().workArea;
  floatWin = new BrowserWindow({
    width: 190, height: 64, x: area.x + area.width - 210, y: area.y + 20, frame: false, resizable: false,
    transparent: true, alwaysOnTop: true, skipTaskbar: true, fullscreenable: false, hasShadow: false, show: false, webPreferences,
  });
  lock(floatWin);
  floatWin.setAlwaysOnTop(true, 'floating');
  if (isMac) floatWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true });
  floatWin.loadFile(path.join(here, '../renderer/float.html'));
  floatWin.once('ready-to-show', () => floatWin?.showInactive());
}

// ---- Menu bar -----------------------------------------------------------
const act = (name, arg) => () => { commands[name](arg); };
function remaining() {
  const s = engine.s;
  const sec = engine.elapsedMs() / 1000;
  if (s.phase === 'focus' && s.extending) return `+${fmtClock(sec - s.plannedSec)}`;
  if (s.phase === 'focus' && s.mode === 'stopwatch') return fmtClock(sec);
  return fmtClock(Math.ceil(engine.limitSec() - sec));
}
function recentTags() {
  const seen = [];
  for (const s of [...store.data.sessions].filter((x) => !x.deleted).sort((a, b) => b.start - a.start)) {
    if (!seen.includes(s.tagId)) seen.push(s.tagId);
    if (seen.length >= 5) break;
  }
  const live = liveTags().filter((t) => !t.archived);
  return [...new Set([...seen, ...live.map((t) => t.id)])].map((id) => live.find((t) => t.id === id)).filter(Boolean).slice(0, 5);
}
function trayItems() {
  const { phase, pausedAt, mode, extending, tagId } = engine.s;
  const st = settings();
  const noise = { label: 'White Noise', submenu: NOISES.map(([id, label]) => ({ label, type: 'radio', checked: st.noise === id, click: act('settings', { noise: id }) })) };
  const tail = [
    { type: 'separator' }, noise,
    { label: 'Floating Timer', type: 'checkbox', checked: st.floatingTimer, click: act('settings', { floatingTimer: !st.floatingTimer }) },
    { label: 'Use Ripen as My Desktop', type: 'checkbox', checked: st.desktop, click: act('settings', { desktop: !st.desktop }) },
    { type: 'separator' }, { label: 'Open Ripen', click: showMain, ...(hotkey && !hotkeyTaken ? { accelerator: hotkey, registerAccelerator: false } : {}) }, { label: 'Quit Ripen', click: () => app.quit() },
  ];
  if (phase === 'focus') {
    return [
      { label: `${tagName(tagId)}${pausedAt ? ' (paused)' : ''}`, enabled: false },
      pausedAt ? { label: 'Resume', click: act('resume') } : { label: 'Pause', click: act('pause') },
      mode === 'stopwatch' || extending ? { label: 'Finish', click: act('finish') } : { label: 'Give Up', click: act('giveUp') }, ...tail,
    ];
  }
  if (phase === 'break') {
    return [
      { label: engine.s.breakKind === 'long' ? 'Long Break' : 'Short Break', enabled: false }, { label: 'Skip Break', click: act('skipBreak') },
      pausedAt ? { label: 'Resume', click: act('resume') } : { label: 'Pause', click: act('pause') }, ...tail,
    ];
  }
  const done = phase === 'done' ? [
    { label: `Start ${engine.nextBreakKind() === 'long' ? 'Long' : 'Short'} Break`, click: act('startBreak') },
    { label: 'Skip Break', click: act('skipBreak') }, { label: 'Keep Going', click: act('extend') }, { type: 'separator' }] : [];
  const tag = store.data.tags.find((t) => t.id === st.lastTagId && !t.deleted);
  return [
    ...done,
    { label: `Start Focus: ${tag?.name || 'Focus'}, ${st.lastMode === 'stopwatch' ? 'stopwatch' : `${st.lastMinutes} min`}`, click: act('start', {}) },
    { label: 'Duration', submenu: PRESETS.map((m) => ({ label: `${m} min`, type: 'radio', checked: st.lastMode === 'countdown' && st.lastMinutes === m, click: act('setMinutes', m) })) },
    { label: 'Start Stopwatch', click: act('start', { mode: 'stopwatch' }) },
    { type: 'separator' }, { label: 'Recent Tasks', enabled: false },
    ...recentTags().map((t) => ({ label: `${t.name}, ${t.minutes || 25} min`, click: act('start', { tagId: t.id, minutes: t.minutes || 25, mode: 'countdown' }) })), ...tail,
  ];
}
function refreshTray() {
  if (!tray) return;
  tray.setContextMenu(Menu.buildFromTemplate(trayItems()));
  trayTitle();
}
let shownTitle = '';
function trayTitle() {
  if (!tray || !isMac) return;
  const on = ['focus', 'break'].includes(engine.s.phase);
  const title = on ? ` ${remaining()}${engine.s.pausedAt ? ' ❙❙' : ''}` : '';
  if (title !== shownTitle) { shownTitle = title; tray.setTitle(title, { fontType: 'monospacedDigit' }); }
}
function createTray() {
  const img = nativeImage.createFromPath(path.join(here, 'trayTemplate.png'));
  img.setTemplateImage(true);
  tray = new Tray(img);
  tray.setToolTip('Ripen');
  refreshTray();
}
function appMenu() {
  const go = (view) => () => { showMain(); send('go', view); };
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'Ripen', submenu: [{ role: 'about' }, { type: 'separator' }, { label: 'Settings…', accelerator: 'Cmd+,', click: go('settings') }, { type: 'separator' }, { role: 'hide' }, { role: 'hideOthers' }, { type: 'separator' }, { role: 'quit' }] },
    { role: 'editMenu' },
    { label: 'View', submenu: [
      { label: 'Timer', accelerator: 'CmdOrCtrl+1', click: go('home') }, { label: 'Calendar', accelerator: 'CmdOrCtrl+2', click: go('calendar') },
      { label: 'Summary', accelerator: 'CmdOrCtrl+3', click: go('summary') }, { label: 'Logbook', accelerator: 'CmdOrCtrl+4', click: go('rating') },
      { label: 'Skill Tree', accelerator: 'CmdOrCtrl+5', click: go('skills') },
      { label: 'Tasks', accelerator: 'CmdOrCtrl+T', click: go('tasks') }, { type: 'separator' },
      { label: 'Use Ripen as My Desktop', type: 'checkbox', checked: desk, click: () => commands.settings({ desktop: !desk }) }, ...(desk ? [] : [{ role: 'togglefullscreen' }])] },
    { role: 'windowMenu' },
  ]));
}

// ---- Commands from the windows and menus --------------------------------
const KEYS = new Set(Object.keys(DEFAULT_SETTINGS));
const clean = (v, n) => String(v ?? '').trim().slice(0, n);
const over = () => (desk || !win ? [] : [win]); // a dialog attached to the desktop would be behind the other windows
const save = async (name, data) => {
  const r = await dialog.showSaveDialog(...over(), { defaultPath: path.join(app.getPath('documents'), name) });
  if (r.canceled || !r.filePath) return null;
  fs.writeFileSync(r.filePath, data);
  return r.filePath;
};
const openFile = async (extensions) => {
  const r = await dialog.showOpenDialog(...over(), { properties: ['openFile'], filters: [{ name: extensions.join(', '), extensions }] });
  return r.canceled ? null : r.filePaths[0];
};
const pickFile = async (extensions) => { const file = await openFile(extensions); return file && fs.readFileSync(file, 'utf8'); };
const stamp = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

const png = (data) => { const b = Buffer.from(data || []); if (b.readUInt32BE?.(0) !== 0x89504e47) throw new Error('That is not a picture.'); return b; };
const removed = new Map(); // what was deleted since the app started, for Undo
const removedTasks = new Map();
const removedSkills = new Map();
const removedHabits = new Map();
let picked = null; // the goal file that was read and waits for the person's word
const steps = []; // what changes to many goals at once were like before, for Undo
/** Do something to many tasks as one step. Returns the number that brings back what was there. */
function inOneStep(work) {
  const before = new Map(store.data.tasks.map((t) => [t.id, t]));
  work();
  steps.push(store.data.tasks.filter((t) => before.get(t.id) !== t).map((t) => before.get(t.id) || { id: t.id, deleted: true }));
  changed({ data: true });
  return steps.length - 1;
}
/** The goals of a file that are still on the list, or with null those that were written in Ripen. */
const goalsIn = (file) => store.data.tasks.filter((t) => !t.deleted && isWeekly(t) && !t.away && (t.from || null) === (file || null));
/** Take goals away with their file. What was finished stays in the logbook. */
const dropGoals = (list) => { for (const t of list) if (t.done) store.upsertTask({ id: t.id, from: null, away: true }); else store.deleteTask(t.id); };
const commands = {
  start({ tagId, minutes, mode, taskId } = {}) {
    if (taskId) { commands.startTask(taskId); return; }
    const s = settings();
    const id = tagId ?? s.lastTagId;
    const tag = liveTags().find((t) => t.id === id) || liveTags().find((t) => !t.archived);
    const m = Math.min(180, Math.max(1, Number(minutes ?? s.lastMinutes) || 25));
    const how = mode ?? s.lastMode;
    Object.assign(s, { lastTagId: tag?.id ?? null, lastMode: how, ...(how === 'countdown' ? { lastMinutes: m } : {}) });
    engine.start({ tagId: tag?.id ?? null, minutes: m, mode: how });
  },
  /** Start a stopwatch for a task or a weekly goal. A session that is running ends first, and is kept as if the person had stopped it. */
  startTask(id) {
    const task = store.data.tasks.find((t) => t.id === id && !t.deleted);
    if (!task) throw new Error('That task is no longer there.');
    if (engine.s.phase === 'focus') engine.finish();
    // OPEN QUESTION: a session needs a tag, so this takes the tag of the task's last session, or else the one chosen on the home screen. Should a task have a tag of its own?
    const last = store.data.sessions.filter((s) => s.taskId === id && !s.deleted).sort((a, b) => b.start - a.start)[0];
    const tag = liveTags().find((t) => t.id === last?.tagId && !t.archived) || liveTags().find((t) => t.id === settings().lastTagId) || liveTags().find((t) => !t.archived);
    engine.start({ tagId: tag?.id ?? null, mode: 'stopwatch', taskId: id });
  },
  /** The answer to the hourly question. Whoever goes on gets back to the app they were in. */
  answerStill(yes) {
    const from = askedOver; askedOver = null;
    if (!engine.s.askedAt) return;
    engine.answer(yes);
    if (!yes || !from) return;
    if (desk) lower();
    if (from.app) returnTo(from.app);
  },
  pause: () => engine.pause(), resume: () => engine.resume(), giveUp: () => engine.giveUp(), finish: () => engine.finish(),
  /** Where the mouse is in the window. macOS doesn't tell a window behind another app that the mouse moves over it. */
  mouse() { if (!win || win.isDestroyed()) return null; const p = screen.getCursorScreenPoint(); const b = win.getContentBounds(); return { x: p.x - b.x, y: p.y - b.y }; },
  extend: () => engine.extend(), startBreak: () => engine.startBreak(), skipBreak: () => engine.skipBreak(),
  settings(patch) {
    const before = slotNow(); const told = settings().reminder;
    for (const [k, v] of Object.entries(patch)) if (KEYS.has(k)) settings()[k] = k === 'rotation' ? readRotation(v) : v;
    const now = slotNow();
    if (patch.theme) store.data.rotated = now?.since;
    else if (now && now.theme !== before?.theme) store.data.rotated = 0;
    if ('login' in patch) setLogin();
    updateFloat(); quietNow(); setHotkey();
    if ('linkMode' in patch || 'morning' in patch) { letLinksGo(); pages.error = null; }
    if ('morning' in patch) usedAt = patch.morning ? Date.now() : 0; // an old time from before it was off is not a rest
    if ('morningMinutes' in patch) settings().morningMinutes = Math.min(MAX_MORNING, Math.max(MIN_MORNING, Math.round(Number(patch.morningMinutes)) || 30));
    if (settings().desktop !== desk) swapMain();
    matchWallpaper();
    if (!told && settings().reminder) notify('Notifications are on', 'This is where Ripen tells you that a session or a break is over.'); // macOS asks for permission now, not at the end of a session
    changed({ data: patch.icloud || patch.calendarSync });
    rotate();
  },
  saveSession(s) {
    const focusSec = Math.round(Number(s.focusSec));
    if (!Number.isFinite(s.start) || !(s.end > s.start) || !(focusSec > 0)) throw new Error('That time is not valid.');
    if (s.end > Date.now() + 60000) throw new Error('A focus record cannot end in the future.');
    const old = store.data.sessions.find((x) => x.id === s.id && !x.deleted);
    store.upsertSession({ ...(old ? {} : { mode: 'manual', plannedSec: focusSec }), id: old?.id || randomUUID(), tagId: s.tagId, start: s.start, end: s.end, focusSec, status: s.status === 'abandoned' ? 'abandoned' : 'done', note: clean(s.note, 4000) });
    changed({ data: true });
  },
  note({ id, note }) {
    const old = store.data.sessions.find((x) => x.id === id && !x.deleted);
    if (old && old.note !== clean(note, 4000)) { store.upsertSession({ id, note: clean(note, 4000) }); changed({ data: true }); }
  },
  deleteSession(id) {
    const old = store.deleteSession(id);
    if (!old) return false;
    removed.set(id, old);
    // Without its session, the card that says it is finished has nothing to show.
    if (engine.s.phase === 'done' && engine.s.sessionId === id) engine.skipBreak();
    changed({ data: true });
    return true;
  },
  restoreSession(id) {
    if (!removed.has(id)) throw new Error('That session can no longer be brought back.');
    store.upsertSession(removed.get(id)); removed.delete(id);
    changed({ data: true });
  },
  /** Add a task or a goal, or change the text of one, its `week` or whether it is done. The first big goal also keeps the heading it was written `under`. See shared/tasks.js for the kinds. */
  saveTask({ id, text, done, goal, under, week }) {
    const old = store.data.tasks.find((x) => x.id === id && !x.deleted);
    if (id && !old) return; // deleted on another Mac in the meantime
    const words = text === undefined ? old?.text : clean(text, 500);
    if (!words) throw new Error('Write something first.');
    const own = id || randomUUID();
    store.upsertTask({ id: own, text: words, ...(goal && !id ? { goal: true } : {}), ...(isDay(week) ? { week } : {}), ...(done === undefined ? {} : { done: done ? Date.now() : null, away: false }) });
    if (goal && under && !store.data.tasks.some((x) => x.id === 'goals' && !x.deleted)) store.upsertTask({ id: 'goals', text: clean(under, 60), goal: true });
    changed({ data: true });
    return own;
  },
  nameGoals(name) {
    const text = clean(name, 60);
    if (text) store.upsertTask({ id: 'goals', text, goal: true });
    changed({ data: true });
  },
  /** Take finished tasks off the list, or put them back on it. The logbook keeps them either way. */
  putTasksAway({ ids, away = true }) {
    for (const t of store.data.tasks) if (ids.includes(t.id) && !t.deleted && t.done) store.upsertTask({ id: t.id, away });
    changed({ data: true });
  },
  deleteTasks(ids) {
    const gone = ids.map((id) => store.deleteTask(id)).filter(Boolean);
    for (const t of gone) removedTasks.set(t.id, t);
    if (gone.length) changed({ data: true });
    return gone.length;
  },
  restoreTasks(ids) {
    for (const id of ids) if (removedTasks.has(id)) { store.upsertTask(removedTasks.get(id)); removedTasks.delete(id); }
    changed({ data: true });
  },
  saveTemplate: () => save('Ripen weekly goals.json', template(Date.now(), settings().weekStart)),
  /** Read a goal file that the person chooses, and say what is in it. Nothing changes before `takeGoals`. */
  async openGoals(into) {
    picked = null;
    const file = await openFile(['json', 'csv', 'txt']);
    if (!file) return null;
    if (fs.statSync(file).size > 5e6) throw new Error('This file is too large to be a list of weekly goals.');
    picked = readGoals(fs.readFileSync(file, 'utf8'), path.basename(file, path.extname(file)));
    const { stay, gone } = compare(into ? goalsIn(into) : [], picked.goals);
    const weeks = picked.goals.map((g) => g.week).sort();
    return { name: picked.name, goals: picked.goals.length, skipped: picked.skipped, from: weeks[0], to: weeks.at(-1), stay: stay.length, gone: gone.length };
  },
  /** Add the goals that were read as a new file called `name`, or put them in the place of those of the file `into`. */
  takeGoals({ name, into }) {
    if (!picked) throw new Error('Choose the file again.');
    const { goals } = picked; const now = Date.now();
    if (into && !store.data.tasks.some((t) => t.id === into && t.file && !t.deleted)) throw new Error('That file is no longer there.');
    picked = null;
    return inOneStep(() => {
      const from = into || randomUUID();
      if (!into) store.upsertTask({ id: from, file: true, text: clean(name, 60) || 'Weekly goals' }, now);
      const { stay, add, gone } = compare(into ? goalsIn(into) : [], goals);
      dropGoals(gone);
      const at = new Map(goals.map((g, i) => [g, now + i])); // the order in the file
      for (const [g, t] of stay) store.upsertTask({ id: t.id, text: g.text, week: g.week, created: at.get(g), done: t.done || g.done });
      for (const g of add) store.upsertTask({ id: randomUUID(), text: g.text, week: g.week, from, created: at.get(g), done: g.done, ...(g.minutes ? { extraSec: Math.round(g.minutes * 60) } : {}) }, now);
    });
  },
  exportGoals(file) {
    const name = store.data.tasks.find((t) => t.id === file && !t.deleted)?.text || 'My weekly goals';
    const sum = timeSpent(store.data.sessions, engine.s, engine.elapsedMs() / 1000);
    return save(`${name.replace(/[/:\\]/g, '-')}.json`, writeGoals(name, goalsIn(file), (t) => sum(t) / 60, settings().weekStart));
  },
  deleteGoals: (file) => inOneStep(() => { dropGoals(goalsIn(file)); if (file) store.deleteTask(file); }),
  undoStep(n) {
    for (const t of steps[n] || []) { store.deleteTask(t.id); if (!t.deleted) store.upsertTask(t); }
    steps[n] = null;
    changed({ data: true });
  },
  /** Add skills to the tree or change some of them, all in one step (see shared/skills.js). */
  saveSkills(list) {
    const now = Date.now();
    for (const s of list) {
      const old = store.data.skills.find((x) => x.id === s.id && !x.deleted);
      const part = skillPart(s);
      if (!old && !part.name) continue; // deleted on another Mac in the meantime
      if (part.state && part.state !== (old?.state || 'todo')) part.at = now;
      store.upsertSkill({ id: String(s.id), ...part }, now);
    }
    changed({ data: true });
  },
  deleteSkills(ids) {
    const gone = ids.map((id) => store.deleteSkill(id)).filter(Boolean);
    for (const s of gone) removedSkills.set(s.id, s);
    if (gone.length) changed({ data: true });
    return gone.length;
  },
  restoreSkills(ids) {
    for (const id of ids) if (removedSkills.has(id)) { store.upsertSkill(removedSkills.get(id)); removedSkills.delete(id); }
    changed({ data: true });
  },
  saveTag(t) {
    const name = clean(t.name, 40);
    if (!name) throw new Error('Give the tag a name.');
    if (liveTags().some((x) => x.id !== t.id && x.name.toLowerCase() === name.toLowerCase())) throw new Error('You already have a tag with that name.');
    const tag = store.upsertTag({
      id: t.id || randomUUID(), name, color: /^#[0-9a-f]{6}$/i.test(t.color) ? t.color : TAG_COLORS[0],
      minutes: Math.min(180, Math.max(5, Math.round(t.minutes) || 25)), archived: !!t.archived,
    });
    if (tag.id === settings().lastTagId) settings().lastMinutes = tag.minutes;
    changed({ data: true });
    return tag.id;
  },
  /** Choose the tag to focus on. Its own time comes with it. */
  pickTag(id) {
    const tag = liveTags().find((t) => t.id === id);
    if (tag) commands.settings({ lastTagId: id, lastMinutes: tag.minutes || 25, focusTimeSet: true });
  },
  /** Set the time for the chosen tag. */
  setMinutes(n) {
    const m = Math.min(180, Math.max(5, Math.round(n) || 25));
    if (liveTags().some((t) => t.id === settings().lastTagId)) store.upsertTag({ id: settings().lastTagId, minutes: m });
    Object.assign(settings(), { lastMinutes: m, lastMode: 'countdown', focusTimeSet: true });
    changed({ data: true });
  },
  /** How good the focus on one tag was that day, from 1 to 10. Without a score, the rating is taken away. */
  rate({ day, tagId, score }) {
    if (!isDay(day) || day > dayKey(Date.now())) throw new Error('That day cannot be rated yet.');
    if (score !== null && !isScore(score)) throw new Error('A rating goes from 1 to 10.');
    const id = ratingId(day, tagId);
    store.saveRating(score === null ? { id, deleted: true } : { id, day, tagId, score });
    changed({ data: true });
  },
  /** Why the day was good or not. */
  dayNote({ day, note }) {
    if (!isDay(day)) throw new Error('That is not a day.');
    const text = clean(note, 4000);
    store.saveRating(text ? { id: day, day, note: text } : { id: day, deleted: true });
    changed({ data: true });
  },
  /** Add a habit, or change its name or color. */
  saveHabit({ id, name, color }) {
    const old = store.data.habits.find((r) => r.id === id && !r.deleted);
    if (id && !old) return; // deleted on another Mac in the meantime
    const text = clean(name, HABIT_NAME);
    if (!text) throw new Error('Give the habit a name.');
    if (store.data.habits.some((r) => !r.deleted && r.name && r.id !== id && r.name.toLowerCase() === text.toLowerCase())) throw new Error('You already have a habit with that name.');
    store.saveHabit({ created: Date.now(), ...old, id: id || randomUUID(), name: text, color: /^#[0-9a-f]{6}$/i.test(color) ? color : old?.color || TAG_COLORS[0] });
    changed({ data: true });
  },
  /** Say whether a habit was kept on a day. */
  markHabit({ habit, day, kept }) {
    if (!isDay(day) || day > dayKey(Date.now())) throw new Error('That day hasn’t come yet.');
    if (!store.data.habits.some((r) => r.id === habit && !r.deleted)) return; // deleted on another Mac in the meantime
    const id = markId(day, habit);
    store.saveHabit(kept ? { id, day, habit } : { id, deleted: true });
    changed({ data: true });
  },
  /** Its days stay in the list, so Undo brings it back whole. */
  deleteHabit(id) {
    const old = store.data.habits.find((r) => r.id === id && !r.deleted);
    if (!old) return false;
    removedHabits.set(id, old);
    store.saveHabit({ id, deleted: true });
    changed({ data: true });
    return true;
  },
  restoreHabit(id) {
    if (removedHabits.has(id)) { store.saveHabit(removedHabits.get(id)); removedHabits.delete(id); }
    changed({ data: true });
  },
  deleteTag(id) { store.deleteTag(id); changed({ data: true }); },
  orderTags(ids) { ids.forEach((id, order) => { if (liveTags().some((t) => t.id === id && t.order !== order)) store.upsertTag({ id, order }); }); changed({ data: true }); },
  /** The weekly recap, as a PNG that the page drew. */
  savePicture: ({ name, data }) => save(path.basename(clean(name, 80)), png(data)),
  copyPicture: ({ data }) => clipboard.write([new electron.ClipboardItem({ 'image/png': new Blob([png(data)], { type: 'image/png' }) })]),
  sharePicture({ name, data }) {
    const file = path.join(app.getPath('temp'), path.basename(clean(name, 80)));
    fs.writeFileSync(file, png(data));
    new electron.ShareMenu({ filePaths: [file] }).popup(win ? { window: win } : {});
  },
  exportCSV: () => save(`Ripen ${stamp()}.csv`, writeSessions(store.data.sessions.filter((s) => !s.deleted), tagName, (id) => store.data.tasks.find((t) => t.id === id)?.text)),
  backup: () => save(`Ripen backup ${stamp()}.json`, JSON.stringify({ version: 1, tags: store.data.tags, sessions: store.data.sessions, ratings: store.data.ratings, tasks: store.data.tasks, skills: store.data.skills, habits: store.data.habits }, null, 1)),
  async restore() {
    const text = await pickFile(['json']);
    if (text === null) return null;
    let d; try { d = JSON.parse(text); } catch { /* checked next */ }
    if (!isData(d)) throw new Error('This is not a Ripen backup.');
    const before = store.data.sessions.length;
    store.merge(d); changed({ data: true });
    return { added: store.data.sessions.length - before };
  },
  async importCSV() {
    const text = await pickFile(['csv', 'tsv', 'txt']);
    if (text === null) return null;
    const { sessions, skipped } = readSessions(text);
    const known = new Set(store.data.sessions.filter((s) => !s.deleted).map((s) => Math.floor(s.start / 1000)));
    let added = 0;
    for (const { tag, ...s } of sessions) {
      if (known.has(Math.floor(s.start / 1000))) continue;
      const name = clean(tag, 40);
      let t = liveTags().find((x) => x.name.toLowerCase() === name.toLowerCase());
      if (!t) t = store.upsertTag({ id: randomUUID(), name, color: TAG_COLORS[store.data.tags.length % TAG_COLORS.length] });
      store.upsertSession({ ...s, note: clean(s.note, 4000), id: randomUUID(), tagId: t.id, mode: 'manual', plannedSec: s.focusSec });
      known.add(Math.floor(s.start / 1000)); added += 1;
    }
    changed({ data: true });
    return { added, skipped, duplicates: sessions.length - added };
  },
  /** The recording for a background noise. */
  noise(name) {
    if (name === 'off' || !NOISES.some(([id]) => id === name)) throw new Error('There is no such noise.');
    return fs.promises.readFile(path.join(here, '../sounds', `${name}.ogg`));
  },
  theme: () => currentTheme(),
  themes() { readThemes(); return { themes, problems: themeProblems }; },
  async openThemes() {
    fs.mkdirSync(themeDir(), { recursive: true });
    fs.copyFileSync(path.join(here, '../themes/README.md'), path.join(themeDir(), 'How to make a theme.md'));
    const failed = await shell.openPath(themeDir());
    if (failed) throw new Error(failed);
  },
  /** Make an editable copy, so a new theme starts from something that works. */
  async copyTheme(id) {
    const t = themes.find((x) => x.id === id) || currentTheme();
    const from = t.builtIn ? path.join(here, '../themes', t.id) : path.join(themeDir(), t.id.slice(3));
    let name = `My ${t.name}`; let n = 2;
    while (fs.existsSync(path.join(themeDir(), name))) name = `My ${t.name} ${n++}`;
    const to = path.join(themeDir(), name);
    fs.mkdirSync(to, { recursive: true });
    for (const f of fs.readdirSync(from)) fs.writeFileSync(path.join(to, f), fs.readFileSync(path.join(from, f)));
    const file = path.join(to, 'theme.json');
    fs.writeFileSync(file, `${JSON.stringify({ ...JSON.parse(fs.readFileSync(file, 'utf8')), name }, null, 2)}\n`);
    readThemes();
    shell.showItemInFolder(file);
    return `my:${name}`;
  },
  /** Put the person's own picture where the theme's picture was. */
  async choosePicture() {
    const { id } = currentTheme();
    const file = await openFile(['png', 'jpg', 'jpeg']);
    if (!file) return false;
    let im = nativeImage.createFromPath(file);
    if (im.isEmpty()) throw new Error('That picture could not be opened. Use a PNG or JPG file.');
    let { width, height } = im.getSize();
    const f = 2200 / Math.max(width, height);
    if (f < 1) { im = im.resize({ width: Math.round(width * f), height: Math.round(height * f), quality: 'best' }); ({ width, height } = im.getSize()); }
    // A cut-out keeps its clear background. Anything else is laid into the paper like ink.
    const pixels = im.toBitmap();
    let clear = 0; let looked = 0;
    for (let i = 3; i < pixels.length; i += 4 * 97) { looked += 1; if (pixels[i] < 200) clear += 1; }
    const cutOut = clear / looked > 0.02;
    commands.originalPicture();
    fs.mkdirSync(pictureDir(), { recursive: true });
    const type = cutOut ? 'png' : 'jpg';
    fs.writeFileSync(pictureFile(pictureDir(), id, type), cutOut ? im.toPNG() : im.toJPEG(90));
    fs.writeFileSync(pictureFile(pictureDir(), id, 'json'), JSON.stringify({ type, size: width / height > 0.8 ? '46% auto' : 'auto 84%', position: 'right bottom', blend: cutOut || currentTheme().mode !== 'light' ? undefined : 'multiply' }));
    readThemes();
    return true;
  },
  originalPicture() {
    for (const type of ['png', 'jpg', 'json']) fs.rmSync(pictureFile(pictureDir(), currentTheme().id, type), { force: true });
    readThemes();
  },
  /** The tour was taken or turned down. */
  welcomed() { delete store.data.welcome; changed(); },
  apps: () => installedApps(),
  /** What the person said about the page: go `back` to work without it, `keep` it for this session, `always` leave it open, or `later`. */
  async answerLink(how) {
    const it = asking;
    if (!it) return;
    asking = null;
    left = { key: it.key, url: it.url, at: Date.now() };
    if (it.card.until) { // blocked: there is nothing to answer, only a way back
      changed();
      if (how === 'later' || Date.now() - it.at > 60000) return;
      if (desk) lower();
      returnTo(it.app);
      return;
    }
    if (how === 'keep' || how === 'always') keptNow().add(it.key);
    if (how === 'always') settings().linkAllow = [...new Set([...settings().linkAllow, it.key])];
    changed();
    if (how === 'later') return;
    if (how === 'back') cannotClose = await shutPage(it.app, it.url, it.key) === 'open';
    if (desk) lower();
    returnTo(it.app);
  },
  /** Read the page that is open in each browser now and say what would happen to it. This also brings up macOS's question. */
  async tryLinks() {
    const have = installedApps();
    const st = { ...settings(), ...(settings().linkMode === 'off' ? { linkMode: 'some' } : {}) };
    const out = [];
    for (const name of browserApps) {
      const file = have.find((a) => path.basename(a.path) === name)?.path || (!isMac && name === 'Dia.app' ? '/Applications/Dia.app' : null);
      const said = file && await pages.peek(file);
      if (!said) continue;
      if (said.page) pages.error = null;
      const video = said.page && videoOf(said.page.url);
      if (video) Object.assign(said.page, await pages.about(file, video));
      const found = said.page && judge(said.page, st, new Set(), { read: readTitle });
      const topic = topicOf(found?.topic);
      out.push({ browser: path.basename(name, '.app'), error: said.page ? null : explain(said, file) || `${path.basename(name, '.app')} has no page open that Ripen can see (${said.code}).`, title: topic?.hide ? null : said.page?.title, asks: !!found, by: found?.by, topic: topic?.name, word: topic?.hide ? null : found?.word, what: found?.what, category: said.page?.category, channel: topic?.hide ? null : said.page?.channel, why: said.page?.why });
    }
    for (const a of have) if (isSilent(a.path)) out.push({ browser: path.basename(a.path, '.app'), error: explain({ error: 'silent' }, a.path) });
    return out;
  },
  /** What the person's Google calendars hold between two moments. Newer plans follow by themselves. */
  plans({ from, to }) { google.refresh().catch(() => {}); return google.between(from, to); },
  addGoogle: (address) => google.add(address),
  editGoogle: (patch) => google.edit(patch),
  removeGoogle: (id) => google.remove(id),
  refreshGoogle: () => google.refresh(true),
  /** Google Calendar in the browser: its settings, or a day. */
  openGoogle(day) {
    const d = Number.isFinite(day) ? new Date(day) : null;
    return shell.openExternal(`${GOOGLE}/calendar/r/${d ? `day/${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}` : 'settings'}`);
  },
  syncNow, addQuietShortcut,
  show: showMain, back: lower, toggleMain,
  /** The theme or light and dark have changed: a plain wallpaper in the new color, until there is a picture. macOS chooses black or white for the menu bar text by the wallpaper. */
  tint({ key, rgb }) {
    if (!wallpaper.on) return;
    const [r, g, b] = rgb.map((v) => Math.min(255, Math.max(0, Math.round(v)))); const size = { width: 320, height: 200 };
    const image = nativeImage.createFromBitmap(Buffer.alloc(size.width * size.height * 4, Buffer.from([b, g, r, 255])), size);
    wallpaper.picture(image.toJPEG(95), String(key)).catch((e) => tell({ wallpaper: { error: e.message } }));
  },
  /** The home page is at rest, without its clock and buttons: take the picture for the wallpaper. */
  async still(key) {
    if (!wallpaper.on || !win) return;
    const image = await win.webContents.capturePage();
    if (!image.isEmpty()) setTimeout(() => wallpaper.picture(image.toJPEG(95), String(key)).catch((e) => tell({ wallpaper: { error: e.message } })));
  },
};

ipcMain.handle('get', () => snapshot());
ipcMain.handle('cmd', async (_e, name, arg) => {
  if (!Object.hasOwn(commands, name)) return { error: 'Unknown command' };
  try { return { value: await commands[name](arg) }; } catch (e) { return { error: e.message }; }
});

app.on('second-instance', showMain);
app.on('activate', showMain);
app.on('did-become-active', cameForward);
app.on('will-quit', () => { globalShortcut.unregisterAll(); pages.stop(); restNow(); wallpaper?.quit(); });
let calmed = false;
app.on('before-quit', (e) => {
  quitting = true;
  if (store?.data.tryingDesk) tryingDesk(false);
  if (calmed || !quiet?.on) return;
  e.preventDefault(); // turn Do Not Disturb off first
  calmed = true;
  Promise.race([quiet.want(false), new Promise((done) => { setTimeout(done, 5000); })]).then(() => app.quit());
});
app.on('window-all-closed', () => { if (!isMac) app.quit(); });
app.whenReady().then(() => {
  store = new Store(app.getPath('userData'));
  if (store.data.tryingDesk) { settings().desktop = false; tryingDesk(false); }
  readThemes();
  google = new Google(app.getPath('userData'), { get: readGoogle, changed: () => send('state', snapshot()) });
  quiet = new Quiet({ call: shortcuts, on: store.data.quiet, keep: (on) => { store.data.quiet = on; store.save(); }, changed: () => send('state', snapshot()) });
  engine = new Engine({
    newId: randomUUID, getSettings: settings, saved: store.data.engine,
    onSave(s) {
      const live = store.data.sessions.filter((x) => !x.deleted);
      // Decided once. Keep Going saves the same session again, and that keeps what it has.
      if (!live.some((x) => x.id === s.id) && isFind(s, live)) s.rare = true;
      store.upsertSession(s); queueSync();
    },
    onDrop({ taskId, sec }) {
      const task = store.data.tasks.find((t) => t.id === taskId && !t.deleted);
      if (task) store.upsertTask({ id: taskId, extraSec: (task.extraSec || 0) + sec });
    },
    onEvent: onEngine,
  });
  setHotkey(); rotate(); evening();
  if (settings().login) try { setLogin(); } catch (e) { console.error(e); }
  wallpaper = new Wallpaper(path.join(app.getPath('userData'), 'Wallpaper'), { free: () => desk && !covered && !!win?.isVisible(), tell: (now) => { if (win || quitting) tell({ wallpaper: now }); } });
  appMenu(); createTray(); createMain(); updateFloat();
  matchWallpaper(); wallpaperSoon(true);
  systemPreferences.subscribeWorkspaceNotification?.('NSWorkspaceActiveSpaceDidChangeNotification', () => { if (desk) spaces.moved(); wallpaperSoon(true); });
  if (canQuiet) quiet.look().then(quietNow);
  for (const e of ['display-metrics-changed', 'display-added', 'display-removed']) screen.on(e, refit);
  engine.tick();
  schedule();
  setInterval(watchApps, 2000);
  systemPreferences.subscribeWorkspaceNotification?.('NSWorkspaceDidActivateApplicationNotification', () => { if (desk) spaces.other(); watchApps(true); });
  setInterval(driveSync, 5 * 60000);
  powerMonitor.on('resume', () => { engine.tick(); schedule(); rotate(); evening(); send('state', snapshot()); });
  powerMonitor.on('suspend', () => { away = true; restNow(); });
  powerMonitor.on('resume', () => { away = false; });
  powerMonitor.on('lock-screen', () => { away = true; restNow(); see(false); });
  powerMonitor.on('unlock-screen', () => { away = false; see(!!win?.isVisible()); rotate(); evening(); });
  queueSync();
});
