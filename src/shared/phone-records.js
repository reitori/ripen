// The only things that go between the Mac and the phone. Both ends pass every record through `only`, on its way out and
// on its way in. It copies the fields that are named here and nothing else, so a field that Ripen gets one day stays on
// the Mac until somebody adds it here. Statistics, ratings, notes, weekly goals and finished sessions have no place in it.
import { MOST, markId } from './habits.js';
import { dayKey, isDay } from './ratings.js';
import { addDays } from './stats.js';

const DAY = 864e5;
export const DAYS = 7; // how far back the phone knows on which days a habit was kept
export const LONGEST = 500; // letters in a task
export const AHEAD = DAY; // a clock may be wrong by this much. Something from further in the future could never be changed again

const HIDDEN = /[\u0000-\u001f\u007f-\u009f\u2028-\u202e\u2066-\u2069]+/g; // line breaks, and marks that make a text look like another one
export const words = (s, most) => (typeof s === 'string' ? s.replace(HIDDEN, ' ').trim().slice(0, most) : '');
const isId = (s) => typeof s === 'string' && s.length > 0 && s.length <= 120 && s.search(HIDDEN) < 0;
const within = (n, least, most) => typeof n === 'number' && n >= least && n <= most;
const orNull = (v, fits) => v === null || v === undefined || fits(v);
const isColor = (c) => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c);
const one = (list, v) => list.includes(v);

/** Is this a day that the phone may see and change? There is one to spare on each side, because of midnight and time zones. */
export const isRecent = (day, now = Date.now()) => isDay(day) && day >= dayKey(addDays(now, -DAYS)) && day <= dayKey(addDays(now, 1));
const MARK = /^(\d{4}-\d\d-\d\d)\|./;

const SHAPES = {
  tag: (r) => words(r.name, 60) && isColor(r.color) && { name: words(r.name, 60), color: r.color, order: within(r.order, -1e6, 1e6) ? r.order : 0, archived: !!r.archived },
  task(r, now) {
    const text = words(r.text, LONGEST);
    return text && within(r.created, 0, now + AHEAD) && orNull(r.done, (t) => within(t, 0, now + AHEAD)) && { text, created: r.created, done: r.done || null };
  },
  habit(r, now) {
    if (r.habit !== undefined) return isId(r.habit) && isRecent(r.day, now) && r.id === markId(r.day, r.habit) && { day: r.day, habit: r.habit };
    const name = words(r.name, MOST);
    return name && !MARK.test(r.id) && isColor(r.color) && within(r.created, 0, now + AHEAD) && { name, color: r.color, created: r.created };
  },
  /** Only from the phone to the Mac: a session that ended there. */
  session: (r, now) => within(r.start, now - 14 * DAY, now + AHEAD) && within(r.end, r.start, Math.min(r.start + 7 * DAY, now + AHEAD)) && within(r.focusSec, 0, (r.end - r.start) / 1000 + 1)
    && within(r.plannedSec, 0, 180 * 60) && one(['countdown', 'stopwatch'], r.mode) && one(['done', 'abandoned'], r.status) && orNull(r.tagId, isId) && orNull(r.taskId, isId)
    && { tagId: r.tagId ?? null, start: r.start, end: r.end, focusSec: r.focusSec, plannedSec: r.plannedSec, mode: r.mode, status: r.status, ...(r.taskId ? { taskId: r.taskId } : {}) },
  settings: (r) => within(r.cycle, 1, 100) && within(r.shortBreak, 0, 600) && within(r.longBreak, 0, 600)
    && { cycle: r.cycle, shortBreak: r.shortBreak, longBreak: r.longBreak, hour24: !!r.hour24, lastTagId: isId(r.lastTagId) ? r.lastTagId : null, lastMinutes: within(r.lastMinutes, 1, 180) ? r.lastMinutes : 25 },
  /** The timer, as in main/engine.js. */
  running(r, now) {
    const time = (t) => within(t, 0, now + AHEAD); const runs = one(['focus', 'break'], r.phase);
    return (runs || one(['idle', 'done'], r.phase)) && one(['countdown', 'stopwatch'], r.mode) && one(['mac', 'phone'], r.device)
      && time(r.startedAt) && (!runs || r.startedAt > now - 30 * DAY) && [r.pausedAt, r.completedAt, r.askedAt].every((t) => orNull(t, time)) && within(r.pausedMs, 0, 30 * DAY)
      && within(r.plannedSec, 0, 180 * 60) && within(r.breakSec, 0, 600 * 60) && within(r.asked, 0, 1000) && within(r.cyclePos, 0, 1000)
      && orNull(r.breakKind, (k) => one(['short', 'long'], k)) && [r.tagId, r.taskId, r.sessionId, r.cycleDay].every((s) => orNull(s, isId)) && {
      phase: r.phase, mode: r.mode, tagId: r.tagId ?? null, plannedSec: r.plannedSec, startedAt: r.startedAt, pausedAt: r.pausedAt ?? null, pausedMs: r.pausedMs, extending: !!r.extending,
      sessionId: r.sessionId ?? null, completedAt: r.completedAt ?? null, breakKind: r.breakKind ?? null, breakSec: r.breakSec, taskId: r.taskId ?? null,
      asked: r.asked, askedAt: r.askedAt ?? null, unanswered: !!r.unanswered, cyclePos: r.cyclePos, cycleDay: r.cycleDay ?? null, device: r.device, ...(r.bell === 'clock' ? { bell: 'clock' } : {}),
    };
  },
};
const CAN_GO = ['tag', 'task', 'habit', 'session'];

/** A copy with what may go over, or null if there is something wrong with it. */
export function only(kind, r, now = Date.now()) {
  if (!Object.hasOwn(SHAPES, kind) || !r || typeof r !== 'object' || !isId(r.id) || !Number.isSafeInteger(r.updatedAt) || r.updatedAt < 0 || r.updatedAt > now + AHEAD) return null;
  const { id, updatedAt } = r;
  if (r.deleted) {
    const day = kind === 'habit' && MARK.exec(id)?.[1];
    return CAN_GO.includes(kind) && (!day || isRecent(day, now)) ? { id, deleted: true, updatedAt } : null;
  }
  const rest = SHAPES[kind](r, now);
  return rest ? { id, ...rest, updatedAt } : null;
}
