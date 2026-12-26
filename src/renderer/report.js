// The Ratings tab of the summary: how weeks, months and years compare. One line
// for each type of session, the averages, and what good days have in common.
import { h, icon, svg } from './ui.js';
import { app, tagOf } from './state.js';
import { dayStart, dayName, fmtHour, shortDate } from '../shared/stats.js';
import { NEEDS, PATTERN_DAYS, fmtMean, patterns, report } from '../shared/ratings.js';

let kind = 'W';
let only; // one tag, or undefined for all of them
let allNotes = false;
let key = '';

export function openReport() { only = undefined; allNotes = false; }
const longDay = (t) => `${dayName(t)}, ${shortDate(t)}`;
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** The same shape for a type everywhere, so that two lines of a similar color can still be told apart. */
const mark = (id) => h('i', { class: `mark m${Math.max(0, app.s.tags.findIndex((t) => t.id === id)) % 4}`, style: { '--c': tagOf(id).color } });
const height = (v) => ((v - 0.6) / 9.8) * 100; // from 1 to 10, with a little room at both ends
function line(points, id) {
  const all = points.length === 1 ? [points[0], points[0]] : points; // a single one is drawn as a dot
  const e = svg('polyline', { points: all.map(([x, y]) => `${x.toFixed(2)},${(100 - y).toFixed(2)}`).join(' '), class: points.length === 1 ? 'one' : null, 'vector-effect': 'non-scaling-stroke' });
  e.style.setProperty('--c', tagOf(id).color);
  return e;
}
const lines = (cls, ...all) => svg('svg', { class: cls, viewBox: '0 0 100 100', preserveAspectRatio: 'none', 'aria-hidden': 'true' }, ...all);

let tip;
export const hideReportTip = () => { tip?.remove(); tip = null; };
function showTip(at, b, scores) {
  hideReportTip();
  const note = kind === 'Y' ? '' : b.days[0]?.note;
  tip = h('div', { class: 'tip glass' }, h('b', {}, `${b.title}: ${fmtMean(b.mean)}`),
    [...scores].sort((x, y) => y[1] - x[1]).map(([id, v]) => h('div', {}, mark(id), tagOf(id).name, h('em', {}, kind === 'Y' ? fmtMean(v) : v))), note && h('p', {}, note));
  document.body.append(tip);
  const r = at.getBoundingClientRect(); const t = tip.getBoundingClientRect(); const top = Math.max(...scores.map(([, v]) => height(v)));
  tip.style.left = `${Math.max(8, Math.min(innerWidth - t.width - 8, r.left + r.width / 2 - t.width / 2))}px`;
  tip.style.top = `${Math.max(8, r.bottom - (r.height * top) / 100 - t.height - 12)}px`;
}
/** One line for each type. A line runs on over days without a rating, and only days with one get a mark. */
function chart(rep, avg, show, pick) {
  const now = Date.now();
  const n = rep.buckets.length;
  const place = (id) => app.s.tags.findIndex((t) => t.id === id);
  const types = [...rep.tags].sort((a, b) => place(a.tagId) - place(b.tagId));
  // Equal scores on one day stand side by side, or the last line would hide the others.
  const apart = { W: 0.09, M: 0.24, Y: 0.14 }[kind];
  const spot = (t, i) => { const same = types.filter((o) => o.bars[i] !== null && Math.abs(o.bars[i] - t.bars[i]) < 0.15); return [((i + 0.5 + (same.indexOf(t) - (same.length - 1) / 2) * apart) / n) * 100, height(t.bars[i])]; };
  const series = types.map((t) => {
    const points = t.bars.map((v, i) => v !== null && spot(t, i)).filter(Boolean);
    return { id: t.tagId, line: line(points, t.tagId), marks: h('div', {}, points.map(([x, y]) => { const m = mark(t.tagId); m.style.left = `${x}%`; m.style.bottom = `${y}%`; return m; })) };
  });
  /** Bring one line forward, or all of them when there is no type given. */
  const light = (id) => { for (const s of series) for (const e of [s.line, s.marks]) { e.classList.toggle('faint', id !== undefined && s.id !== id); if (s.id === id) e.parentNode.append(e); } };
  const near = (v) => avg !== null && v - avg > -0.3 && v - avg < 1.1; // the average is labelled above its line, the others below theirs
  const box = [h('div', { class: `chart trend ${kind}` }, h('div', { class: 'plot' }, [2, 4, 6, 8, 10].map((v) => h('div', { class: 'tickline', style: { bottom: `${height(v)}%` } }, !near(v) && h('span', {}, v))),
    avg !== null && h('div', { class: 'tickline avg', style: { bottom: `${height(avg)}%` } }, h('span', {}, fmtMean(avg))),
    h('div', { class: 'lines' }, lines('', ...series.map((s) => s.line)), h('div', { class: 'marks' }, series.map((s) => s.marks))),
    h('div', { class: 'bars' }, rep.buckets.map((b, i) => {
      const scores = types.filter((t) => t.bars[i] !== null).map((t) => [t.tagId, t.bars[i]]);
      const over = () => { if (scores.length) showTip(el, b, scores); };
      const el = h('button', { 'aria-label': `${b.title}: ${scores.map(([id, v]) => `${tagOf(id).name} ${kind === 'Y' ? fmtMean(v) : v}`).join(', ') || 'not rated'}`, disabled: b.start > now, onmouseenter: over, onfocus: over, onmouseleave: hideReportTip, onblur: hideReportTip, onclick: () => show(kind === 'Y' ? 'M' : 'D', b.start) });
      return el;
    }))), h('div', { class: 'axis' }, rep.buckets.map((b) => h('span', { class: now >= b.start && now < b.end ? 'now-label' : '' }, b.label)))),
  types.length > 0 && h('div', { class: 'legend', role: 'group', 'aria-label': 'Lines' }, types.map((t) => h('button', { class: only === t.tagId ? 'on' : '', 'aria-pressed': String(only === t.tagId), onclick: () => pick(t.tagId), onmouseenter: () => light(t.tagId), onmouseleave: () => light(only) }, mark(t.tagId), tagOf(t.tagId).name)), h('span', {}, h('i', { class: 'dash' }), 'Average'))];
  light(only);
  return box;
}
const change = (now, was) => {
  const v = now === null || was === null ? null : Math.round((now - was) * 10) / 10;
  return h('div', { class: `delta${v > 0 ? ' up' : ''}` }, v === null ? '' : v === 0 ? 'No change' : `${v > 0 ? '▲' : '▼'} ${Math.abs(v).toFixed(1)}`);
};
const dayRow = (d, show, label) => h('button', { class: 'note', title: 'Show this day', onclick: () => show('D', d.start) },
  h('span', { class: 'top' }, h('b', {}, label || longDay(d.start)), h('b', {}, fmtMean(d.mean))), label && h('small', {}, longDay(d.start)), d.note && h('p', {}, d.note));

