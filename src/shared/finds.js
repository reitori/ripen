// Rare finds. Whether a session grew one is decided once, when it is completed,
// and kept on its record as `rare: true`. Records from before stay as they are.
// What it looks like is up to the theme: see "Rare finds" in themes/README.md.
import { addDays, dayStart } from './stats.js';
import { score } from './facts.js';

export const LEAST_SEC = 15 * 60;
const SURE_AFTER = 20; // completed sessions without one

/** How many days in a row, up to today, have a completed session. */
export function daysInRow(sessions, now) {
  const days = new Set(sessions.filter((s) => s.status === 'done').map((s) => dayStart(s.start)));
  let n = 1; // the one that is being completed
  for (let d = addDays(dayStart(now), -1); days.has(d); d = addDays(d, -1)) n += 1;
  return n;
}
/** From 0 to 1. Six in a hundred, one more for every day in a row, and sure to come after a long wait. */
export function chanceOf(sessions, now) {
  const grown = sessions.filter((s) => s.status === 'done' && s.mode !== 'manual' && s.focusSec >= LEAST_SEC).sort((a, b) => b.start - a.start);
  const last = grown.findIndex((s) => s.rare);
  if ((last < 0 ? grown.length : last) >= SURE_AFTER) return 1;
  return Math.min(0.2, 0.05 + 0.01 * daysInRow(sessions, now));
}
export const isFind = (s, earlier, now = Date.now(), random = Math.random) => s.status === 'done' && s.focusSec >= LEAST_SEC && random() < chanceOf(earlier, now);

/** How many of a theme's kinds there were at a time. `added` says when more of them came, and how many there were until then. */
export const kindsAt = (count, added, at) => Math.min(count, ...(added || []).filter((a) => at < a.since).map((a) => a.after));

/** Which of the theme's rare pieces a session has. One that carries a `since` leaves the earlier sessions alone. */
export function findOf(rares, seed, at) {
  let best = null; let top = -1;
  for (const r of rares || []) {
    if (r.since && at < r.since) continue;
    const n = score(`${seed}/rare/${r.id}`);
    if (n > top) { top = n; best = r; }
  }
  return best;
}
