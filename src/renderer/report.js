// The Ratings tab of the summary: how weeks, months and years compare. One line
// for each type of session, the averages, and what good days have in common.
import { cmd, h, icon } from './ui.js';
import { hidePlotTip, mark, plot, spark } from './plot.js';
import { app, tagOf } from './state.js';
import { dayStart, dayName, fmtHour, shortDate } from '../shared/stats.js';
import { NEEDS, PATTERN_DAYS, fmtMean, isWorkout, patterns, report } from '../shared/ratings.js';

let kind = 'W';
let only; // the tag that was picked in the list, or undefined for all of them
let allNotes = false;
let key = '';

export function openReport() { only = undefined; allNotes = false; }
const longDay = (t) => `${dayName(t)}, ${shortDate(t)}`;
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** A type as a series of the plot. It has the same shape everywhere, so that two lines of a similar color can still be told apart. */
const seriesOf = (id, values = []) => ({ id, name: tagOf(id).name, color: tagOf(id).color, shape: Math.max(0, app.s.tags.findIndex((t) => t.id === id)), values });
const RANGE = [0.5, 10.5]; // from 1 to 10, with a little room at both ends
export const hideReportTip = hidePlotTip;
const [DAYS, PERIOD] = [' days', ' period']; // the two averages. No tag has these ids
/**
 * One line for each type, and one for the average of all that was rated on a day. In a year that is a month, as the mean of its days.
 * A click in the legend switches a line off or on, for every week, month and year. The averages count what is switched off all the same.
 */
function chart(rep, avg, show) {
  const off = new Set(app.s.settings.chartOff);
  const lit = rep.tags.some((t) => t.tagId === only) ? only : undefined;
  const hidden = new Set([...off].filter((id) => id !== lit)); // the picked one is always drawn
  const flip = (id) => {
    if (id === lit) { off.add(id); only = undefined; } else if (!off.delete(id)) off.add(id);
    cmd('settings', { chartOff: [...off] });
  };
  const main = rep.tags.length > 1 ? { id: DAYS, name: kind === 'Y' ? 'Monthly Average' : 'Daily Average', values: rep.buckets.map((b) => b.mean) } : null; // with a single type the two lines would be the same
  const score = (v) => (kind === 'Y' ? fmtMean(v) : String(v));
  return plot({
    series: rep.tags.map((t) => seriesOf(t.tagId, t.bars)).sort((a, b) => a.shape - b.shape), buckets: rep.buckets, range: RANGE, ticks: [2, 4, 6, 8, 10], axis: 'Rating',
    format: (v) => (v === avg ? fmtMean(v) : Number.isInteger(v) ? String(v) : score(v)), average: avg === null ? null : { id: PERIOD, name: { W: 'Week Average', M: 'Month Average', Y: 'Year Average' }[kind], value: avg }, main, only: lit, pick: flip, hidden, none: 'not rated',
    head: (i) => `${rep.buckets[i].title}: ${fmtMean(rep.buckets[i].mean)}`, note: (i) => (kind === 'Y' ? '' : rep.buckets[i].days[0]?.note), open: (i) => show(kind === 'Y' ? 'M' : 'D', rep.buckets[i].start),
  });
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
  const training = new Set(tags.filter(isWorkout).map((t) => t.id));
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
    chart(full, rep.mean, show)),
    tags.length > 0 && h('h3', {}, 'By Type'),
    tags.map((t) => h('button', { class: `tag-line${only === t.tagId ? ' on' : ''}`, 'aria-pressed': String(only === t.tagId), title: only === t.tagId ? 'Show every type' : `Show only ${tagOf(t.tagId).name}`, onclick: () => pick(t.tagId) },
      h('span', { class: 'grow' }, h('b', {}, mark(seriesOf(t.tagId)), tagOf(t.tagId).name), h('small', {}, `${plural(t.days, 'day')} rated`)),
      spark(seriesOf(t.tagId, t.bars), RANGE),
      h('strong', {}, fmtMean(t.mean)), icon(only === t.tagId ? 'close' : 'right', 13))),
    !tags.length && h('p', { class: 'empty center' }, `Nothing is rated this ${unit} yet. Rate a day and it shows up here.`)),
    h('section', {}, best && best.mean > hardest.mean && [h('h3', {}, 'Best and Hardest'), h('div', { class: 'card notes' }, dayRow(best, show, 'Best Day'), dayRow(hardest, show, 'Hardest Day'))],
      h('h3', {}, 'Why'), h('div', { class: 'card notes' }, notes.length ? notes.map((d) => dayRow(d, show)) : h('p', { class: 'empty' }, 'What you write about a day is kept here.')),
      rep.notes.length > 4 && h('button', { class: 'wide', onclick: () => { allNotes = !allNotes; redraw(); } }, allNotes ? 'Show Less' : `See All ${rep.notes.length} Notes`)),
    only === undefined && patternCards());
}
