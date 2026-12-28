// Habits: things to do every day. They are ticked off in the logbook, and the
// Ratings tab of the summary shows how they went over a week, a month or a year.
//
// OPEN QUESTION: calendar, lines or both? Both are in, with a switch between them
// (the setting `habitView`), and the calendar comes first. To keep only one, take the
// other out of VIEWS and delete its function. The switch then goes by itself.
import { cmd, h, icon, roundButton, segmented, sheet, toast } from './ui.js';
import { app } from './state.js';
import { tagColor } from './theme.js';
import { mark as shape, plot } from './plot.js';
import { sprout } from './cheer.js';
import { TAG_COLORS } from '../shared/colors.js';
import { addDays, dayName, dayStart, shortDate, weekStartOf } from '../shared/stats.js';
import { dayKey, dayTime } from '../shared/ratings.js';
import { MOST, bestRun, daysAWeek, habitsOf, runAt, tally } from '../shared/habits.js';

const VIEWS = [['calendar', 'Calendar', calendar], ['lines', 'Lines', lines]];
const longDay = (day) => `${dayName(dayTime(day))}, ${shortDate(dayTime(day))}`;
const all = () => habitsOf(app.s.habits).map((a, i) => ({ ...a, place: i, color: tagColor(a.color), raw: a.color }));
const mark = (a) => shape({ shape: a.place, color: a.color });
const inARow = (n) => `${n} days in a row`;
const flip = (a, day) => cmd('markHabit', { habit: a.id, day, kept: !a.days.has(day) });

/** Pages are drawn anew after every change. This gives the keyboard back to the button that was just pressed. */
function keepFocus() {
  const key = document.activeElement?.dataset?.habit;
  if (key) queueMicrotask(() => document.querySelector(`[data-habit="${CSS.escape(key)}"]`)?.focus({ preventScroll: true }));
}

// ---- Adding and changing ------------------------------------------------------
function habitSheet(old) {
  const taken = new Set(all().map((a) => a.raw));
  const a = { name: '', color: TAG_COLORS.find((c) => !taken.has(c)) || TAG_COLORS[taken.size % TAG_COLORS.length], ...(old && { id: old.id, name: old.name, color: old.raw }) };
  let error = '';
  const remove = async () => { if (await cmd('deleteHabit', a.id)) toast('Habit deleted', '', () => cmd('restoreHabit', a.id)); };
  sheet(old ? 'Edit Habit' : 'New Habit', (me) => {
    const save = async () => {
      const r = await window.ripen.cmd('saveHabit', a);
      if (!r.error) { me.close(); return; }
      error = r.error; me.redraw(); document.querySelector('.sheet input').focus();
    };
    const name = h('input', { type: 'text', maxlength: MOST, value: a.name, autofocus: true, placeholder: 'For example, Up before 7', oninput: () => { a.name = name.value; }, onkeydown: (e) => { if (e.key === 'Enter' && !e.isComposing) save(); } });
    return [h('label', { class: 'field' }, h('span', {}, 'What do you want to do every day?'), name),
      h('div', { class: 'field' }, h('span', {}, 'Color'), h('div', { class: 'colors', role: 'radiogroup', 'aria-label': 'Color' }, TAG_COLORS.map((c, i) => h('button', { class: c === a.color ? 'on' : '', role: 'radio', 'aria-checked': String(c === a.color), 'aria-label': `Color ${i + 1}`, style: { background: tagColor(c) }, onclick: () => { a.color = c; me.redraw(); } })))),
      error && h('p', { class: 'error', role: 'alert' }, error),
      h('footer', {}, old && h('button', { class: 'btn quiet push', onclick: () => { me.close(); remove(); } }, 'Delete'), h('button', { class: 'btn primary', onclick: save }, 'Save'))];
  }, { width: 390 });
}
const pencil = (a) => h('button', { class: 'change', 'aria-label': `Edit ${a.name}`, title: 'Edit', onclick: () => habitSheet(a) }, icon('pencil', 13));

