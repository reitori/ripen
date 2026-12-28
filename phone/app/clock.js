// The session, with Ripen's own timer. The Mac and the phone share one: whatever a person does here becomes the new
// state for both. What follows by itself, such as a countdown that reaches zero, each device works out alone.
import { db, save } from './db.js';
import { Engine, MIN_SAVE_SEC } from './ripen/engine.js';
import { cutOff, later } from './ripen/phone-link.js';
import { onNews, put } from './talk.js';

const HOUR = 3600e3;
const DEFAULTS = { cycle: 4, shortBreak: 5, longBreak: 20 };
export const rules = () => ({ ...DEFAULTS, ...db.settings });
let acting = 0; // the time of the tap that is being carried out
const hear = new Set();
export const onClock = (f) => hear.add(f);

const engine = new Engine({
  now: Date.now, newId: () => crypto.randomUUID(), getSettings: rules, saved: strip(db.running),
  onSave(s) {
    if (acting) { put('session', { note: '', ...s, updatedAt: acting }); return; }
    // It ended by itself. It gets the time of the last thing that a person did, so that a change made anywhere since then wins over it.
    held = { note: '', ...s, updatedAt: db.running?.updatedAt || 0 };
  },
  onDrop({ taskId, sec }) { // under five minutes, on a task
    // OPEN QUESTION: a weekly goal isn't on the phone, so these few minutes are lost for one. Only for sessions started on the Mac and given up on the phone.
    const t = db.tasks.find((x) => x.id === taskId && !x.deleted);
    if (t) put('task', { ...t, extraSec: (t.extraSec || 0) + sec, updatedAt: later(t) });
  },
  onEvent(event) { for (const f of hear) f(event); },
});
function strip(r) { if (!r) return null; const { id, updatedAt, device, bell, ...s } = r; return s; }

let known = db.running?.updatedAt || 0; // the time of the state that the timer has
let held = null; // a session that ended by itself and has not been sent
/** Send it once the Mac's side of the story is known, because the session may have been changed there. */
function release() {
  if (!held) return;
  const name = `${held.id}|${held.updatedAt}`;
  if (db.saved !== name && db.running?.sessionId === held.id && db.running.updatedAt === held.updatedAt) { db.saved = name; put('session', held); }
  held = null;
}

export const state = () => engine.s;
export const elapsed = () => engine.elapsedMs() / 1000;
export const limit = () => engine.limitSec();
export const breakKind = () => engine.nextBreakKind();
export const tooShort = () => elapsed() < MIN_SAVE_SEC;
/** A finished session from a while ago is no news any more. */
export const phase = () => (engine.s.phase === 'done' && Date.now() - engine.s.completedAt > HOUR ? 'idle' : engine.s.phase);

/** Carry out what the person tapped, and make it the state on both devices. */
export function act(what, ...args) {
  engine.tick(); release();
  const before = engine.s; const stamp = later(db.running);
  acting = stamp;
  let result; try { result = engine[what](...args); } finally { acting = 0; }
  if (engine.s === before) return result;
  const starts = what === 'start' || what === 'startBreak';
  const device = starts ? 'phone' : db.running?.device || 'phone';
  const bell = starts ? (db.clock && engine.s.mode === 'countdown' ? 'clock' : undefined) : db.running?.bell;
  known = stamp;
  put('running', { ...engine.s, id: 'running', device, ...(bell ? { bell } : {}), updatedAt: stamp });
  // Another device may already have saved it as finished, if this phone was without a connection for long.
  if (result === 'discarded') put('session', { id: before.sessionId, deleted: true, updatedAt: stamp });
  return result;
}
export const tick = () => { engine.tick(); };

/** The Mac has a newer state. If it comes from somebody who didn't know about a session that runs here, that session ends now instead of being lost. */
function adopt() {
  const mine = engine.s; const theirs = db.running; const stamp = known;
  if (theirs.updatedAt === known) return;
  known = theirs.updatedAt; held = null;
  const lost = cutOff(Engine, mine, theirs);
  if (lost) put('session', { note: '', ...lost, updatedAt: stamp });
  engine.set(strip(theirs));
}
onNews(({ synced, any }) => {
  if (any && db.running) adopt();
  engine.tick();
  if (synced) { release(); save(); }
});
