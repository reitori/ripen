// Daily ratings: how good the focus was, from 1 to 10, for each tag of a day,
// and a note on why. Kept as two kinds of record in one list, so that two Macs
// can each add to the same day: { id: 'day|tag', day, tagId, score } and
// { id: 'day', day, note }. Days are written as 2026-12-25, in local time.
import { dayStart } from './stats.js';

const pad = (n) => String(n).padStart(2, '0');
export const dayKey = (t) => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
export const dayTime = (key) => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d).getTime(); };
export const isDay = (key) => typeof key === 'string' && /^\d{4}-\d\d-\d\d$/.test(key) && dayKey(dayTime(key)) === key;
export const isScore = (n) => Number.isInteger(n) && n >= 1 && n <= 10;
export const ratingId = (day, tagId) => `${day}|${tagId ?? ''}`;

export const mean = (list) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : null);
/** A mean always has one decimal, so it can't be taken for a rating. */
export const fmtMean = (n) => (n === null ? '–' : n.toFixed(1));

/** The ratings day by day: Map of day -> { day, start, scores: Map of tag -> score, note, mean }. */
export function byDay(ratings, tagId) {
  const days = new Map();
  for (const r of ratings) {
    if (r.deleted) continue;
    if (!days.has(r.day)) days.set(r.day, { day: r.day, start: dayTime(r.day), scores: new Map(), note: '' });
    if (typeof r.note === 'string') days.get(r.day).note = r.note;
    else if (tagId === undefined || r.tagId === tagId) days.get(r.day).scores.set(r.tagId ?? null, r.score);
  }
  for (const d of days.values()) d.mean = mean([...d.scores.values()]);
  return days;
}

/**
 * The ratings of a period from stats.js. Its mean is the mean of its days, and so
 * is the mean of every bar in it: a month is never the mean of its weeks. Days
 * without a rating are left out. With a tag, only the ratings of that tag count.
 */
export function report(ratings, p, tagId) {
  const inside = (d) => d.start >= p.start && d.start < p.end;
  const all = [...byDay(ratings, tagId).values()].filter(inside).sort((a, b) => a.start - b.start);
  const days = all.filter((d) => d.mean !== null);
  const over = (list, b) => list.filter((d) => d.start >= b.start && d.start < b.end);
  const buckets = p.buckets.map((b) => { const mine = over(days, b); return { ...b, days: mine, mean: mean(mine.map((d) => d.mean)) }; });
  const tags = new Map();
  for (const d of days) for (const [id, score] of d.scores) { if (!tags.has(id)) tags.set(id, []); tags.get(id).push({ start: d.start, score }); }
  return {
    days, buckets, mean: mean(days.map((d) => d.mean)), notes: all.filter((d) => d.note).reverse(),
    tags: [...tags].map(([id, list]) => ({
      tagId: id, days: list.length, mean: mean(list.map((x) => x.score)), bars: p.buckets.map((b) => mean(over(list, b).map((x) => x.score))),
    })).sort((a, b) => b.mean - a.mean || b.days - a.days),
  };
}

/** The tags to rate on a day: those with a session that started then, longest first, and any that have a rating already. */
export function toRate(sessions, scores, start, end) {
  const rows = new Map();
  for (const s of sessions) {
    if (s.start < start || s.start >= end) continue;
    const id = s.tagId ?? null;
    if (!rows.has(id)) rows.set(id, { tagId: id, sec: 0, sessions: [] });
    rows.get(id).sec += s.focusSec; rows.get(id).sessions.push(s);
  }
  for (const id of scores?.keys() || []) if (!rows.has(id)) rows.set(id, { tagId: id, sec: 0, sessions: [] });
  return [...rows.values()].sort((a, b) => b.sec - a.sec);
}

/** The day to open on: today, or yesterday when it is past midnight and yesterday still has nothing. */
export function dayToRate(sessions, ratings, now) {
  const today = dayStart(now);
  const before = dayStart(today - 1);
  const did = (a, b) => sessions.some((s) => s.start >= a && s.start < b);
  const late = new Date(now).getHours() < 5 && !did(today, now + 1) && did(before, today);
  return late && !byDay(ratings).get(dayKey(before))?.scores.size ? before : today;
}

