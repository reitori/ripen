// Everything that talks to macOS outside Electron. Each function is a no-op
// or a clear error on other systems.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { isData, mergeById, writeAtomic } from './store.js';

const run = (cmd, args, timeout = 30000) => new Promise((resolve, reject) => {
  execFile(cmd, args, { timeout }, (err, stdout, stderr) => (err ? reject(new Error((stderr || err.message).trim())) : resolve(stdout.trim())));
});

/** Where macOS keeps one of its own tools. A test can bring stand-ins. */
export const tool = (name) => (process.env.RIPEN_TOOLS ? path.join(process.env.RIPEN_TOOLS, name) : `/usr/bin/${name}`);

// ---- iCloud Drive -------------------------------------------------------
const DRIVE = path.join(os.homedir(), 'Library/Mobile Documents/com~apple~CloudDocs');

/** Merge with the copy in iCloud Drive, then write the result back. */
export function syncDrive(store, drive = DRIVE) {
  if (!fs.existsSync(drive)) throw new Error('iCloud Drive is not turned on for this Mac.');
  const file = path.join(drive, 'Ripen', 'ripen-data.json');
  let remote = { tags: [], sessions: [] };
  let before = null;
  if (fs.existsSync(file)) {
    before = fs.readFileSync(file, 'utf8');
    let parsed;
    try { parsed = JSON.parse(before); } catch { /* handled below */ }
    // Never replace a file we could not understand.
    if (!isData(parsed)) throw new Error('The copy in iCloud Drive could not be read, so it was left alone.');
    remote = parsed;
  } else if (fs.existsSync(path.join(drive, 'Ripen', '.ripen-data.json.icloud'))) {
    throw new Error('iCloud is still downloading your data. Try again in a minute.');
  }
  const all = () => JSON.stringify([store.data.sessions, store.data.tags, store.data.ratings, store.data.tasks, store.data.skills, store.data.habits]);
  const mine = all();
  store.data.sessions = mergeById(store.data.sessions, remote.sessions);
  store.data.tags = mergeById(store.data.tags, remote.tags);
  store.data.ratings = mergeById(store.data.ratings, remote.ratings || []);
  store.data.tasks = mergeById(store.data.tasks, remote.tasks || []);
  store.data.skills = mergeById(store.data.skills, remote.skills || []);
  store.data.habits = mergeById(store.data.habits, remote.habits || []);
  const out = JSON.stringify({ version: 1, tags: store.data.tags, sessions: store.data.sessions, ratings: store.data.ratings, tasks: store.data.tasks, skills: store.data.skills, habits: store.data.habits });
  if (out !== before) writeAtomic(file, out);
  return mine !== all();
}

// ---- Apple Calendar -----------------------------------------------------
const CALENDAR_SCRIPT = `
function run(argv) {
  const job = JSON.parse(argv[0]);
  const app = Application('Calendar');
  let found = app.calendars.whose({ name: job.calendar });
  if (!found.length) {
    app.calendars.push(app.Calendar({ name: job.calendar }));
    delay(1);
    found = app.calendars.whose({ name: job.calendar });
  }
  const cal = found[0];
  const done = {};
  for (const uid of job.remove) {
    const old = cal.events.whose({ uid: uid });
    if (old.length) app.delete(old[0]);
  }
  for (const e of job.add) {
    const ev = app.Event({ summary: e.title, startDate: new Date(e.start), endDate: new Date(e.end), description: e.note });
    cal.events.push(ev);
    done[e.id] = ev.uid();
  }
  return JSON.stringify(done);
}`;

export const calendarKey = (s, title) => [s.start, s.end, title, s.note || ''].join('|');