/** Bars that lie down, each with its days. The best one stands out. */
function compare(title, says, bars, best) {
  return h('div', { class: 'card' }, h('h3', {}, title), h('p', {}, says),
    h('div', { class: 'lying' }, bars.map((b) => h('div', { class: b === best ? 'best' : '' }, h('span', {}, h('b', {}, b.label), h('small', {}, b.sub)), h('strong', {}, fmtMean(b.mean)), h('i', {}, h('i', { style: { width: `${b.mean * 10}%` } }))))));
}
function patternCards() {
  const { sessions, ratings, tags, settings } = app.s;
  const training = new Set(tags.filter((t) => t.id === 'workout' || /^work ?out$/i.test(t.name)).map((t) => t.id));
  const found = patterns(ratings, sessions, Date.now(), (id) => training.has(id));
  const top = (bars) => bars.reduce((a, b) => (b.mean > a.mean ? b : a));
  const range = (bars) => top(bars).mean - Math.min(...bars.map((b) => b.mean));
  const out = [];
  if (found.time) {
    const bars = found.time.map((b) => ({ ...b, label: b.name, sub: `${fmtHour(b.start, settings.hour24)} to ${fmtHour(b.end, settings.hour24)} · ${Math.round(b.finished * 100)}% finished` }));
    const best = range(bars) >= 0.5 ? top(bars) : null;
    out.push(compare('Best Time of Day', best ? `${{ Early: 'Before 9 AM', Night: 'After 10 PM' }[best.name] || `The ${best.name.toLowerCase()}`} goes best for you.` : 'Your focus is about the same all day.', bars, best));
  }
  if (found.hours) {
    const bars = found.hours.map((b) => ({ ...b, label: b.to === null ? `${b.from} hours or more` : b.from ? `${b.from} to ${b.to} hours` : `Under ${b.to === 1 ? 'an hour' : `${b.to} hours`}`, sub: plural(b.days, 'day') }));
    const best = range(bars) >= 0.5 ? top(bars) : null;
    const later = best && bars.slice(bars.indexOf(best) + 1).filter((b) => best.mean - b.mean >= 0.5);
    out.push(compare('Hours and Ratings', !best ? 'More hours hardly change how a day rates.' : best === bars.at(-1) ? 'Your longest days are also your best ones so far.' : `Days with ${best.label.toLowerCase()} rate highest.${later.length ? ` Longer ones drop to ${fmtMean(Math.min(...later.map((b) => b.mean)))}.` : ''}`, bars, best));
  }
  if (found.workout) {
    const bars = found.workout.map((b) => ({ ...b, label: b.with ? 'Workout days' : 'Other days', sub: plural(b.days, 'day') }));
    const more = Math.round((bars[0].mean - bars[1].mean) * 10) / 10;
    out.push(compare('Workout Effect', Math.abs(more) < 0.3 ? 'Your focus rates about the same with or without a workout.' : `Your focus rates ${Math.abs(more).toFixed(1)} ${more > 0 ? 'higher' : 'lower'} on days you work out.`, bars, Math.abs(more) < 0.3 ? null : top(bars)));
  }
  const waiting = [!found.time && 'your best time of day', !found.hours && 'how hours affect your rating', !found.workout && 'what a workout does for your focus'].filter(Boolean);
  const need = found.days < NEEDS.days ? `Rate ${plural(NEEDS.days - found.days, 'more day')} to see ` : found.time && found.hours ? `Work out and rate your focus on ${plural(Math.max(1, NEEDS.workout - found.workouts), 'more day')} to see ` : 'With more varied days, you will also see ';
  return h('section', { class: 'patterns' }, h('h3', {}, 'Patterns'), h('p', { class: 'empty' }, out.length ? `From the last ${PATTERN_DAYS} days. They are hints, not proof.` : ''),
    out.length > 0 && h('div', { class: 'three' }, out),
    waiting.length > 0 && h('p', { class: 'empty' }, `${need}${waiting.join(', ').replace(/, ([^,]*)$/, ' and $1')}.`));
}

