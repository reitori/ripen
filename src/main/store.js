import fs from 'node:fs';
import path from 'node:path';
import { isDay, isScore } from '../shared/ratings.js';
import { ALL_TOPICS } from '../shared/links.js';
import { isSkill } from '../shared/skills.js';
import { isHabit } from '../shared/habits.js';
import { isMark } from '../shared/marks.js';

export const DEFAULT_SETTINGS = {
  theme: 'regular', appearance: 'dark', rotate: false, rotation: [], weekStart: 0, hour24: false, cycle: 4, shortBreak: 5, longBreak: 20,
  reminder: true, reminderSound: 'theme', alarmVolume: 0.5, mute: false, alarm: false,
  monthTomatoes: true, showAbandoned: true,
  noise: 'off', noiseVolume: 0.5,
  floatingTimer: false, tagSearch: false,
  blockMode: 'off', blockList: [], allowList: [],
  linkMode: 'off', linkTopics: ALL_TOPICS, linkBlock: [], linkAllow: [], linkBrowsers: {}, morning: false, morningMinutes: 30,
  desktop: false, wallpaper: true, hotkey: process.platform === 'win32' ? 'Control+Alt+Shift+R' : 'Control+Alt+Command+R', quiet: true, quietAsked: false,
  icloud: false, calendarSync: false, calendarName: 'Ripen',
  lastTagId: 'deep-work', lastMinutes: 25, lastMode: 'countdown',
  calendarView: 'week', calendarMain: 'focus', calendarOver: true, summaryView: 'W', chartOff: [], focusTimeSet: false, recapSeen: 0,
  habitView: 'calendar', rateReminder: true, rateAt: 21 * 60, login: false,
};

export const DEFAULT_TAGS = [
  ['deep-work', 'Deep Work', '#249FA3'], ['reading', 'Reading', '#CA6C27'],
  ['design', 'Design', '#BE962A'], ['online-course', 'Course', '#CE4460'],
  ['report-writing', 'Writing', '#A0A41C'], ['meditation', 'Meditation', '#259672'],
  ['housework', 'Chores', '#62A32C'], ['workout', 'Workout', '#A8202B'],
  ['music', 'Music', '#B057AB'],
].map(([id, name, color], i) => ({ id, name, color, minutes: 25, archived: false, order: i, updatedAt: 0 }));

const fresh = () => ({
  version: 5, settings: { ...DEFAULT_SETTINGS }, tags: structuredClone(DEFAULT_TAGS),
  sessions: [], engine: null, calendarMap: {},
  ratings: [], tasks: [], skills: [], habits: [], marks: [],
});

/** Version 2 calls Online Course just Course and adds Workout, version 3 adds Music, and version 4 makes Workout dark red. Tags that the person has changed or deleted stay that way. */
function newerTags(tags, version, now = Date.now()) {
  const taken = (name) => tags.some((t) => !t.deleted && t.name.toLowerCase() === name.toLowerCase());
  const list = tags.map((t) => (version < 2 && t.id === 'online-course' && !t.deleted && t.name === 'Online Course' && !taken('Course') ? { ...t, name: 'Course', updatedAt: now } : t));
  if (version < 4) for (const [i, t] of list.entries()) if (!t.deleted && /^work ?out$/i.test(t.name) && t.color === '#4684D4') list[i] = { ...t, color: '#A8202B', updatedAt: now };
  for (const [since, id] of [[2, 'workout'], [3, 'music']]) {
    const extra = DEFAULT_TAGS.find((t) => t.id === id);
    if (version >= since || taken(extra.name) || list.some((t) => t.id === id)) continue;
    list.push({ ...extra, order: Math.max(-1, ...list.map((t) => t.order ?? 0)) + 1, updatedAt: now });
  }
  return list;
}

