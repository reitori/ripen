// The evening reminder to rate the day.
import { addDays, dayStart } from './stats.js';
import { dayKey, isScore } from './ratings.js';

/** When to ask today, or null when there is nothing to ask: it is off, was done, or no session has started yet. */
export function remindAt({ settings, sessions, ratings, reminded }, now) {
  const day = dayKey(now); const start = dayStart(now); const end = addDays(start, 1);
  if (!settings.rateReminder || reminded === day) return null;
  if (ratings.some((r) => !r.deleted && r.day === day && isScore(r.score))) return null;
  if (!sessions.some((s) => !s.deleted && s.start >= start && s.start < end)) return null;
  const d = new Date(start);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, settings.rateAt).getTime();
}
