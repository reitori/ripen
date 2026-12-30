// Habits: things to do every day. They have a page of their own above the timer,
// next to the logbook: a month as a spreadsheet, with a row for each habit and a
// column for each day, and below it a calendar or a line for each. The logbook
// has a small row to tick off the day on show, and the task list has today's.
import { actions, cmd, h, icon, roundButton, segmented, sheet, toast } from './ui.js';
import { app } from './state.js';
import { tagColor } from './theme.js';
import { hidePlotTip, mark as shape, plot } from './plot.js';
import { sprout } from './cheer.js';
import { TAG_COLORS } from '../shared/colors.js';
import { addDays, dayName, dayStart, period, shiftPeriod, shortDate, weekStartOf } from '../shared/stats.js';
import { dayKey, dayTime } from '../shared/ratings.js';
import { MOST, bestRun, daysAWeek, habitsOf, runAt, tally } from '../shared/habits.js';

const VIEWS = [['calendar', 'Calendar', calendar], ['lines', 'Lines', lines]];
const longDay = (day) => `${dayName(dayTime(day))}, ${shortDate(dayTime(day))}`;
const all = () => habitsOf(app.s.habits).map((a, i) => ({ ...a, place: i, color: tagColor(a.color), raw: a.color }));
const mark = (a) => shape({ shape: a.place, color: a.color });
const inARow = (n) => `${n} days in a row`;
/** Tick a day off, or take that back. `at` is what was pressed. */
async function flip(a, day, at) {
  const spot = at.getBoundingClientRect(); const kept = !a.days.has(day); // the page is drawn anew
  await cmd('markHabit', { habit: a.id, day, kept });
  if (kept && day === dayKey(Date.now())) sprout(spot);
}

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
/** The habits of one day, to tick off, in a row above the ratings. `see` leads to their own page. Nothing at all without a habit. */
export function habitRow(day, see) {
  keepFocus();
  const list = all();
  return list.length > 0 && h('div', { class: 'habit-row', role: 'group', 'aria-label': 'Habits' }, h('b', {}, 'Habits'),
    list.map((a) => {
      const kept = a.days.has(day); const run = runAt(a, day);
      return h('button', { class: `habit${kept ? ' kept' : ''}`, style: { '--c': a.color }, role: 'checkbox', 'aria-checked': String(kept), 'aria-label': a.name, title: `${a.name}${run > 1 ? `\n${inARow(run)}` : ''}`, 'data-habit': `day ${a.id}`, onclick: (e) => flip(a, day, e.currentTarget.querySelector('i')) },
        h('i', {}, icon('check', 11)), h('span', {}, a.name), run > 1 && h('small', {}, `${run} days`));
    }),
    h('button', { class: 'habit-see', onclick: see }, 'See All Days'));
}

// ---- In the task list ----------------------------------------------------------
/**
 * Today's habits as the first section of the task list. They are drawn from the habits and the days
 * on which they were kept, and are never tasks themselves. So a new day begins with none of them ticked off, nothing
 * is carried over or piles up, and the phone, which has a list for each, never gets one twice.
 * `beside(habit, place)` fills the end of a line, and `more(habit)` gives its first actions.
 */
export function habitLines({ beside, more }) {
  const rows = new Map(); // kept while the list is up, as in lines.js
  const count = h('small'); const top = h('h3', { class: 'part' }, 'Daily Habits', count);
  function make() {
    const name = h('span');
    const tick = h('button', { class: 'tick-off', role: 'checkbox', onclick: () => flip(row.habit, row.day, tick.firstChild) }, h('i', {}, icon('check', 11)), name);
    const extra = h('span', { class: 'beside-line' });
    const dots = h('button', { class: 'more', 'aria-label': 'More', title: 'More', 'aria-haspopup': 'menu', onclick: () => actions(dots, [...more(row.habit), ['pencil', 'Edit', () => habitSheet(row.habit)]]) }, icon('more', 16));
    const row = { habit: null, day: '', name, tick, extra, box: h('div', { class: 'task daily' }, tick, extra, dots) };
    return row;
  }
  return {
    clear: () => rows.clear(),
    touch(id) { const row = rows.get(id); if (row) beside(row.habit, row.extra); },
    /** The heading and a line for each habit, for `fill` in lines.js. Nothing at all without a habit. */
    today() {
      const day = dayKey(Date.now()); const list = all();
      for (const id of rows.keys()) if (!list.some((a) => a.id === id)) rows.delete(id);
      const boxes = list.map((a) => {
        if (!rows.has(a.id)) rows.set(a.id, make());
        const row = rows.get(a.id); const kept = a.days.has(day);
        Object.assign(row, { habit: a, day });
        row.box.classList.toggle('done', kept); row.box.style.setProperty('--c', a.color);
        row.tick.setAttribute('aria-checked', String(kept));
        if (row.name.textContent !== a.name) row.name.textContent = a.name;
        beside(a, row.extra);
        return row.box;
      });
      count.textContent = `${list.filter((a) => a.days.has(day)).length} of ${list.length}`;
      return boxes.length ? [top, ...boxes] : [];
    },
  };
}

