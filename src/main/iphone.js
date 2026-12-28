// The iPhone shares this Mac's timer, its tasks of the day and its habits. phone.js is the line between the two, and
// here is what goes over it. Nothing of this runs until a phone is connected in Settings.
import path from 'node:path';
import { isFind } from '../shared/finds.js';
import { cutOff, later, recentDays } from '../shared/phone-link.js';
import { isDaily } from '../shared/tasks.js';
import { bus, changed, inState, my, settings, share } from './core.js';
import { Engine } from './engine.js';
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
function records() {
  const { data } = my.store; const now = Date.now(); const { engine: { s } } = my;
  const knows = (kind) => (r) => `${kind}|${r.id}` in my.phone.s.sent;
  const [task, habit] = [knows('task'), knows('habit')];
  const { cycle, shortBreak, longBreak, hour24, lastTagId, lastMinutes } = settings();
  const text = JSON.stringify({ cycle, shortBreak, longBreak, hour24, lastTagId, lastMinutes });
  if (last().settings?.text !== text) my.store.data.shared = { ...last(), settings: { text, at: now } };
  const { settings: st, at, device, bell } = last();
  return [
    ...data.tags.map((t) => ['tag', t]),
    // The tasks of the day, the one that the session is for, and whatever has become of those that are there already.
    ...data.tasks.filter((t) => task(t) || t.id === s.taskId || (!t.deleted && isDaily(t) && !t.away && (!t.done || now - t.done < 2 * DAY))).map((t) => ['task', t]),
    ...recentDays(data.habits, now).filter((r) => !r.deleted || habit(r)).map((r) => ['habit', r]),
    ['settings', { ...JSON.parse(st.text), id: 'settings', updatedAt: st.at }],
    ['running', { ...s, id: 'running', device, ...(bell ? { bell } : {}), updatedAt: at || s.startedAt || 1 }],
  ];
}

// ---- What the phone sends --------------------------------------------------
const LISTS = { task: 'tasks', habit: 'habits', session: 'sessions' };
let soon;
function take(kind, r) {
  if (!Number.isFinite(r.updatedAt)) return;
  if (kind === 'running') { adopt(r); return; }
  if (!Object.hasOwn(LISTS, kind)) return; // tags and settings are the Mac's business
  if (!(kind === 'session' ? takeSession(r) : my.store.takeIn(LISTS[kind], r))) return;
  clearTimeout(soon); soon = setTimeout(() => changed({ data: true }), 0); // several come at once
}
function takeSession(r) {
  if (r.deleted) return my.store.takeIn('sessions', r);
  const live = my.store.data.sessions.filter((s) => !s.deleted); const old = live.find((s) => s.id === r.id);
  const { note, ...rest } = r; // the phone knows of no notes and no finds
  return my.store.takeIn('sessions', { note: '', ...(!old && isFind(r, live) ? { rare: true } : {}), ...old, ...rest });
}
/** The timer as the phone has it. A session of this Mac that the phone didn't know about ends now, instead of being lost. */
function adopt({ id, updatedAt, device, bell, ...state }) {
  const was = last();
  if (updatedAt <= (was.at || 0)) return;
  const lost = cutOff(Engine, my.engine.s, { ...state, updatedAt });
  if (lost) takeSession({ ...lost, updatedAt: was.at });
  my.store.data.shared = { ...was, at: updatedAt, device, bell };
  // From here on it is as if it had been started on this Mac.
  // OPEN QUESTION: that includes Do Not Disturb and blocked apps and links. Or should those only follow sessions that are started on the Mac?
  my.engine.set(state);
  my.engine.tick(); // it may be over by now
}

/** `over` is for tests. */
export function startPhone(dir, over = {}) {
  my.phone = new Phone({ file: path.join(dir, 'phone.json'), cycle: () => settings().cycle, records, take, changed: share, ...over });
  my.phone.start();
  setTimeout(() => my.phone.refresh(), 20000).unref?.();
}
bus.on('changed', () => my.phone?.queue());
inState(() => ({ phone: my.phone?.state() || {} }));
