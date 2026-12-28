// Habits: things to do every day, such as getting up before 7, and the days on
// which they were kept. Two kinds of record in one list, so that two Macs can each
// add to the same habit:
//   a habit    { id, name, color, created }
//   a day kept { id: '2026-12-25|<habit>', day, habit }
// Days are written out in local time, as in ratings.js. A deleted habit leaves its
// days in the list, so Undo brings them back with it.
import { addDays, dayStart } from './stats.js';
import { dayKey, dayTime, isDay } from './ratings.js';

export const MOST = 60; // letters in a name
export const markId = (day, habit) => `${day}|${habit}`;
export const isHabit = (r) => !!r && typeof r.id === 'string'
  && (r.deleted || (typeof r.name === 'string' && Number.isFinite(r.created)) || (typeof r.habit === 'string' && isDay(r.day)));

/** The habits, oldest first, each with `days`, the set of days on which it was kept, and `since`, its first day. */
export function habitsOf(list) {
  const all = new Map();
  for (const r of list) if (!r.deleted && r.name) all.set(r.id, { ...r, days: new Set() });
  for (const r of list) if (!r.deleted && r.habit) all.get(r.habit)?.days.add(r.day);
  // A day from before the habit was written down can be filled in, and then the count starts there.
  for (const a of all.values()) a.since = [...a.days].reduce((x, y) => (y < x ? y : x), dayKey(a.created));
  return [...all.values()].sort((a, b) => a.created - b.created || (a.id < b.id ? -1 : 1));
}

const before = (day) => dayKey(addDays(dayTime(day), -1));

/** Kept days out of those that count, from `start` up to `end`. Today only counts once it is kept, because it isn't over. */
export function tally(habit, start, end, now = Date.now()) {
  const today = dayKey(now);
  let kept = 0; let of = 0;
  for (let t = Math.max(start, dayTime(habit.since)); t < end && t <= now; t = addDays(t, 1)) {
    const day = dayKey(t); const yes = habit.days.has(day);
    if (yes) kept += 1;
    if (yes || day !== today) of += 1;
  }
  return { kept, of };
}

/** Days in a row up to `day`. When `day` is today and still open, the row up to yesterday stands. */
export function runAt(habit, day, now = Date.now()) {
  let at = day === dayKey(now) && !habit.days.has(day) ? before(day) : day;
  let n = 0;
  while (habit.days.has(at)) { n += 1; at = before(at); }
  return n;
}

/** The most days in a row so far. */
export function bestRun(habit) {
  let best = 0; let n = 0; let last = null;
  for (const day of [...habit.days].sort()) {
    n = last && before(day) === last ? n + 1 : 1;
    best = Math.max(best, n); last = day;
  }
  return best;
}

/**
 * The line of a habit over the buckets of a period from stats.js, always in days a
 * week, from 0 to 7. For a bucket of one day this is how many of the last seven days
 * were kept. For a month it is its share of kept days, times seven. Null where the
 * habit didn't exist yet, and in the future.
 */
export function daysAWeek(habit, p, now = Date.now()) {
  const today = dayStart(now);
  return p.buckets.map((b) => {
    if (b.start > now || b.end <= dayTime(habit.since)) return null;
    if (p.kind === 'Y') { const { kept, of } = tally(habit, b.start, b.end, now); return of ? (kept / of) * 7 : null; }
    // An open today says nothing yet, so the line stays where it was yesterday.
    let last = b.start === today && !habit.days.has(dayKey(today)) ? addDays(today, -1) : b.start;
    let n = 0;
    for (let i = 0; i < 7; i += 1, last = addDays(last, -1)) if (habit.days.has(dayKey(last))) n += 1;
    return n;
  });
}
