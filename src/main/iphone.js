// The phone shares this computer's timer, its tasks of the day and its habits. phone.js is the line between the two, and
// here is what goes over it. Nothing of this runs until a phone is connected in Settings.
import path from 'node:path';
import { isFind } from '../shared/finds.js';
import { cutOff, later } from '../shared/phone-link.js';
import { LONGEST, only, words } from '../shared/phone-records.js';
import { isDaily } from '../shared/tasks.js';
import { bus, changed, inState, my, settings, share } from './core.js';
import { Engine, MIN_SAVE_SEC } from './engine.js';
import { Phone } from './phone.js';

const connected = () => !!my.phone?.s;
/** When a person last did something with the timer, and on which device the session was started. */
const last = () => my.store.data.shared || { at: 0, device: 'mac' };
let acting = 0; // that moment, while it is being carried out

const STARTS = ['start', 'startBreak'];
const HANDS = [...STARTS, 'pause', 'resume', 'giveUp', 'finish', 'extend', 'skipBreak', 'answer'];
/**
 * Whatever a person does with the timer counts for both devices, from that moment on. What follows by itself, such as
 * a countdown that reaches zero, each device works out alone. It never wins over something that a person did.
 */
export function watchHands(engine) {
  for (const what of HANDS) {
    const run = engine[what].bind(engine);
    engine[what] = (...args) => {
      if (acting || !connected()) return run(...args);
      engine.tick();
      const before = engine.s; const was = last(); const at = later({ updatedAt: was.at }, Date.now());
      my.store.data.shared = STARTS.includes(what) ? { ...was, at, device: 'mac', bell: undefined } : { ...was, at };
      acting = at;
      let got; try { got = run(...args); } finally { acting = 0; }
      if (engine.s === before) my.store.data.shared = was; // there was nothing to do
      // The phone may have finished it already, if it had no connection for long.
      if (got === 'discarded') { my.store.put('sessions', { id: before.sessionId, deleted: true }, at); changed(); }
      return got;
    };
  }
}
/** The time to save a session with. One that ended by itself carries the time of the last thing that a person did. */
export const savedAt = () => (connected() ? acting || last().at || Date.now() : Date.now());
/**
 * An alarm sounds once, on the device where the session was started. If that phone can't ring, this Mac does.
 * OPEN QUESTION: is that right, or should the Mac always ring too? Then this is always true.
 */
export const ringsHere = () => !(connected() && last().device === 'phone' && (last().bell === 'clock' || my.phone.phones > 0));

// ---- What the phone gets --------------------------------------------------
const DAY = 864e5;
const isGone = (t) => t.deleted || t.away || !isDaily(t);
/** Everything that the phone may know right now. What isn't in this list any more is also taken off the service. */
function records() {
  const { data } = my.store; const now = Date.now(); const { engine: { s } } = my;
  const { cycle, shortBreak, longBreak, hour24, lastTagId, lastMinutes } = settings();
  const text = JSON.stringify({ cycle, shortBreak, longBreak, hour24, lastTagId, lastMinutes });
  if (last().settings?.text !== text) my.store.data.shared = { ...last(), settings: { text, at: now } };
  const { settings: st, at, device, bell } = last();
  // Of something that has left the phone's lists it hears for a week, and only that it is gone.
  const gone = (kind, r) => (my.phone.has(kind, r.id) && now - r.updatedAt < 7 * DAY ? [kind, { id: r.id, deleted: true, updatedAt: r.updatedAt }] : null);
  const task = (t) => (isGone(t) ? gone('task', t) : !t.done || now - t.done < DAY ? ['task', t] : null);
  return [
    ...data.tags.map((t) => (t.deleted ? gone('tag', t) : ['tag', t])),
    ...data.tasks.map(task),
    ...data.habits.map((r) => (r.deleted ? gone('habit', r) : ['habit', r])),
    ['settings', { ...JSON.parse(st.text), id: 'settings', updatedAt: st.at }],
    ['running', { ...s, id: 'running', device, bell, updatedAt: at || s.startedAt || 1 }],
  ].filter(Boolean).map(([kind, r]) => [kind, only(kind, { ...r, updatedAt: r.updatedAt || 0 }, now)]).filter(([, r]) => r);
}

// ---- What the phone sends --------------------------------------------------
// Whoever has the code of a phone can send anything, so nothing here trusts it. A record has the right shape when it
// arrives (see shared/phone-records.js), and below is what the phone may do with it: only what its own screen offers.
// It has no way to a setting, a tag, a goal, a rating or a note, and it can't delete a habit or a finished session.
const MOST_OPEN = 200; const MOST_HABITS = 50; // more than anybody has
const bin = new Map(); // tasks that the phone has deleted, so that its Undo brings them back whole
const find = (list, id) => my.store.data[list].find((x) => x.id === id);

/** A session with what the phone knows nothing about: its note, and whether it is a find. */
function whole(r, old) {
  const rare = !old && isFind(r, my.store.data.sessions.filter((s) => !s.deleted));
  return { note: '', ...(rare ? { rare } : {}), ...(old?.deleted ? {} : old), ...r };
}