export async function syncCalendar(store, tagName) {
  if (process.platform !== 'darwin') throw new Error('Calendar sync works on a Mac only.');
  const map = store.data.calendarMap;
  const live = new Map(store.data.sessions.filter((s) => !s.deleted && s.status === 'done').map((s) => [s.id, s]));
  const remove = [];
  for (const [id, was] of Object.entries(map)) {
    const s = live.get(id);
    if (!s || was.key !== calendarKey(s, tagName(s.tagId))) remove.push([id, was.uid]);
  }
  const gone = new Set(remove.map(([id]) => id));
  const add = [...live.values()].filter((s) => !map[s.id] || gone.has(s.id));
  const jobs = Math.max(Math.ceil(add.length / 40), remove.length ? 1 : 0);
  for (let i = 0; i < jobs; i += 1) {
    const part = add.slice(i * 40, i * 40 + 40);
    const job = {
      calendar: store.data.settings.calendarName, remove: i ? [] : remove.map(([, uid]) => uid),
      add: part.map((s) => ({ id: s.id, title: tagName(s.tagId), start: s.start, end: s.end, note: s.note || '' })),
    };
    const out = JSON.parse(await run('/usr/bin/osascript', ['-l', 'JavaScript', '-e', CALENDAR_SCRIPT, JSON.stringify(job)], 120000));
    if (!i) for (const id of gone) delete map[id];
    for (const s of part) if (out[s.id]) map[s.id] = { uid: out[s.id], key: calendarKey(s, tagName(s.tagId)) };
    store.save();
  }
}

// ---- Apps that distract -------------------------------------------------
export function installedApps() {
  const dirs = ['/Applications', '/Applications/Utilities', '/System/Applications', path.join(os.homedir(), 'Applications')];
  const out = new Map();
  for (const dir of dirs) {
    let names = [];
    try { names = fs.readdirSync(dir); } catch { continue; }
    for (const n of names) if (n.endsWith('.app')) out.set(path.join(dir, n), n.slice(0, -4));
  }
  return [...out].map(([p, name]) => ({ path: p, name })).sort((a, b) => a.name.localeCompare(b.name));
}

export async function frontApp() {
  const asn = await run(tool('lsappinfo'), ['front'], 3000);
  const info = await run(tool('lsappinfo'), ['info', '-only', 'bundlepath', asn], 3000);
  return info.match(/=\s*"(.+)"/)?.[1] || null;
}

/** Give the keyboard back to an app that is running. */
export const returnTo = (appPath) => run(tool('open'), ['-a', appPath], 5000).catch(() => {});

/**
 * Open Ripen when the person logs in. macOS has a list for this, but only takes
 * apps that Apple has checked. A file for launchd does the same for any app.
 */
export function openAtLogin(on, appPath, dir = path.join(os.homedir(), 'Library/LaunchAgents')) {
  const file = path.join(dir, 'local.ripen.login.plist');
  if (!on) { fs.rmSync(file, { force: true }); return; }
  if (appPath.includes('/AppTranslocation/')) throw new Error('Move Ripen to your Applications folder first, then turn this on.');
  const safe = appPath.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  writeAtomic(file, `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key><string>local.ripen.login</string>
<key>AssociatedBundleIdentifiers</key><string>local.ripen.app</string>
<key>ProgramArguments</key><array><string>/usr/bin/open</string><string>${safe}</string></array>
<key>RunAtLoad</key><true/>
</dict></plist>
`);
}

/** macOS reports system apps under more than one path, so compare by name. */
export function isBlocked(appPath, { blockMode, blockList, allowList }) {
  if (!appPath || blockMode === 'off') return false;
  const name = path.basename(appPath);
  if (['Finder.app', 'loginwindow.app', 'Ripen.app', 'System Settings.app', 'NotificationCenter.app', 'ControlCenter.app', 'Dock.app', 'Spotlight.app'].includes(name)) return false;
  const has = (list) => list.some((p) => path.basename(p) === name);
  return blockMode === 'block' ? has(blockList) : !has(allowList);
}

// ---- Shortcuts ----------------------------------------------------------
/** Run macOS's `shortcuts` tool, with the given text as its input. */
export const shortcuts = (args, input = '') => new Promise((resolve, reject) => {
  const child = execFile(process.env.RIPEN_SHORTCUTS || '/usr/bin/shortcuts', args, { timeout: 20000 }, (err, stdout, stderr) => (err
    ? reject(new Error(err.code === 'ENOENT' ? 'This needs macOS 12 or later.' : (stderr || err.message).trim())) : resolve(stdout)));
  child.stdin.on('error', () => {}); // it may finish without reading
  child.stdin.end(input);
});

export const fallbackNotice = (title, body) => run('/usr/bin/osascript', ['-e', 'on run argv', '-e', 'display notification (item 2 of argv) with title (item 1 of argv)', '-e', 'end run', title, body]).catch(() => {});
