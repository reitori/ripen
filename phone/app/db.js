// What the phone remembers: the code, the lists it shares with the Mac, and what it still has to send.
// It is small, so it is kept as one piece in localStorage, which is written before a tap has ended.
import { recentDays } from './ripen/phone-link.js';

const KEY = 'ripen';
const fresh = () => ({
  code: null, refused: null, // a code that was turned down or forgotten, so that a link with it isn't tried again
  rev: 0, syncedAt: 0, key: null, signedKey: null, signedTo: null, signedAt: 0,
  tags: [], tasks: [], habits: [], settings: null, running: null,
  out: {}, // what has not reached the service yet, by kind and id
  saved: null, // the last session that ended by itself here, so that it is sent once
  tagId: null, minutes: null, mode: 'countdown', clock: false,
});

const read = () => { try { return { ...fresh(), ...JSON.parse(localStorage.getItem(KEY)) }; } catch { return fresh(); } };
export const db = read();
export function save() { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch { /* it still works until it is closed */ } }
/** Forget everything but how the person likes it. */
export function reset(refused = null) {
  const { tagId, minutes, mode, clock } = db;
  Object.assign(db, fresh(), { tagId, minutes, mode, clock, refused });
  save();
}

const LISTS = { tag: 'tags', task: 'tasks', habit: 'habits' };
/** Take in a record if it is newer than what is here. Returns whether it was. */
export function take(kind, r) {
  if (kind === 'settings' || kind === 'running') {
    if ((db[kind]?.updatedAt || 0) >= r.updatedAt) return false;
    db[kind] = r; return true;
  }
  const list = db[LISTS[kind]];
  if (!list) return false; // sessions are the Mac's business
  const i = list.findIndex((x) => x.id === r.id);
  if (i >= 0 && list[i].updatedAt >= r.updatedAt) return false;
  if (i >= 0) list[i] = r; else list.push(r);
  return true;
}
const MONTH = 30 * 864e5;
/** Marks of deleted things and finished tasks are needed for a while only. */
export function tidy(now = Date.now()) {
  db.tasks = db.tasks.filter((t) => !(t.deleted || t.away || t.done) || now - t.updatedAt < MONTH);
  db.habits = recentDays(db.habits, now).filter((r) => !r.deleted || now - r.updatedAt < MONTH);
}