const TAKE = {
  task(r) {
    const old = find('tasks', r.id); const now = Date.now();
    const mine = old?.deleted ? bin.get(r.id) : old; // none if it was deleted here
    if (old && (!mine || isGone(mine) || (mine.done && now - mine.done > 2 * DAY))) return null;
    if (r.deleted) { if (!old) return null; if (!old.deleted) bin.set(r.id, old); return ['tasks', r]; }
    if (!old && my.store.data.tasks.filter((t) => !t.deleted && isDaily(t) && !t.done).length >= MOST_OPEN) return null;
    // The phone may have a shorter version of the words. They stay as they are here unless they were changed there.
    return ['tasks', { ...mine, ...r, created: mine?.created ?? r.created, text: mine && words(mine.text, LONGEST) === r.text ? mine.text : r.text }];
  },
  habit(r) {
    const old = find('habits', r.id); const all = my.store.data.habits.filter((x) => !x.deleted && x.name);
    const [, habit] = /^\d{4}-\d\d-\d\d\|(.+)$/.exec(r.id) || [];
    if (habit) return all.some((x) => x.id === habit) ? ['habits', r] : null; // a day, which can also be taken back
    if (r.deleted || old?.deleted || (!old && all.length >= MOST_HABITS)) return null;
    return ['habits', { ...old, ...r, created: old?.created ?? r.created }];
  },
  session(r) {
    const old = find('sessions', r.id); const running = my.engine.s.sessionId === r.id;
    const begun = old?.deleted ? null : old?.start ?? (running ? my.engine.s.startedAt : null);
    // The only session that it can take away is one that was given up in its first five minutes.
    if (r.deleted) return begun !== null && r.updatedAt - begun < MIN_SAVE_SEC * 1000 + 5000 ? ['sessions', r] : null;
    // And the only one that it can change is one that ran on both, for two days.
    if (old && !old.deleted && (old.start !== r.start || Date.now() - old.end > 2 * DAY)) return null;
    return ['sessions', whole({ ...r, ...known(r, r.id) }, old)];
  },
};
/** May the phone start a session for this? Only for a task or a habit that is on its screen. */
function offered(id) {
  const task = find('tasks', id); if (task) return !isGone(task) && !(task.done && Date.now() - task.done > 2 * DAY);
  const habit = find('habits', id); return !!habit?.name && !habit.deleted;
}
/** The tag of a session and what it was started from, if they are there. A session that is here already keeps what it is for, such as a weekly goal. */
function known({ tagId, taskId }, sessionId) {
  const { s } = my.engine; const here = sessionId && (s.sessionId === sessionId ? s : find('sessions', sessionId));
  return { tagId: find('tags', tagId) ? tagId : null, ...(taskId === undefined ? {} : { taskId: taskId && (taskId === here?.taskId || offered(taskId)) ? taskId : null }) };
}

let soon;
/** Returns whether something has changed here, or null for what the phone has no business with. */
function take(kind, r) {
  if (kind === 'running') return adopt(r);
  const list = { tag: 'tags', task: 'tasks', habit: 'habits', session: 'sessions' }[kind]; const mine = list ? find(list, r.id) : last().settings && { updatedAt: last().settings.at };
  if (mine && (mine.updatedAt || 0) >= r.updatedAt) return false; // older news
  const got = TAKE[kind]?.(r); // tags and settings are the Mac's business
  if (!got) { // a later time on ours, so that the phone gets it back
    if (!list) my.store.data.shared = { ...last(), settings: { ...last().settings, at: r.updatedAt + 1 } };
    else if (mine && my.phone.has(kind, r.id)) my.store.put(list, mine, r.updatedAt + 1);
    return null;
  }
  if (!my.store.takeIn(...got)) return false;
  clearTimeout(soon); soon = setTimeout(() => changed({ data: true }), 0); // several come at once
  return true;
}
/** The timer as the phone has it. A session of this Mac that the phone didn't know about ends now, instead of being lost. */
function adopt({ id, updatedAt, device, bell, ...theirs }) {
  const was = last(); const { s } = my.engine;
  if (updatedAt <= (was.at || 0)) return false;
  const state = { ...theirs, ...known(theirs, theirs.sessionId) }; const saved = find('sessions', state.sessionId);
  const odd = state.phase !== 'idle' && (!state.sessionId ? state.phase !== 'break' : state.startedAt < Date.now() - 2 * DAY);
  if (odd || (saved && !saved.deleted && saved.start !== state.startedAt)) { // Keep Going would write over another session
    my.store.data.shared = { ...was, at: updatedAt + 1 }; // the timer here goes on, and the phone gets it back
    return null;
  }
  const lost = cutOff(Engine, s, { ...state, updatedAt }, my.engine.onDrop);
  if (lost) my.store.takeIn('sessions', whole({ ...lost, updatedAt: was.at }, find('sessions', lost.id)));
  my.store.data.shared = { ...was, at: updatedAt, device, bell };
  // From here on it is as if it had been started on this Mac.
  // OPEN QUESTION: that includes Do Not Disturb and blocked apps and links. Or should those only follow sessions that are started on the Mac?
  my.engine.set(state);
  my.engine.tick(); // it may be over by now
  return true;
}

// ---- What a person should know at once ----
const NOTICES = {
  joined: ['A phone was connected to Ripen', 'If that wasn’t you, open Settings, choose Phone, then Lock Out.'],
  flood: ['Ripen has paused the line to your phone', 'Far more came in than a person can tap. If that wasn’t you, open Settings, choose Phone, then Lock Out.'],
};
/** `over` is for tests. */
export function startPhone(dir, over = {}) {
  my.phone = new Phone({ file: path.join(dir, 'phone.json'), cycle: () => settings().cycle, records, take, changed: share, warn: (what) => { bus.emit('phone', NOTICES[what]); }, ...over });
  my.phone.start();
  setTimeout(() => my.phone.refresh(), 20000).unref?.();
}
bus.on('changed', () => my.phone?.queue());
inState(() => ({ phone: my.phone?.state() || {} }));