const isId = (r) => !!r && typeof r.id === 'string';
/** Everything that is backed up and shared over iCloud Drive: lists of records that are merged by id, each with the check that a record has to pass. A new list needs a line here and in `fresh`. */
const LISTS = {
  tags: (t) => isId(t) && typeof t.name === 'string',
  sessions: (s) => isId(s) && (s.deleted || (Number.isFinite(s.start) && Number.isFinite(s.end) && Number.isFinite(s.focusSec))),
  ratings: (r) => isId(r) && (r.deleted || (isDay(r.day) && (typeof r.note === 'string' || isScore(r.score)))),
  tasks: (t) => isId(t) && (t.deleted || typeof t.text === 'string'),
  skills: isSkill,
  habits: isHabit,
  marks: isMark,
};
const LATER = ['ratings', 'tasks', 'skills', 'habits', 'marks']; // files from older versions don't have these

export function isData(d) {
  return !!d && typeof d === 'object'
    && Object.entries(LISTS).every(([name, fits]) => (d[name] === undefined && LATER.includes(name)) || (Array.isArray(d[name]) && d[name].every(fits)));
}

/** Combine two lists by id. The most recently changed copy wins, and of two from the same moment every Mac picks the same. */
export function mergeById(a, b) {
  const out = new Map(a.map((x) => [x.id, x]));
  for (const x of b) {
    const mine = out.get(x.id);
    const newer = mine && (x.updatedAt || 0) - (mine.updatedAt || 0);
    if (!mine || newer > 0 || (newer === 0 && JSON.stringify(x) > JSON.stringify(mine))) out.set(x.id, x);
  }
  return [...out.values()];
}

export function writeAtomic(file, text, mode) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, text, { mode });
  fs.renameSync(tmp, file);
}

/** The newest change wins, even if the clock of the Mac that made the last one was ahead. */
const later = (old, now) => Math.max(now, (old?.updatedAt || 0) + 1);

export class Store {
  constructor(dir) {
    this.file = path.join(dir, 'ripen-data.json');
    const isNew = ![this.file, `${this.file}.bak`].some((f) => fs.existsSync(f));
    this.data = this.load();
    if (isNew) this.data.welcome = true; // offers the tour
    this.changes = 0; // goes up with each change to the lists
  }

  load() {
    for (const f of [this.file, `${this.file}.bak`]) {
      let text;
      try { text = fs.readFileSync(f, 'utf8'); } catch { continue; }
      try {
        const d = JSON.parse(text);
        if (!isData(d)) throw new Error('unexpected shape');
        const settings = { ...DEFAULT_SETTINGS, ...d.settings };
        if (settings.trail === true) settings.theme = 'field-traveler';
        delete settings.trail;
        if (settings.reminderSound === 'bell') settings.reminderSound = 'theme'; // each theme brings its own since 1.1
        if (settings.reminderSound === 'none') Object.assign(settings, { reminderSound: 'theme', mute: true }); // until 1.11 silence was one of the sounds
        // The first shortcut was too easy to press in other apps. Whoever picks it now gets it as 'Alt+Control+R'.
        if (settings.hotkey === 'Control+Alt+R') settings.hotkey = DEFAULT_SETTINGS.hotkey;
        if (process.platform === 'win32' && /Command/.test(settings.hotkey)) settings.hotkey = DEFAULT_SETTINGS.hotkey; // a file from a Mac
        // Version 5 has two more topics to ask about. Whoever turned others off keeps those off.
        if ((d.version || 1) < 5 && d.settings?.linkTopics) settings.linkTopics = [...new Set([...d.settings.linkTopics, 'news', 'videos'])];
        return { ...fresh(), ...d, settings, version: 5, tags: newerTags(d.tags, d.version || 1) };
      } catch {
        try { fs.copyFileSync(f, `${f}.unreadable-${Date.now()}`); } catch { /* keep going */ }
      }
    }
    return fresh();
  }