/** `p` and `before` are periods from stats.js. `show(kind, time)` opens a day or a month. */
export function ratingReport(p, before, show, redraw) {
  if (key !== `${p.kind}|${p.start}`) allNotes = false;
  key = `${p.kind}|${p.start}`;
  kind = p.kind;
  const { ratings, sessions } = app.s;
  const rep = report(ratings, p, only);
  const was = report(ratings, before, only);
  const unit = { W: 'week', M: 'month', Y: 'year' }[kind];
  const focused = new Set(sessions.filter((s) => s.start >= p.start && s.start < p.end && (only === undefined || (s.tagId ?? null) === only)).map((s) => dayStart(s.start)));
  for (const d of rep.days) focused.add(d.start);
  const full = only === undefined ? rep : report(ratings, p); // the other types stay in sight, faintly
  const { tags } = full;
  const pick = (id) => { only = only === id ? undefined : id; redraw(); };
  const order = [...rep.days].sort((a, b) => b.mean - a.mean || b.start - a.start);
  const [best, hardest] = [order[0], order.at(-1)];
  const notes = allNotes ? rep.notes : rep.notes.slice(0, 4);
  return h('div', { class: 'rate report' },
    h('section', {}, h('div', { class: 'card' }, h('div', { class: 'stats' },
      h('div', {}, h('div', { class: 'label' }, only === undefined ? 'Average' : `${tagOf(only).name}, Average`), h('strong', {}, fmtMean(rep.mean), h('small', {}, 'of 10')), change(rep.mean, was.mean)),
      h('div', {}, h('div', { class: 'label' }, 'Days Rated'), h('strong', {}, String(rep.days.length), h('small', {}, `of ${focused.size}`)), h('div', { class: 'delta' }, focused.size ? 'days with sessions' : ''))),
    chart(full, rep.mean, show, pick)),
    tags.length > 0 && h('h3', {}, 'By Type'),
    tags.map((t) => h('button', { class: `tag-line${only === t.tagId ? ' on' : ''}`, 'aria-pressed': String(only === t.tagId), title: only === t.tagId ? 'Show every type' : `Show only ${tagOf(t.tagId).name}`, onclick: () => pick(t.tagId) },
      h('span', { class: 'grow' }, h('b', {}, mark(t.tagId), tagOf(t.tagId).name), h('small', {}, `${plural(t.days, 'day')} rated`)),
      lines('mini-line', line(t.bars.map((v, i) => v !== null && [((i + 0.5) / t.bars.length) * 100, height(v)]).filter(Boolean), t.tagId)),
      h('strong', {}, fmtMean(t.mean)), icon(only === t.tagId ? 'close' : 'right', 13))),
    !tags.length && h('p', { class: 'empty center' }, `Nothing is rated this ${unit} yet. Rate a day and it shows up here.`)),
    h('section', {}, best && best.mean > hardest.mean && [h('h3', {}, 'Best and Hardest'), h('div', { class: 'card notes' }, dayRow(best, show, 'Best Day'), dayRow(hardest, show, 'Hardest Day'))],
      h('h3', {}, 'Why'), h('div', { class: 'card notes' }, notes.length ? notes.map((d) => dayRow(d, show)) : h('p', { class: 'empty' }, 'What you write about a day is kept here.')),
      rep.notes.length > 4 && h('button', { class: 'wide', onclick: () => { allNotes = !allNotes; redraw(); } }, allNotes ? 'Show Less' : `See All ${rep.notes.length} Notes`)),
    only === undefined && patternCards());
}