// ---- In the logbook -----------------------------------------------------------
/** The habits of one day, to tick off, in a row above the ratings. `see` leads to how they went. */
export function habitRow(day, see) {
  keepFocus();
  const list = all();
  const tick = async (a, e) => {
    const at = e.currentTarget.querySelector('i').getBoundingClientRect(); // the page is drawn anew
    await flip(a, day);
    if (!a.days.has(day)) sprout(at);
  };
  return h('div', { class: 'habit-row', role: 'group', 'aria-label': 'Habits' }, h('b', {}, 'Habits'),
    list.map((a) => {
      const kept = a.days.has(day); const run = runAt(a, day);
      return h('div', { class: `habit${kept ? ' kept' : ''}`, style: { '--c': a.color } },
        h('button', { class: 'line', role: 'checkbox', 'aria-checked': String(kept), 'aria-label': a.name, title: `${a.name}${run > 1 ? `\n${inARow(run)}` : ''}`, 'data-habit': `day ${a.id}`, onclick: (e) => tick(a, e) },
          h('i', {}, icon('check', 11)), h('span', {}, a.name), run > 1 && h('small', {}, `${run} days`)), pencil(a));
    }),
    !list.length && h('p', { class: 'empty' }, 'Something you want to do every day, such as getting up before 7'),
    h('button', { class: 'habit-add', 'aria-label': 'Add a habit', title: 'Add a habit', onclick: () => habitSheet() }, icon('plus', 13), !list.length && 'Add a Habit'),
    list.length > 0 && h('button', { class: 'habit-see', onclick: see }, 'See Progress'));
}

// ---- As a calendar --------------------------------------------------------------
/** One day of a habit. Days kept in a row are joined by a band. */
function dayButton(a, t, text) {
  const day = dayKey(t); const now = Date.now(); const kept = a.days.has(day);
  const joins = (n) => kept && a.days.has(dayKey(addDays(t, n)));
  const is = t > now ? 'not here yet' : kept ? 'kept' : day < a.since ? 'before you started' : 'not kept';
  return h('button', { class: ['day', kept && 'kept', joins(-1) && 'left', joins(1) && 'right', day === dayKey(now) && 'today', t <= now && day < a.since && 'early'].filter(Boolean).join(' '),
    disabled: t > now, 'aria-pressed': String(kept), 'data-habit': `${day} ${a.id}`, 'aria-label': `${a.name}, ${longDay(day)}`, title: t > now ? null : `${longDay(day)}: ${is}`, onclick: () => flip(a, day) }, h('span', {}, text));
}
function heading(a, p) {
  const { kept, of } = tally(a, p.start, p.end); const run = runAt(a, dayKey(Date.now())); const best = bestRun(a);
  return [h('div', { class: 'habit-top' }, mark(a), h('b', { title: a.name }, a.name), pencil(a), h('strong', {}, String(kept), h('small', {}, `of ${of} day${of === 1 ? '' : 's'}`))),
    h('p', { class: 'runs' }, run > 1 ? `${inARow(run)} now` : 'No streak right now', best > 1 && best > run && `, ${best} at best`, best > 1 && best === run && ', your best so far')];
}
const weekdays = (first) => Array.from({ length: 7 }, (_, i) => h('small', {}, dayName(addDays(first, i)).slice(0, 1)));