// ---- Patterns: what good days have in common ----------------------------------
export const PATTERN_DAYS = 90; // how far back they look
export const NEEDS = { days: 10, part: 5, hours: 3, workout: 4 }; // rated days before any of them shows, and in each bar
const PARTS = [['Early', 5, 9], ['Morning', 9, 12], ['Afternoon', 12, 17], ['Evening', 17, 22], ['Night', 22, 5]];

/** The session type that comes with Ripen, or one of the person's own with that name. */
export const isWorkout = (tag) => tag?.id === 'workout' || /^work ?out$/i.test(tag?.name ?? '');

/**
 * Three comparisons over the last 90 days. Each is null until there is enough to
 * compare, and a bar with too few days is left out. Every bar is a mean of days.
 * - time: ratings and finished sessions by part of the day. A rating covers all of
 *   a tag's sessions that day, so each session counts with the rating of its tag.
 * - hours: the day's score by hours of finished focus.
 * - workout: the day's score with and without a workout. The workout's own rating is left out.
 */
export function patterns(ratings, sessions, now, training = (id) => id === 'workout') {
  const until = dayStart(now);
  const from = dayStart(new Date(until).setDate(new Date(until).getDate() - PATTERN_DAYS + 1));
  const days = [...byDay(ratings).values()].filter((d) => d.mean !== null && d.start >= from && d.start <= until);
  const by = new Map(days.map((d) => [d.day, { ...d, sessions: [] }]));
  const parts = PARTS.map(([name, start, end]) => ({ name, start, end, means: [], all: 0, done: 0 }));
  const partOf = (s) => { const h = new Date(s.start).getHours(); return parts.find((x) => (x.start < x.end ? h >= x.start && h < x.end : h >= x.start || h < x.end)); };
  for (const s of sessions) {
    if (s.start < from || s.start > now) continue;
    const part = partOf(s); part.all += 1; part.done += s.status === 'done' ? 1 : 0;
    by.get(dayKey(s.start))?.sessions.push(s);
  }
  const list = [...by.values()];
  const enough = days.length >= NEEDS.days;
  const bars = (all, least) => { const out = all.filter((b) => b.days >= least); return enough && out.length > 1 ? out : null; };

  for (const d of list) for (const part of parts) {
    const mine = d.sessions.filter((s) => partOf(s) === part && d.scores.has(s.tagId ?? null));
    const sec = mine.reduce((n, s) => n + s.focusSec, 0);
    if (sec) part.means.push(mine.reduce((n, s) => n + d.scores.get(s.tagId ?? null) * s.focusSec, 0) / sec);
  }
  const time = bars(parts.map(({ name, start, end, means, all, done }) => ({ name, start, end, days: means.length, mean: mean(means), finished: all ? done / all : null })), NEEDS.part);

  const hoursOf = (d) => d.sessions.reduce((n, s) => n + (s.status === 'done' ? s.focusSec : 0), 0) / 3600;
  const sorted = list.map(hoursOf).sort((a, b) => a - b);
  const step = (sorted[Math.floor(sorted.length * 0.9)] || 0) <= 5 ? 1 : 2; // short days are compared by the hour, long ones by two
  const hours = bars([0, 1, 2, 3, 4].map((i) => {
    const mine = list.filter((d) => Math.min(4, Math.floor(hoursOf(d) / step)) === i);
    return { from: i * step, to: i < 4 ? (i + 1) * step : null, days: mine.length, mean: mean(mine.map((d) => d.mean)) };
  }), NEEDS.hours);

  const rest = (d) => mean([...d.scores].filter(([id]) => !training(id)).map(([, n]) => n));
  const trained = (d) => d.sessions.some((s) => training(s.tagId) && s.status === 'done');
  const [w, o] = [true, false].map((yes) => list.filter((d) => trained(d) === yes).map(rest).filter((n) => n !== null));
  const workout = bars([{ with: true, days: w.length, mean: mean(w) }, { with: false, days: o.length, mean: mean(o) }], NEEDS.workout);
  return { days: days.length, workouts: w.length, time, hours, workout };
}
