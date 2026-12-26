// Pure date and statistics helpers, used by the windows and by the tests.
const D = (y, m, d = 1, h = 0) => new Date(y, m, d, h).getTime();
export const dayStart = (t) => { const d = new Date(t); return D(d.getFullYear(), d.getMonth(), d.getDate()); };
export const addDays = (t, n) => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, d.getHours(), d.getMinutes()).getTime(); };
export const weekStartOf = (t, first = 0) => {
  const d = new Date(dayStart(t));
  return addDays(d.getTime(), -((d.getDay() - first + 7) % 7));
};
export const monthStart = (t) => { const d = new Date(t); return D(d.getFullYear(), d.getMonth()); };
export const yearStart = (t) => D(new Date(t).getFullYear(), 0);
const pad = (n) => String(n).padStart(2, '0');

/** Week number, where week 1 is the week that holds January 1. */
export function weekNumber(t, first = 0) {
  const start = weekStartOf(t, first);
  const lastDay = new Date(addDays(start, 6));
  const one = weekStartOf(D(lastDay.getFullYear(), 0), first);
  return Math.round((start - one) / (7 * 864e5)) + 1;
}

export function fmtTime(t, h24) {
  const d = new Date(t);
  const m = pad(d.getMinutes());
  if (h24) return `${pad(d.getHours())}:${m}`;
  return `${d.getHours() % 12 || 12}:${m} ${d.getHours() < 12 ? 'AM' : 'PM'}`;
}
export const fmtHour = (h, h24) => (h24 ? `${pad(h % 24)}:00` : `${h % 12 || 12} ${h % 24 < 12 ? 'AM' : 'PM'}`);
export const fmtDate = (t) => { const d = new Date(t); return `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())}`; };
export const longDate = (t) => new Date(t).toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
export const fmtSpan = (a, b, h24) => `${fmtTime(a, h24)} – ${fmtTime(b, h24)}`;
/** How much of the planned time was finished, in percent, or null when there was no plan. */
export function shareDone({ status, mode, focusSec, plannedSec }) {
  if (mode === 'stopwatch' || mode === 'manual' || !(plannedSec > 0)) return null;
  return status === 'done' ? 100 : Math.min(99, Math.round((focusSec / plannedSec) * 100));
}
export function fmtDur(sec, sep = '') {
  const m = Math.round(sec / 60);
  const h = Math.floor(m / 60);
  if (!h) return `${m}m`;
  return m % 60 ? `${h}h${sep}${m % 60}m` : `${h}h`;
}
export function fmtLong(sec) {
  const m = Math.round(sec / 60);
  const h = Math.floor(m / 60);
  return [h && `${h} hr`, (m % 60 || !h) && `${m % 60} min`].filter(Boolean).join(', ');
}
export function fmtClock(sec) {
  const s = Math.max(0, Math.floor(sec));
  return `${pad(Math.floor(s / 60))}:${pad(s % 60)}`;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const monthName = (t) => MONTHS[new Date(t).getMonth()];
export const shortDate = (t) => `${monthName(t).slice(0, 3)} ${new Date(t).getDate()}`;
export const dayName = (t) => DAYS[new Date(t).getDay()];

function spans(start, end, step) {
  const out = [];
  for (let a = start; a < end;) { const b = step(a); out.push({ start: a, end: b }); a = b; }
  return out;
}

/** The period that holds `t`, cut into the bars that the chart shows. */
export function period(kind, t, { weekStart = 0, first = t, h24 = false } = {}) {
  const d = new Date(t);
  const y = d.getFullYear();
  if (kind === 'D') {
    const start = dayStart(t);
    const b = Array.from({ length: 24 }, (_, h) => ({
      start: D(y, d.getMonth(), d.getDate(), h), end: D(y, d.getMonth(), d.getDate(), h + 1),
      label: h % 6 ? '' : (h24 ? `${pad(h)}:00` : `${h % 12 || 12}${h < 12 ? 'AM' : 'PM'}`), title: fmtHour(h, h24),
    }));
    return { kind, start, end: addDays(start, 1), label: shortDate(start), buckets: b, avg: '7-Day Avg', name: 'Day' };
  }
  if (kind === 'W') {
    const start = weekStartOf(t, weekStart);
    const end = addDays(start, 7);
    const b = spans(start, end, (a) => addDays(a, 1)).map((x) => ({ ...x, label: dayName(x.start), title: `${dayName(x.start)}, ${shortDate(x.start)}` }));
    return { kind, start, end, label: `${shortDate(start)} - ${shortDate(addDays(start, 6))}`, buckets: b, avg: 'Daily Avg', name: 'Week' };
  }
  if (kind === 'M') {
    const start = monthStart(t);
    const end = D(y, d.getMonth() + 1);
    const b = spans(start, end, (a) => addDays(a, 1)).map((x, i) => ({ ...x, label: i % 5 ? '' : String(i + 1), title: shortDate(x.start) }));
    return { kind, start, end, label: `${monthName(t).slice(0, 3)} ${y}`, buckets: b, avg: 'Daily Avg', name: 'Month' };
  }
  if (kind === 'Y') {
    const start = yearStart(t);
    const b = MONTHS.map((m, i) => ({ start: D(y, i), end: D(y, i + 1), label: String(i + 1), title: `${m} ${y}` }));
    return { kind, start, end: D(y + 1, 0), label: String(y), buckets: b, avg: 'Monthly Avg', name: 'Year' };
  }
  const y0 = Math.min(new Date(first).getFullYear(), y);
  const b = Array.from({ length: y - y0 + 1 }, (_, i) => ({ start: D(y0 + i, 0), end: D(y0 + i + 1, 0), label: String(y0 + i), title: String(y0 + i) }));
  return { kind: 'All', start: D(y0, 0), end: D(y + 1, 0), label: 'All', buckets: b, avg: 'Yearly Avg', name: 'All' };
}

export function shiftPeriod(kind, t, n) {
  const d = new Date(t);
  if (kind === 'D') return addDays(t, n);
  if (kind === 'W') return addDays(t, 7 * n);
  if (kind === 'M') return D(d.getFullYear(), d.getMonth() + n);
  if (kind === 'Y') return D(d.getFullYear() + n, 0);
  return t;
}

/** Seconds of a session's focus time that fall between a and b. */
export function secondsWithin(s, a, b) {
  const len = s.end - s.start;
  if (len <= 0) return s.start >= a && s.start < b ? s.focusSec : 0;
  const overlap = Math.min(s.end, b) - Math.max(s.start, a);
  return overlap > 0 ? s.focusSec * (overlap / len) : 0;
}

export function summarize(sessions, p, now = Date.now()) {
  // A tomato belongs to the period where it started; its time is split.
  const mine = sessions.filter((s) => s.start >= p.start && s.start < p.end);
  const done = sessions.filter((s) => s.status === 'done');
  const within = (list, a, b) => list.reduce((n, s) => n + secondsWithin(s, a, b), 0);
  const byTag = new Map();
  const row = (id) => {
    if (!byTag.has(id)) byTag.set(id, { tagId: id, sec: 0, done: 0, abandoned: 0 });
    return byTag.get(id);
  };
  for (const s of done) { const x = secondsWithin(s, p.start, p.end); if (x) row(s.tagId).sec += x; }
  for (const s of mine) row(s.tagId)[s.status === 'done' ? 'done' : 'abandoned'] += 1;
  const total = within(done, p.start, p.end);
  const buckets = p.buckets.map((b) => {
    const parts = new Map();
    for (const s of done) { const x = secondsWithin(s, b.start, b.end); if (x) parts.set(s.tagId, (parts.get(s.tagId) || 0) + x); }
    return { ...b, parts, sec: [...parts.values()].reduce((a, c) => a + c, 0), future: b.start > now };
  });
  const doneCount = mine.filter((s) => s.status === 'done').length;
  const firstUse = sessions.length ? Math.min(...sessions.map((s) => s.start)) : now;
  // A single day is compared with the week that ends on it.
  const weekFrom = Math.max(addDays(p.start, -6), dayStart(firstUse));
  const weekDays = Math.max(1, Math.round((p.end - weekFrom) / 864e5));
  const passed = buckets.filter((b) => !b.future && b.end > firstUse).length;
  const avg = p.kind === 'D' ? within(done, weekFrom, p.end) / Math.min(7, weekDays) : (passed ? total / passed : 0);
  return {
    total, avg, buckets, done: doneCount, abandoned: mine.length - doneCount, sessions: mine,
    tags: [...byTag.values()].sort((a, b) => b.sec - a.sec || b.done - a.done),
  };
}

/** Percent change, or null when there is nothing to compare with. */
export const change = (now, before) => (before > 0 ? Math.round(((now - before) / before) * 100) : null);

/** Place overlapping blocks side by side. */
export function lanes(items) {
  const sorted = [...items].sort((a, b) => a.top - b.top || b.bottom - a.bottom);
  let group = [];
  let edge = -Infinity;
  const close = () => { const n = Math.max(0, ...group.map((g) => g.lane + 1)); group.forEach((g) => { g.of = n; }); group = []; };
  for (const it of sorted) {
    if (it.top >= edge) { close(); edge = -Infinity; }
    const used = new Set(group.filter((g) => g.bottom > it.top).map((g) => g.lane));
    let lane = 0;
    while (used.has(lane)) lane += 1;
    it.lane = lane;
    group.push(it);
    edge = Math.max(edge, it.bottom);
  }
  close();
  return sorted;
}
