import fs from 'node:fs';
import path from 'node:path';
import { isDay, isScore } from '../shared/ratings.js';
import { ALL_TOPICS } from '../shared/links.js';
import { isSkill } from '../shared/skills.js';
import { isHabit } from '../shared/habits.js';

export const DEFAULT_SETTINGS = {
  theme: 'regular', appearance: 'dark', rotate: false, rotation: [], weekStart: 0, hour24: false, cycle: 4, shortBreak: 5, longBreak: 20,
  reminder: true, reminderSound: 'theme', alarmVolume: 0.5, mute: false, alarm: false,
  monthTomatoes: true, showAbandoned: true,
  noise: 'off', noiseVolume: 0.5,
  floatingTimer: false, tagSearch: false,
  blockMode: 'off', blockList: [], allowList: [],
  linkMode: 'off', linkTopics: ALL_TOPICS, linkBlock: [], linkAllow: [], morning: false, morningMinutes: 30,
  desktop: false, wallpaper: true, hotkey: 'Control+Alt+Command+R', quiet: true, quietAsked: false,
  icloud: false, calendarSync: false, calendarName: 'Ripen',
  lastTagId: 'deep-work', lastMinutes: 25, lastMode: 'countdown',
  calendarView: 'week', calendarMain: 'focus', calendarOver: true, summaryView: 'W', focusTimeSet: false, recapSeen: 0,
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
  ratings: [], tasks: [], skills: [], habits: [],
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

export function isData(d) {
  return !!d && typeof d === 'object' && Array.isArray(d.tags) && Array.isArray(d.sessions)
    && d.tags.every((t) => t && typeof t.id === 'string' && typeof t.name === 'string')
    && (d.tasks === undefined || (Array.isArray(d.tasks) && d.tasks.every((t) => t && typeof t.id === 'string' && (t.deleted || typeof t.text === 'string')))) // older files have none
    && (d.skills === undefined || (Array.isArray(d.skills) && d.skills.every(isSkill))) // older files have none
    && (d.habits === undefined || (Array.isArray(d.habits) && d.habits.every(isHabit))) // older files have none
    && d.sessions.every((s) => s && typeof s.id === 'string'
      && (s.deleted || (Number.isFinite(s.start) && Number.isFinite(s.end) && Number.isFinite(s.focusSec))))
    && (d.ratings === undefined || (Array.isArray(d.ratings) && d.ratings.every(isRating))); // older files have none
}
const isRating = (r) => !!r && typeof r.id === 'string'
  && (r.deleted || (isDay(r.day) && (typeof r.note === 'string' || isScore(r.score))));

/** Combine two lists by id. The most recently changed copy wins. */
export function mergeById(a, b) {
  const out = new Map(a.map((x) => [x.id, x]));
  for (const x of b) {
    const mine = out.get(x.id);
    if (!mine || (x.updatedAt || 0) > (mine.updatedAt || 0)) out.set(x.id, x);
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
  }

  load() {
    for (const f of [this.file, `${this.file}.bak`]) {
      let text;
      try { text = fs.readFileSync(f, 'utf8'); } catch { continue; }
      try {
        const d = JSON.parse(text);
        if (!isData(d)) throw new Error('unexpected shape');
        const settings = { ...DEFAULT_SETTINGS, ...d.settings };
        if (settings.reminderSound === 'bell') settings.reminderSound = 'theme'; // each theme brings its own since 1.1
        if (settings.reminderSound === 'none') Object.assign(settings, { reminderSound: 'theme', mute: true }); // until 1.11 silence was one of the sounds
        // The first shortcut was too easy to press in other apps. Whoever picks it now gets it as 'Alt+Control+R'.
        if (settings.hotkey === 'Control+Alt+R') settings.hotkey = DEFAULT_SETTINGS.hotkey;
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

  upsertSession(s, now = Date.now()) {
    const list = this.data.sessions;
    const i = list.findIndex((x) => x.id === s.id);
    const old = list[i];
    const next = { note: '', ...(old?.deleted ? {} : old), ...s, updatedAt: later(old, now) };
    if (i >= 0) list[i] = next; else list.push(next);
    return next;
  }

  /** Leave a mark, so another Mac or an older copy cannot bring it back. Returns what was there. */
  deleteSession(id, now = Date.now()) {
    const i = this.data.sessions.findIndex((x) => x.id === id && !x.deleted);
    if (i < 0) return null;
    const old = this.data.sessions[i];
    this.data.sessions[i] = { id, deleted: true, updatedAt: later(old, now) };
    return old;
  }

  upsertTag(t, now = Date.now()) {
    const list = this.data.tags;
    const i = list.findIndex((x) => x.id === t.id);
    const next = { color: '#249FA3', minutes: 25, archived: false, order: list.length,
      ...(i >= 0 ? list[i] : {}), ...t, updatedAt: now };
    if (i >= 0) list[i] = next; else list.push(next);
    return next;
  }

  deleteTag(id, now = Date.now()) {
    const i = this.data.tags.findIndex((x) => x.id === id);
    if (i >= 0) this.data.tags[i] = { ...this.data.tags[i], deleted: true, updatedAt: now };
  }

  /** Keep a tag's score or a day's note (see shared/ratings.js). */
  saveRating(r, now = Date.now()) {
    const list = this.data.ratings;
    const i = list.findIndex((x) => x.id === r.id);
    const next = { ...r, updatedAt: later(list[i], now) };
    if (i >= 0) list[i] = next; else list.push(next);
    return next;
  }

  upsertTask(t, now = Date.now()) {
    const list = this.data.tasks;
    const i = list.findIndex((x) => x.id === t.id);
    const next = { text: '', created: now, done: null, ...(list[i]?.deleted ? {} : list[i]), ...t, updatedAt: later(list[i], now) };
    if (i >= 0) list[i] = next; else list.push(next);
  }

  /** Leaves a mark, like `deleteSession`. Returns what was there. */
  deleteTask(id, now = Date.now()) {
    const i = this.data.tasks.findIndex((x) => x.id === id && !x.deleted);
    if (i < 0) return null;
    const old = this.data.tasks[i];
    this.data.tasks[i] = { id, deleted: true, updatedAt: later(old, now) };
    return old;
  }

  upsertSkill(s, now = Date.now()) {
    const list = this.data.skills;
    const i = list.findIndex((x) => x.id === s.id);
    const next = { name: '', state: 'todo', x: 0, y: 0, needs: [], created: now, ...(list[i]?.deleted ? {} : list[i]), ...s, updatedAt: later(list[i], now) };
    if (i >= 0) list[i] = next; else list.push(next);
  }

  /** Leaves a mark, like `deleteSession`. Returns what was there. */
  deleteSkill(id, now = Date.now()) {
    const i = this.data.skills.findIndex((x) => x.id === id && !x.deleted);
    if (i < 0) return null;
    const old = this.data.skills[i];
    this.data.skills[i] = { id, deleted: true, updatedAt: later(old, now) };
    return old;
  }

  /** Keep a habit, or a day on which it was kept (see shared/habits.js). */
  saveHabit(r, now = Date.now()) {
    const list = this.data.habits;
    const i = list.findIndex((x) => x.id === r.id);
    const next = { ...r, updatedAt: later(list[i], now) };
    if (i >= 0) list[i] = next; else list.push(next);
  }

  merge(other) {
    if (!isData(other)) throw new Error('This is not a Ripen backup.');
    this.data.sessions = mergeById(this.data.sessions, other.sessions);
    this.data.tags = mergeById(this.data.tags, other.tags);
    this.data.ratings = mergeById(this.data.ratings, other.ratings || []);
    this.data.tasks = mergeById(this.data.tasks, other.tasks || []);
    this.data.skills = mergeById(this.data.skills, other.skills || []);
    this.data.habits = mergeById(this.data.habits, other.habits || []);
  }
}
