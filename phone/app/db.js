// The paired profile holds the code, the shared lists and unsent changes. Only the
// independent local profile keeps a short session history for the daily total.
// It is small, so it is kept as one piece in localStorage, which is written before a tap has ended.
import { isRecent, only } from './ripen/phone-records.js';
import { readCode } from './ripen/phone-link.js';
import { LOCAL_TAGS, THEMES } from './ripen/look.js';
import { ios } from './platform.js';

const fresh = () => ({
  code: null, // from the Mac, once, and never shown
  used: null, // skip an invitation that has already been used, even from an old shortcut
  lost: false, // whether the Mac has locked this phone out
  rev: 0, syncedAt: 0, key: null, signedKey: null, signedTo: null, signedAt: 0, signedFor: null,
  tags: [], tasks: [], habits: [], settings: null, running: null,
  out: {}, // what has not reached the service yet, by kind and id
  saved: null, // the last session that ended by itself here, so that it is sent once
  tagId: null, minutes: null, mode: 'countdown', clock: false,
  remind: 21 * 60, reminds: true, // when to be reminded of rating the day, in minutes from midnight, and whether at all
});

const read = (key) => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
// A pairing link always opens the paired profile. Browser-only data is never queued for upload.
const paired = read('ripen');
const params = new URLSearchParams(location.search);
export const portable = location.protocol === 'file:' || document.documentElement.hasAttribute('data-portable');
export const solo = portable || (!readCode(location.hash) && !params.has('connect')
  && (params.has('local') || (!paired?.code && !paired?.lost)));
const KEY = solo ? 'ripen.cedar' : 'ripen';
export const db = solo
  ? { ...fresh(), tags: LOCAL_TAGS, sessions: [], ...read(KEY), code: null }
  : { ...fresh(), ...paired };
// The old hiking switch was per profile. Keep explicit choices and start the normal web app in Regular.
if (db.theme !== 'field-traveler' && !Object.hasOwn(THEMES, db.theme)) {
  db.theme = (db.trail ?? portable) ? 'field-traveler' : 'regular';
}
delete db.trail;
export const useClock = () => ios && db.clock;
export function save() { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch { /* it still works until it is closed */ } }
/** Forget everything but how the person likes it. `lost` when it was the Mac that ended it. */
export function reset(lost = false) {
  const { minutes, mode, clock, remind, reminds, used } = db;
  Object.assign(db, fresh(), { minutes, mode, clock, remind, reminds, used, lost });
  save();
}

const LISTS = { tag: 'tags', task: 'tasks', habit: 'habits' };
/** Take in a record if it is newer than what is here. Returns whether it was. */
export function take(kind, record) {
  const r = only(kind, record); if (!r) return false;
  if (solo && kind === 'session') {
    db.sessions = db.sessions.filter(s => s.id !== r.id && s.end > Date.now() - 7 * DAY);
    if (!r.deleted) db.sessions.push(r);
    return true;
  }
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
const DAY = 864e5;
/** What is over goes from the phone too: yesterday's finished tasks, days that the screen doesn't show, and marks of deleted things. */
export function tidy(now = Date.now()) {
  const waits = (kind, r) => `${kind}|${r.id}` in db.out; const old = (r) => r.deleted && now - r.updatedAt > 7 * DAY;
  db.tasks = db.tasks.filter((t) => waits('task', t) || !(old(t) || (t.done && now - t.done > DAY)));
  db.habits = db.habits.filter((r) => waits('habit', r) || !(old(r) || (r.day && !isRecent(r.day, now))));
  db.tags = db.tags.filter((t) => !old(t));
}
/** After a week away the phone may have missed that something is gone, so it starts from what there is now. */
export const wasAway = (now = Date.now()) => !!db.syncedAt && now - db.syncedAt > 6 * DAY;
export function clear() {
  const mine = (kind) => (r) => `${kind}|${r.id}` in db.out;
  Object.assign(db, { rev: 0, tags: [], tasks: db.tasks.filter(mine('task')), habits: db.habits.filter(mine('habit')) });
}
