// The tasks of the day with today's habits, and the goals of the week: a small
// popup over its button in the corner of the home screen, for those who want it.
// The logbook keeps what was finished, day by day.
import { cmd, confirmSheet, h, icon, segmented, slideIn, toast } from './ui.js';
import { app, elapsedMs } from './state.js';
import { lines } from './lines.js';
import { habitLines } from './habits.js';
import { askGiveUp } from './home.js';
import { files, goalFiles } from './goal-files.js';
import { sprout } from './cheer.js';
import { swipes } from './swipe.js';
import { goalsOf, isDaily, timeSpent, weekKey } from '../shared/tasks.js';
import { runAt } from '../shared/habits.js';
import { dayKey } from '../shared/ratings.js';
import { addDays, dayStart, fmtDur, shortDate, weekStartOf } from '../shared/stats.js';

let me = null; // the open popup
let tab = 'day'; // or 'week'
let week = null; // any moment in the week on show, or null for this week
let top; let list; let none; let add; let bar; let count; let title;
const rows = lines(() => (tab === 'week' ? 'Goal' : 'Task'), { finished: (_task, at) => sprout(at), beside: spent, more: choices });
const habits = habitLines({ beside: habitToday, more: choices });
let drawnOn = ''; // the day that the list was drawn for

const waiting = () => app.s.tasks.filter((t) => isDaily(t) && !t.done).sort((a, b) => a.created - b.created);
const finished = () => app.s.tasks.filter((t) => isDaily(t) && t.done && !t.away).sort((a, b) => b.done - a.done);
const weekStart = (t = week ?? Date.now()) => weekStartOf(t, app.s.settings.weekStart);

// ---- Sessions on a task ----
const working = (task) => app.s.engine.phase === 'focus' && app.s.engine.taskId === task.id;
let sumOf = () => 0; // how long each task took so far
let todayOf = () => 0; // and each habit since this morning
function addUp() {
  const { sessions, engine } = app.s; const running = elapsedMs() / 1000; const from = dayStart(Date.now());
  sumOf = timeSpent(sessions, engine, running); todayOf = timeSpent(sessions.filter((s) => s.start >= from), engine, running);
}
/** How long the person has spent on it, at the end of its line. */
function spent(task, place) {
  const text = time(sumOf(task), working(task));
  write(place, text, working(task), text && `${text} spent on this so far`);
}
/** A habit begins anew each day, so its line has the time of today, and the days in a row as in the logbook. */
function habitToday(habit, place) {
  const text = time(todayOf(habit), working(habit)); const run = runAt(habit, dayKey(Date.now())); const days = run > 1 && `${run} days`;
  write(place, [text, days].filter(Boolean).join(' · '), working(habit), [text && `${text} spent on this today`, days && `${days} in a row`].filter(Boolean).join('\n'));
}
const time = (sec, now) => (sec >= 60 || now ? fmtDur(sec - (sec % 60), ' ') : '');
function write(place, text, now, title) {
  if (place.textContent !== text) place.textContent = text;
  place.classList.toggle('on', now);
  place.title = now ? 'You are working on this now' : title;
}
/** Each second while the clock runs, and otherwise each minute. */
export function tickTasks() {
  if (!me) return;
  if (drawnOn !== dayKey(Date.now())) refreshTasks(); // midnight: no habit is ticked off any more
  if (!app.s.engine.taskId || app.s.engine.phase !== 'focus') return;
  addUp(); rows.touch(app.s.engine.taskId); habits.touch(app.s.engine.taskId);
}
/** For a task, a goal or a habit. */
function choices(task) {
  if (working(task)) return [['stop', 'Finish Session', askGiveUp]];
  const from = tab === 'week' && !task.done && weekStart() < weekStart(Date.now());
  return [['play', 'Start Session', () => begin(task)], from && ['right', 'Move to This Week', () => cmd('saveTask', { id: task.id, week: weekKey(Date.now(), app.s.settings.weekStart) })]];
}
/** Start a stopwatch for it. If another session is running, ask first. */
function begin(task) {
  const start = () => { me?.close(); return cmd('start', { taskId: task.id }); };
  const { phase, mode, extending } = app.s.engine;
  if (phase !== 'focus') { start(); return; }
  const early = !extending && elapsedMs() / 1000 < app.s.minSaveSec;
  confirmSheet(`Switch to this ${task.name ? 'habit' : 'task'}?`, `Your session ends here${early ? '. It is under five minutes, so it is not saved' : mode === 'stopwatch' || extending ? ' and is saved' : ' and is kept as given up'}. Then a stopwatch starts for “${task.text ?? task.name}”.`, 'Switch', start, { danger: false, cancel: 'Keep Going' });
}