  save() {
    // Keep yesterday's file as a fallback rather than the one from a second ago.
    try {
      const bak = `${this.file}.bak`;
      const age = fs.existsSync(bak) ? Date.now() - fs.statSync(bak).mtimeMs : Infinity;
      if (age > 864e5 && fs.existsSync(this.file)) {
        fs.copyFileSync(this.file, bak);
        fs.utimesSync(bak, new Date(), new Date());
      }
    } catch { /* a missing backup must not stop the save */ }
    writeAtomic(this.file, JSON.stringify(this.data));
  }

  /** Put a record into one of the lists. With `first`, what a new one starts with, the rest of an old one stays. Without it, the record takes its place. */
  put(name, r, now = Date.now(), first = null) {
    const list = this.data[name];
    const i = list.findIndex((x) => x.id === r.id);
    const old = list[i];
    const next = { ...first, ...(first && !old?.deleted ? old : {}), ...r, updatedAt: later(old, now) };
    if (i >= 0) list[i] = next; else list.push(next);
    this.changes += 1;
    return next;
  }

  /** Take in a record that was made elsewhere, with its own time, if it is newer than the one here. Returns whether it was. */
  takeIn(name, r) {
    if (!LISTS[name](r) || this.data[name].some((x) => x.id === r.id && (x.updatedAt || 0) >= r.updatedAt)) return false;
    this.data[name] = mergeById(this.data[name], [r]);
    this.changes += 1;
    return true;
  }

  /** Leave a mark, so another Mac or an older copy cannot bring it back. Returns what was there. */
  drop(name, id, now = Date.now()) {
    const i = this.data[name].findIndex((x) => x.id === id && !x.deleted);
    if (i < 0) return null;
    const old = this.data[name][i];
    this.data[name][i] = { id, deleted: true, updatedAt: later(old, now) };
    this.changes += 1;
    return old;
  }

  upsertSession(s, now = Date.now()) { return this.put('sessions', s, now, { note: '' }); }
  deleteSession(id, now = Date.now()) { return this.drop('sessions', id, now); }

  upsertTag(t, now = Date.now()) { return this.put('tags', t, now, { color: '#249FA3', minutes: 25, archived: false, order: this.data.tags.length }); }
  /** Its name and color stay for the sessions that have it. */
  deleteTag(id, now = Date.now()) {
    const old = this.data.tags.find((t) => t.id === id && !t.deleted);
    if (old) this.put('tags', { ...old, deleted: true }, now);
  }

  /** Keep a tag's score or a day's note (see shared/ratings.js). */
  saveRating(r, now = Date.now()) { return this.put('ratings', r, now); }

  upsertTask(t, now = Date.now()) { return this.put('tasks', t, now, { text: '', created: now, done: null }); }
  deleteTask(id, now = Date.now()) { return this.drop('tasks', id, now); }

  upsertSkill(s, now = Date.now()) { return this.put('skills', s, now, { name: '', state: 'todo', x: 0, y: 0, needs: [], created: now }); }
  deleteSkill(id, now = Date.now()) { return this.drop('skills', id, now); }

  /** Keep a habit, or a day on which it was kept (see shared/habits.js). */
  saveHabit(r, now = Date.now()) { return this.put('habits', r, now); }

  /** All the lists, for a backup or another Mac. They are in the same order everywhere, so that two Macs with the same data write the same file. */
  lists() { return Object.fromEntries(Object.keys(LISTS).map((name) => [name, [...this.data[name]].sort((a, b) => (a.id < b.id ? -1 : 1))])); }

  /** What the windows get to see. Deleted tags stay in, because old sessions still have them. */
  live() { return { ...Object.fromEntries(Object.keys(LISTS).map((name) => [name, this.data[name].filter((x) => !x.deleted)])), tags: this.data.tags }; }

  merge(other) {
    if (!isData(other)) throw new Error('This is not a Ripen backup.');
    for (const name of Object.keys(LISTS)) this.data[name] = mergeById(this.data[name], other[name] || []);
    this.changes += 1;
  }
}