// ---- As a calendar --------------------------------------------------------------
/** One day of a habit, in the calendar or as a cell of the table. Days kept in a row are joined by a band in the calendar. */
function dayButton(a, t, inside, kind = 'day') {
  const day = dayKey(t); const now = Date.now(); const kept = a.days.has(day);
  const joins = (n) => kept && a.days.has(dayKey(addDays(t, n)));
  const is = t > now ? 'not here yet' : kept ? 'kept' : day < a.since ? 'before you started' : 'not kept';
  return h('button', { class: [kind, kept && 'kept', joins(-1) && 'left', joins(1) && 'right', day === dayKey(now) && 'today', t <= now && day < a.since && 'early', opensWeek(t) && 'monday'].filter(Boolean).join(' '),
    disabled: t > now, 'aria-pressed': String(kept), 'data-habit': `${kind} ${day} ${a.id}`, 'aria-label': `${a.name}, ${longDay(day)}`, title: t > now ? null : `${longDay(day)}: ${is}`, onclick: (e) => flip(a, day, e.currentTarget) }, h('span', {}, inside));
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
/** A card for each habit. */
function calendar(list, p, show) {
  return h('div', { class: 'three' }, list.map((a) => h('div', { class: 'card', style: { '--c': a.color } }, heading(a, p), p.kind === 'M' ? month(a, p) : year(a, p, show))));
}

// ---- As lines -------------------------------------------------------------------
let lit; // the habit whose line stands out
/** One line for each habit, always in days a week, so that a month and a year read the same. */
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

// ---- As a table --------------------------------------------------------------------
const opensWeek = (t) => weekStartOf(t, app.s.settings.weekStart) === t;
/** A month as a spreadsheet: a row for each habit, a column for each day, and the count at the end. In a year each column is a month. */
function table(list, p, show) {
  const now = Date.now(); const year = p.kind === 'Y';
  const cell = (a, b) => {
    if (!year) return dayButton(a, b.start, icon('check', 11), 'cell');
    const { kept, of } = tally(a, b.start, b.end);
    return h('button', { class: `cell tally${of ? '' : ' early'}`, disabled: b.start > now, title: of ? `${b.title}: ${kept} of ${of} days` : b.title, 'aria-label': `${a.name}, ${b.title}: ${kept} of ${of} days`, style: { '--part': `${of ? Math.round((kept / of) * 100) : 0}%` }, onclick: () => show('M', b.start) }, h('span', {}, of ? kept : ''));
  };
  return h('div', { class: 'ledger', style: { '--n': p.buckets.length, ...(year && { '--count': '86px' }) } },
    h('div', { class: 'ledger-row head' }, h('span'), p.buckets.map((b, i) => h('small', { class: [now >= b.start && now < b.end && 'now', !year && opensWeek(b.start) && 'monday'].filter(Boolean).join(' ') }, year ? b.title.slice(0, 3) : [h('i', {}, dayName(b.start).slice(0, 1)), i + 1])), h('span', {}, 'Kept')),
    list.map((a) => {
      const { kept, of } = tally(a, p.start, p.end);
      return h('div', { class: 'ledger-row', style: { '--c': a.color } }, h('div', { class: 'habit-top' }, mark(a), h('b', { title: a.name }, a.name), pencil(a)), p.buckets.map((b) => cell(a, b)), h('strong', {}, String(kept), h('small', {}, `of ${of}`)));
    }));
}

// ---- The page ------------------------------------------------------------------------
let kind = 'M'; let anchor = Date.now(); // the month or the year on show
export function openHabits(t = Date.now()) { kind = 'M'; anchor = t; }

/** What the page will look like, for somebody without a habit: last month, made up. */
function example() {
  const p = shiftPeriod('M', Date.now(), -1); const m = period('M', p);
  const list = ['Up before 7', 'Read ten pages', 'No phone in bed'].map((name, k) => ({ id: `example ${k}`, name, place: k, color: tagColor(TAG_COLORS[k * 3]), since: dayKey(m.start), days: new Set(m.buckets.filter((_, i) => (i * 5 + k * 4) % (7 + k) > 1).map((b) => dayKey(b.start))) }));
  return h('div', { class: 'card example', inert: true, 'aria-hidden': 'true' }, table(list, m, () => {}));
}
/** `redraw` draws the page again, and `openDay(time)` opens a day in the logbook. Gives the tools for the bar and the page itself. */
export function habitsPage(redraw, openDay) {
  keepFocus(); hidePlotTip();
  const list = all();
  if (!list.length) {
    return { tools: [], page: h('div', { class: 'habits' }, h('div', { class: 'habits-new' }, h('h2', {}, 'What do you want to do every day?'), h('p', { class: 'empty' }, 'Each habit gets a row, and each day a square. Click the square on every day that you keep it.'),
      h('button', { class: 'btn primary', onclick: () => habitSheet() }, 'Add a Habit')), h('h3', {}, 'An Example'), example()) };
  }
  const p = period(kind, anchor); const now = Date.now(); const here = now >= p.start && now < p.end;
  const show = (to, t) => { hidePlotTip(); if (to === 'D') { openDay(t); return; } kind = to; anchor = t; redraw(); };
  const step = (n) => show(kind, shiftPeriod(kind, anchor, n));
  const [id, , view] = VIEWS.find(([v]) => v === app.s.settings.habitView) || VIEWS[0];
  return {
    tools: [h('div', { class: 'mid' }, h('div', { class: 'stepper' }, h('button', { 'aria-label': 'Earlier', onclick: () => step(-1) }, icon('left', 13)),
      h('button', { class: 'text', title: 'Go to today', onclick: () => show(kind, now) }, p.label), h('button', { 'aria-label': 'Later', disabled: p.end > now, onclick: () => step(1) }, icon('right', 13))),
    segmented([['M', 'Month'], ['Y', 'Year']], kind, (k) => show(k, here ? now : anchor), 'Period'))],
    page: h('div', { class: 'habits' },
      h('div', { class: 'card' }, table(list, p, show), h('button', { class: 'habit-add', onclick: () => habitSheet() }, icon('plus', 13), 'Add a Habit')),
      h('div', { class: 'habit-head' }, h('h3', {}, kind === 'M' ? 'The Month' : 'The Year'), segmented(VIEWS, id, (v) => cmd('settings', { habitView: v }), 'How to show habits')),
      view(list, p, show, redraw)),
  };
}