// ---- Asking for attention ----
const HOPS = 3600; // ms it takes
const HIGH = 110; // px, the highest hop in style.css
const ROOM = 24; // px around the hops that count as well
let due = false; let hopAt = 0; let landing; let fall; let mouse = null;
/** The person came back to the home screen, from another page or another app, or a session has ended: the button hops when it can next be seen. */
export function wantHop() { due = true; }
/** Hop a few times like an icon in the Dock, if something is left to do. Never during a session. */
export function hopTasks() {
  if (!due) return;
  due = false;
  if (app.s.engine.phase === 'focus' || !waiting().length || Date.now() - hopAt < HOPS || reachedFor()) return; // or it is at it already
  hopAt = Date.now();
  document.querySelector('.edge.sw')?.replaceWith(tasksButton());
  landing = setTimeout(() => document.querySelector('.edge.sw.hop')?.classList.remove('hop'), HOPS);
  watch();
}
/** Look where the mouse is while the button hops, in every theme and also when no move of the mouse is reported: it may rest there already, or Ripen is the desktop behind another app. */
async function watch() {
  while (document.querySelector('.edge.sw.hop')) {
    const at = await cmd('mouse'); if (at) land(at);
    await new Promise((next) => { setTimeout(next, 60); });
  }
}
/** Whether the mouse is where the button rests, or, with `high`, anywhere up to that far above it. This place stays the same while the button moves. */
function reachedFor(high = HIGH, at = mouse) {
  const b = document.querySelector('.edge.sw'); const room = high ? ROOM : 2;
  if (!at || !b?.offsetParent) return false;
  const home = b.offsetParent.getBoundingClientRect(); const x = at.x - home.left - b.offsetLeft; const y = at.y - home.top - b.offsetTop;
  return x > -room && x < b.offsetWidth + room && y > -high - room && y < b.offsetHeight + room;
}
/** A button in the air is hard to click, so it drops back to its place when the mouse comes for it, and at once if the mouse is there already. */
function land(at = mouse) {
  const b = document.querySelector('.edge.sw.hop');
  if (b && reachedFor(HIGH, at)) {
    const from = getComputedStyle(b).transform;
    clearTimeout(landing); hopAt = 0; b.classList.remove('hop');
    fall = b.animate([{ transform: from }, { transform: 'none' }], { duration: 110, easing: 'ease-in' });
  }
  if (fall?.playState === 'running' && reachedFor(0, at)) fall.finish();
}
window.addEventListener('pointermove', (e) => { mouse = { x: e.clientX, y: e.clientY }; land(); });
for (const [where, gone] of [[document.documentElement, 'pointerleave'], [window, 'blur']]) where.addEventListener(gone, () => { mouse = null; });

// OPEN QUESTION: the number on the button, and its hopping, are only for tasks. Habits come back every day, so with them it would never be quiet in the morning. Should they count too? Then add those of today that are still open to `waiting` for both.
export function tasksButton() {
  const n = waiting().length;
  const since = Date.now() - hopAt; const hops = since < HOPS && app.s.engine.phase !== 'focus' && n > 0; // goes on when the screen is drawn again
  const label = n ? `Tasks, ${n} to do` : 'Tasks';
  return h('button', { class: `round edge sw${hops ? ' hop' : ''}`, style: hops ? { 'animation-delay': `-${since}ms` } : {}, 'aria-label': label, title: label, onclick: tasksPopup }, icon('tasks'), n > 0 && h('small', {}, n > 99 ? '99+' : n));
}

/** Take the finished ones off the list. They stay in the logbook. */
async function clear() {
  const ids = finished().map((t) => t.id);
  await cmd('putTasksAway', { ids });
  toast(ids.length === 1 ? 'Saved in your logbook' : `${ids.length} tasks saved in your logbook`, '', () => cmd('putTasksAway', { ids, away: false }));
}

