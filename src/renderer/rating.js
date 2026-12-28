// The logbook above the timer. It starts with the day on show, where each kind of
// session is rated from 1 to 10 and a note says why the day was good or not. The
// days before it stand below, the newest first. The box with all of this has its own
// scroller, and a swipe anywhere outside it leads back to the timer.
import { cmd, h, icon, roundButton, toast } from './ui.js';
import { app, elapsedMs, tagOf } from './state.js';
import { listLook, pieceImg } from './pieces.js';
import { backdrop, many } from './theme.js';
import { deck, lay } from './deck.js';
import { goalsBox, planner, saveGoals } from './goals.js';
import { habitRow, habitsPage, openHabits } from './habits.js';
import { draw as drawSkills, saveSkills, scrollSkills, showGoal, skillsAtEnd, skillsAtLeft, skillsPage } from './skills.js';
import { addDays, dayName, dayStart, fmtDur, period, shiftPeriod, shortDate, weekStartOf } from '../shared/stats.js';
import { byDay, dayKey, dayTime, dayToRate, fmtMean, toRate } from '../shared/ratings.js';
import { timeSpent } from '../shared/tasks.js';

const SCALE = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const PAGE = 30; // days that are read back at a time
let tab = 'log'; // or 'habits' or 'skills', the skill tree, which share the place above the timer
let anchor = Date.now();
let shown = PAGE;
let draft = { day: null, text: '', saved: '' };
let key = '';
let place; // how far the logbook is scrolled, to come back to from the skill tree

export function openRating() { anchor = dayToRate(app.s.sessions, app.s.ratings, Date.now()); shown = PAGE; key = ''; place = undefined; openHabits(); }
/** Open the logbook on the day of `t`, from another page. */
export function openDay(t, go) { tab = 'log'; go('rating'); anchor = t; drawRating(go); }
/** Choose which of the three pages is shown the next time this one is drawn. */
export function pickTab(id) { if (tab !== id) saveRating(); tab = id; }
/** Keep everything that is being typed here. */
export function saveRating() { saveDayNote(); saveGoals(); saveSkills(); }
/** The logbook is above the timer, so its lower end leads back, and so do those of the pages next to it. `over` is what is under the pointer: beside the box, any place does. */
export function atEnd(over) {
  if (tab === 'skills') return skillsAtEnd();
  const s = document.querySelector('#rating .on .scroll');
  if (over && !s?.contains(over)) return true;
  return !s || s.scrollHeight - s.clientHeight - s.scrollTop < 24;
}
export function scrollRating(by) { if (tab === 'skills') scrollSkills(by); else document.querySelector('#rating .on .scroll').scrollBy(0, by); }
function saveDayNote() {
  if (!draft.day || draft.text === draft.saved) return;
  draft.saved = draft.text;
  cmd('dayNote', { day: draft.day, note: draft.text });
}

const dot = (id) => h('i', { class: 'dot', style: { background: tagOf(id).color } });
const longDay = (t) => `${dayName(t)}, ${shortDate(t)}`;

// ---- One day ----------------------------------------------------------------
/** Ten steps, filled up to the score. The same step again takes the score away. */
function scale(day, tag, score) {
  const rate = (n) => cmd('rate', { day, tagId: tag.id, score: n });
  const keys = (e) => {
    const n = { ArrowRight: Math.min(10, (score || 0) + 1), ArrowLeft: Math.max(1, (score || 2) - 1), Backspace: null, 0: 10 }[e.key] ?? (/^[1-9]$/.test(e.key) ? +e.key : undefined);
    if (e.key !== 'Backspace' && n === undefined) return;
    e.preventDefault();
    if (n !== score) rate(e.key === 'Backspace' ? null : n);
  };
  return h('div', { class: 'scale', role: 'radiogroup', 'aria-label': `Rating for ${tag.name}`, 'data-tag': tag.id ?? '', style: { '--c': tag.color }, onkeydown: keys },
    SCALE.map((n) => h('button', { role: 'radio', 'aria-checked': String(n === score), tabindex: n === (score || 1) ? '0' : '-1', class: n < score ? 'in' : n === score ? 'in on' : '', onclick: () => rate(n === score ? null : n) }, n)));
}
function piecesOf(sessions) {
  const list = [...sessions].sort((a, b) => (a.status === 'done' ? 0 : 1) - (b.status === 'done' ? 0 : 1));
  return h('span', { class: 'mini-pieces' }, list.slice(0, 6).map((s) => pieceImg(s.status, 18, listLook(s))), list.length > 6 && h('em', {}, `+${list.length - 6}`));
}
/** The tasks that were finished on each day. They stay here after they are cleared from the list. */
function tasksByDay() {
  const days = new Map();
  for (const t of app.s.tasks) if (t.done && !t.goal) { const k = dayKey(t.done); if (!days.has(k)) days.set(k, []); days.get(k).push(t); }
  for (const list of days.values()) list.sort((a, b) => a.done - b.done);
  return days;
}
async function forget(id) { if (await cmd('deleteTasks', [id])) toast('Task deleted', '', () => cmd('restoreTasks', [id])); }
function doneTasks(list) {
  const sumOf = timeSpent(app.s.sessions, app.s.engine, elapsedMs() / 1000);
  return [h('h3', {}, 'Tasks Finished'), h('div', { class: 'card did' }, list.map((t) => h('div', {}, icon('check', 13), h('span', {}, t.text), sumOf(t) >= 60 && h('small', {}, fmtDur(sumOf(t), ' ')), h('button', { 'aria-label': 'Delete', title: 'Delete', onclick: () => forget(t.id) }, icon('close', 12)))))];
}