function month(a, p) {
  const first = weekStartOf(p.start, app.s.settings.weekStart);
  const blank = Math.round((dayStart(p.start) - first) / 864e5);
  return h('div', { class: 'month' }, weekdays(first), Array.from({ length: blank }, () => h('i')), p.buckets.map((b, i) => dayButton(a, b.start, i + 1)));
}
function year(a, p, show) {
  const now = Date.now();
  return h('div', { class: 'year' }, p.buckets.map((m) => {
    const first = weekStartOf(m.start, app.s.settings.weekStart); const { kept, of } = tally(a, m.start, m.end);
    const cells = Array.from({ length: Math.round((dayStart(m.start) - first) / 864e5) }, () => h('i', { class: 'none' }));
    for (let t = m.start; t < m.end; t = addDays(t, 1)) { const day = dayKey(t); cells.push(h('i', { class: a.days.has(day) ? 'kept' : t > now || day < a.since ? 'off' : '' })); }
    return h('button', { disabled: m.start > now, title: of ? `${m.title}: ${kept} of ${of} days` : m.title, onclick: () => show('M', m.start) }, h('small', {}, m.title.slice(0, 3)), h('span', {}, cells));
  }));
}
/** A week as a table with a row for each habit, a month and a year as a card for each. */
function calendar(list, p, show) {
  if (p.kind !== 'W') return h('div', { class: 'three' }, list.map((a) => h('div', { class: 'card', style: { '--c': a.color } }, heading(a, p), p.kind === 'M' ? month(a, p) : year(a, p, show))));
  return h('div', { class: 'card habit-week' }, h('div', { class: 'habit-line head' }, h('span'), p.buckets.map((b) => h('small', { class: b.start === dayStart(Date.now()) ? 'now' : '' }, b.label)), h('span')),
    list.map((a) => {
      const { kept, of } = tally(a, p.start, p.end); const run = runAt(a, dayKey(Date.now()));
      return h('div', { class: 'habit-line', style: { '--c': a.color } }, h('div', { class: 'habit-top' }, mark(a), h('span', {}, h('b', { title: a.name }, a.name), run > 1 && h('small', {}, inARow(run))), pencil(a)),
        p.buckets.map((b) => dayButton(a, b.start, new Date(b.start).getDate())), h('strong', {}, String(kept), h('small', {}, `of ${of}`)));
    }));
}

// ---- As lines -------------------------------------------------------------------
let lit; // the habit whose line stands out
/** One line for each habit, always in days a week, so that a week, a month and a year read the same. */
function lines(list, p, show, redraw) {
  const year = p.kind === 'Y';
  const values = list.map((a) => daysAWeek(a, p));
  // Whole numbers are often the same, and level lines would hide each other. So these run just above one another.
  const beside = (v, k, i) => { const same = values.flatMap((o, n) => (o[i] === v ? [n] : [])); return v + (same.indexOf(k) - (same.length - 1) / 2) * 0.16; };
  if (!list.some((a) => a.id === lit)) lit = undefined;
  return h('div', { class: 'card' }, h('p', { class: 'empty' }, year ? 'Days a week, on average in each month' : 'How many of the last seven days you kept each habit'), plot({
    series: list.map((a, k) => ({ id: a.id, name: a.name, color: a.color, shape: a.place, values: values[k].map((v, i) => (v === null || year ? v : beside(v, k, i))) })),
    buckets: p.buckets, range: [-0.4, 7.4], ticks: [1, 3, 5, 7], axis: 'Days a Week', none: 'nothing yet',
    format: (v) => (year && !Number.isInteger(v) ? v.toFixed(1) : String(Math.round(v))),
    only: lit, pick: (id) => { lit = lit === id ? undefined : id; redraw(); }, open: (i) => show(year ? 'M' : 'D', p.buckets[i].start),
  }));
}

/** How the habits went in the period `p` from stats.js. `show(kind, time)` opens a day or a month. */
export function habitReport(p, show, redraw) {
  keepFocus();
  const list = all();
  const [id, , view] = VIEWS.find(([v]) => v === app.s.settings.habitView) || VIEWS[0];
  return h('section', { class: 'habits' }, h('div', { class: 'habit-head' }, h('h3', {}, 'Habits'),
    list.length > 0 && VIEWS.length > 1 && segmented(VIEWS, id, (v) => cmd('settings', { habitView: v }), 'How to show habits'), roundButton('plus', 'Add a habit', () => habitSheet(), 'small')),
  list.length ? view(list, p, show, redraw) : h('div', { class: 'card' }, h('p', { class: 'empty center' }, 'Add something you want to do every day, such as getting up before 7. You tick it off in the logbook, and see here how it goes.')));
}