// ---- Today and the week ----
const calm = matchMedia('(prefers-reduced-motion: reduce)');
function turn(id) { saveNew(); tab = id; week = null; refreshTasks(); add.focus(); }
/** Two fingers sideways lead from one to the other, as they do between two tabs. The list follows them a little. */
let rest;
const settle = () => { clearTimeout(rest); if (me) list.style.transform = ''; };
const swipe = swipes({
  ways: () => (tab === 'day' ? { right: 'week' } : { left: 'day' }),
  follow(to, px) { list.style.transform = `translateX(${to === 'week' ? -px : px}px)`; clearTimeout(rest); rest = setTimeout(settle, 160); },
  take(to) {
    settle(); turn(to);
    if (!calm.matches) for (const x of [list, none]) x.animate([{ transform: `translateX(${to === 'week' ? 46 : -46}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 220, easing: 'cubic-bezier(.2,.9,.25,1)' });
  },
  drop: settle,
});

/** The switch between today and the week, and which week it is. */
let topKey = '';
function drawTop() {
  const start = weekStart(); const now = start === weekStart(Date.now());
  const key = `${tab}|${start}|${now}`;
  if (key === topKey) return; // a click on it survives an update
  topKey = key;
  const at = top.contains(document.activeElement) ? document.activeElement.ariaLabel || document.activeElement.textContent : null;
  const step = (n) => { week = addDays(start, 7 * n); refreshTasks(); };
  const label = `${shortDate(start)} – ${shortDate(addDays(start, 6))}`;
  top.replaceChildren(...[
    segmented([['day', 'Today'], ['week', 'Week']], tab, turn, 'Tasks'),
    tab === 'week' && h('div', { class: 'week-bar' },
      h('button', { 'aria-label': 'The week before', title: 'The week before', onclick: () => step(-1) }, icon('left', 13)),
      now ? h('span', {}, label) : h('button', { class: 'text', title: 'Go to this week', onclick: () => { week = null; refreshTasks(); } }, label),
      h('button', { 'aria-label': 'The week after', title: 'The week after', onclick: () => step(1) }, icon('right', 13)),
      h('button', { class: 'folder', 'aria-label': 'Goal files', title: 'Goal files: import, export, replace or delete', onclick: goalFiles }, icon('folder', 17))),
  ].filter(Boolean));
  if (at) [...top.querySelectorAll('button')].find((b) => (b.ariaLabel || b.textContent) === at)?.focus({ preventScroll: true });
}

/** Goals from more than one file stand under the label of theirs. */
const labels = new Map(); // kept, so that nothing jumps in an update
function byFile(goals) {
  const all = [...files(), { id: null, text: 'Written in Ripen' }]; const home = (t) => (all.some((f) => f.id === t.from) ? t.from : null);
  const used = all.filter((f) => goals.some((t) => home(t) === f.id));
  if (used.length < 2) return goals;
  return used.flatMap((f) => {
    if (!labels.has(f.id)) labels.set(f.id, h('h3', {}));
    const label = labels.get(f.id); if (label.textContent !== f.text) label.textContent = f.text;
    return [label, ...goals.filter((t) => home(t) === f.id)];
  });
}

export function refreshTasks() {
  if (!me) return;
  drawTop(); addUp(); drawnOn = dayKey(Date.now());
  if (tab === 'week') {
    const all = goalsOf(app.s.tasks, weekStart(), app.s.settings.weekStart);
    rows.fill(list, byFile(all));
    if (!all.length && !none.hasChildNodes()) none.append('No goals for this week yet. Write one here, or ', h('button', { onclick: goalFiles }, 'import a file'), ' with many weeks at once.');
  } else {
    const done = finished();
    count.textContent = `${done.length} done`;
    const daily = habits.today(); const mine = [...waiting(), ...(done.length ? [bar, ...done] : [])];
    rows.fill(list, [...daily, ...(daily.length && mine.length ? [title] : []), ...mine]); // without habits there is nothing to tell the tasks from
  }
  none.hidden = tab === 'day' || !!list.children.length;
  list.hidden = !list.children.length;
  add.placeholder = tab === 'week' ? 'Write a goal for the week' : 'Write a task';
  add.ariaLabel = tab === 'week' ? 'New goal' : 'New task';
}

function saveNew() {
  const text = add.value.trim();
  add.value = '';
  return text && cmd('saveTask', { text, ...(tab === 'week' ? { week: weekKey(weekStart(), app.s.settings.weekStart) } : {}) });
}
/** Keep what is being typed. */
export function saveTasks() {
  if (!me) return;
  if (list.contains(document.activeElement)) document.activeElement.blur();
  saveNew();
}

export function tasksPopup() {
  if (me) { me.close(); return; }
  me = {}; week = null; topKey = '';
  top = h('div', { class: 'tasks-top' });
  list = h('div', { class: 'task-list' });
  none = h('p', { class: 'empty' });
  title = h('h3', { class: 'part' }, 'Tasks');
  count = h('span');
  bar = h('div', { class: 'tasks-done' }, count, h('button', { title: 'They stay in your logbook', onclick: clear }, 'Clear'));
  add = h('input', { type: 'text', maxlength: 500,
    onkeydown: async (e) => {
      if (e.key !== 'Enter' || e.isComposing || !add.value.trim()) return;
      const id = await saveNew();
      if (me) rows.boxOf(id)?.scrollIntoView({ block: 'nearest' });
    } });
  slideIn('Tasks', () => [top, list, none, add], { side: 'left tasks', me, onClose: () => { saveTasks(); me = null; rows.clear(); habits.clear(); } });
  me.box.addEventListener('wheel', (e) => { if (!e.ctrlKey) swipe(e.timeStamp, e.deltaX, e.deltaY); }, { passive: true });
  refreshTasks();
  add.focus();
}