function dayPage(p, days, did, show) {
  const day = dayKey(p.start);
  const today = dayStart(Date.now());
  const mine = days.get(day);
  const rows = toRate(app.s.sessions, mine?.scores, p.start, p.end);
  const isToday = p.start === today;
  if (draft.day !== day) { saveDayNote(); draft = { day, text: mine?.note || '', saved: mine?.note || '' }; } else if (draft.text === draft.saved) draft.text = draft.saved = mine?.note || '';
  const rated = mine?.scores.size || 0;
  const first = weekStartOf(p.start, app.s.settings.weekStart);
  const week = Array.from({ length: 7 }, (_, i) => addDays(first, i));
  return h('div', { class: 'rate' }, habitRow(day, () => { openHabits(p.start); turn('habits'); }),
    h('section', { class: 'ask' }, h('h2', {}, `How was your focus ${isToday ? 'today' : `on ${longDay(p.start)}`}?`),
      rows.length > 0 && h('p', { class: 'empty' }, '1 is scattered and 10 is your very best. Click a number again to clear it.'),
      rows.length ? rows.map((r) => {
        const tag = tagOf(r.tagId);
        return h('div', { class: 'card rate-row' }, h('div', { class: 'line' }, h('b', {}, dot(r.tagId), tag.name), r.sec > 0 && h('small', {}, fmtDur(r.sec, ' ')), piecesOf(r.sessions)), scale(day, tag, mine?.scores.get(r.tagId)));
      }) : h('div', { class: 'card' }, h('p', { class: 'empty center' }, isToday ? 'Finish a session today and you can rate it here.' : `No ${many()} grew on this day, so there is nothing to rate.`)),
      did.has(day) && doneTasks(did.get(day))),
    h('section', { class: 'beside' },
      h('div', { class: 'card day-score' }, h('span', { class: 'label' }, 'Day Score'), rated ? h('strong', {}, fmtMean(mine.mean), h('small', {}, 'of 10')) : h('strong', { class: 'none' }, 'Not rated yet'),
        h('p', { class: 'empty' }, !rated ? 'The average of your ratings for the day.' : rated < rows.length ? `${rated} of ${rows.length} rated so far` : `The average of ${rated} rating${rated === 1 ? '' : 's'}`)),
      h('label', { class: 'card day-note' }, h('b', {}, 'What made it a good day, or not?'),
        h('textarea', { id: 'day-note', maxlength: 4000, placeholder: 'For example: slept well, phone in another room.', value: draft.text, oninput: (e) => { draft.text = e.target.value; }, onchange: saveDayNote })),
      h('div', { class: 'card' }, h('div', { class: 'week' }, week.map((d) => {
        const it = days.get(dayKey(d));
        const did = toRate(app.s.sessions, null, d, addDays(d, 1)).length > 0;
        const state = it?.mean ? `rated ${fmtMean(it.mean)}` : did ? 'not rated yet' : 'no sessions';
        return h('button', { class: `${d === p.start ? 'on' : ''}${it?.mean ? '' : did ? ' open' : ' none'}`, disabled: d > today, title: `${longDay(d)}: ${state}`, 'aria-label': `${longDay(d)}: ${state}`, onclick: () => show(d) },
          h('small', {}, dayName(d)), h('b', {}, it?.mean ? fmtMean(it.mean) : ''));
      })))));
}

// ---- The days before ----------------------------------------------------------
function entry(d, sec, did, show) {
  return h('button', { class: 'entry', title: 'Open this day', onclick: () => show(d.start) },
    h('span', { class: 'date' }, h('small', {}, dayName(d.start)), h('b', {}, new Date(d.start).getDate())),
    h('span', { class: 'grow' }, d.note && h('p', {}, d.note),
      h('span', { class: 'scores' }, [...d.scores].sort((a, b) => b[1] - a[1]).map(([id, n]) => h('span', {}, dot(id), tagOf(id).name, h('b', {}, n))), sec > 0 && h('small', {}, `${fmtDur(sec, ' ')} of focus`)),
      did && h('span', { class: 'scores ticks' }, did.map((t) => h('span', {}, icon('check', 10), t.text)))),
    h('strong', {}, d.mean !== null && fmtMean(d.mean)));
}
/** Every day before `until` that has a rating, a note or a finished task, month by month, the newest first. */
function before(days, did, until, show, more) {
  const all = [...days.values()].filter((d) => d.start < until && (d.mean !== null || d.note || did.has(d.day))).sort((a, b) => b.start - a.start);
  if (!all.length) return null;
  const list = all.slice(0, shown);
  const sec = new Map();
  for (const s of app.s.sessions) if (s.start >= list.at(-1).start && s.start < until) { const k = dayKey(s.start); sec.set(k, (sec.get(k) || 0) + s.focusSec); }
  const months = [];
  for (const d of list) {
    const { start, label } = period('M', d.start);
    if (months.at(-1)?.start !== start) months.push({ start, label, days: [] });
    months.at(-1).days.push(d);
  }
  return h('section', { class: 'log', 'aria-label': 'Earlier days' },
    months.map((m) => [h('h3', {}, m.label), h('div', { class: 'card' }, m.days.map((d) => entry(d, sec.get(d.day), did.get(d.day), show)))]),
    all.length > list.length && h('button', { class: 'wide', onclick: more }, 'Show Earlier Days'));
}

// ---- The page -------------------------------------------------------------------
let pages; let leave = () => {};
const FILL = { log: drawLog, habits: drawHabits, skills: drawTree };
const ORDER = Object.keys(FILL);
const turn = (id) => { pickTab(id); drawRating(leave); };
/** The three pages beside each other, for swipes in app.js. The tree can be moved sideways itself, so it only gives way at its left edge. */
export const ratingTabs = {
  beside: () => ({ left: (tab !== 'skills' || skillsAtLeft()) && ORDER[ORDER.indexOf(tab) - 1], right: ORDER[ORDER.indexOf(tab) + 1] }),
  follow: (id, px) => pages.follow(id, px), drop: () => pages?.drop(), turn,
};
export function drawRating(go) {
  const root = document.getElementById('rating');
  leave = go;
  planner.open = (id) => { turn('skills'); showGoal(id); };
  pages ||= deck({ label: 'Above the timer', list: [['log', 'book', 'Logbook'], ['habits', 'table', 'Habits'], ['skills', 'tree', 'Skill Tree']], turn, fill: (id, pane) => FILL[id](pane) });
  lay(root, [backdrop('rating'), pages.tabs], pages.box);
  pages.show(tab);
}
const bar = (...more) => h('div', { class: 'bar' }, roundButton('down', 'Back to timer', () => leave('home')), ...more);
function drawTree(pane) {
  const { box, tools } = skillsPage();
  lay(pane, [bar(tools)], box);
  drawSkills();
}
function drawHabits(pane) {
  const top = pane.querySelector('.scroll')?.scrollTop || 0;
  const { tools, page } = habitsPage(() => drawRating(leave), (t) => { anchor = t; turn('log'); });
  const area = h('div', { class: 'scroll boxed' }, page);
  lay(pane, [bar(tools)], area);
  area.scrollTop = top;
}
function drawLog(pane) {
  const p = period('D', anchor);
  const redraw = () => drawRating(leave);
  const show = (t) => { saveDayNote(); anchor = t; redraw(); };
  const step = (n) => show(shiftPeriod('D', anchor, n));
  const now = Date.now();
  const isToday = now >= p.start && now < p.end;

  // Keep the place, the cursor and the button that was just pressed.
  const at = document.activeElement;
  const note = at?.id === 'day-note' ? [at.selectionStart, at.selectionEnd] : null;
  const tag = pane.contains(at) ? at.closest('.scale')?.dataset.tag : undefined;
  const top = key === p.start ? pane.querySelector('.scroll')?.scrollTop ?? place : undefined;
  key = p.start;

  const days = byDay(app.s.ratings);
  const did = tasksByDay();
  for (const day of did.keys()) if (!days.has(day)) days.set(day, { day, start: dayTime(day), scores: new Map(), note: '', mean: null });
  const page = dayPage(p, days, did, show);
  const more = () => { shown += PAGE; redraw(); };
  const area = h('div', { class: 'scroll boxed', onscroll: () => { place = area.scrollTop; } }, page, before(days, did, p.start, show, more));
  const above = [bar(h('div', { class: 'mid' }, h('div', { class: 'stepper' }, h('button', { 'aria-label': 'Earlier', onclick: () => step(-1) }, icon('left', 13)),
    h('button', { class: 'text', title: 'Go to today', onclick: () => show(now) }, `${longDay(p.start)}${isToday ? ', Today' : ''}`), h('button', { 'aria-label': 'Later', disabled: p.end > now, onclick: () => step(1) }, icon('right', 13)))),
    !isToday && h('div', { class: 'end' }, h('button', { class: 'filter', onclick: () => show(now) }, 'Back to Today')))];
  lay(pane, above, goalsBox(), [area]);
  area.scrollTop = top ?? 0;
  if (note) { const t = document.getElementById('day-note'); t?.focus({ preventScroll: true }); t?.setSelectionRange(...note); }
  if (tag !== undefined) [...pane.querySelectorAll('.scale')].find((s) => s.dataset.tag === tag)?.querySelector('[tabindex="0"]').focus({ preventScroll: true });
}
