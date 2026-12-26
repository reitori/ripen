// The task list: a small popup over its button in the corner of the home
// screen. It has nothing to do with the timer, and it is there only for those
// who want it. The logbook keeps what was finished, day by day.
import { cmd, h, icon, slideIn, toast } from './ui.js';
import { app } from './state.js';
import { lines } from './lines.js';
import { sprout } from './cheer.js';

let me = null; // the open popup
let list; let add; let bar; let count;
const rows = lines('Task', { finished: (_task, at) => sprout(at) });

const waiting = () => app.s.tasks.filter((t) => !t.goal && !t.done).sort((a, b) => a.created - b.created);
const finished = () => app.s.tasks.filter((t) => !t.goal && t.done && !t.away).sort((a, b) => b.done - a.done);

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

export function refreshTasks() {
  if (!me) return;
  const done = finished();
  count.textContent = `${done.length} done`;
  rows.fill(list, [...waiting(), ...(done.length ? [bar, ...done] : [])]);
  list.hidden = !list.children.length;
}

/** Keep what is being typed. */
export function saveTasks() {
  if (!me) return;
  if (list.contains(document.activeElement)) document.activeElement.blur();
  if (add.value.trim()) { cmd('saveTask', { text: add.value }); add.value = ''; }
}

export function tasksPopup() {
  if (me) { me.close(); return; }
  me = {};
  list = h('div', { class: 'task-list' });
  count = h('span');
  bar = h('div', { class: 'tasks-done' }, count, h('button', { title: 'They stay in your logbook', onclick: clear }, 'Clear'));
  add = h('input', { type: 'text', maxlength: 500, placeholder: 'Write a task', 'aria-label': 'New task',
    onkeydown: async (e) => {
      if (e.key !== 'Enter' || e.isComposing || !add.value.trim()) return;
      const text = add.value;
      add.value = '';
      await cmd('saveTask', { text });
      const last = waiting().at(-1);
      if (me && last) rows.boxOf(last.id)?.scrollIntoView({ block: 'nearest' });
    } });
  slideIn('Tasks', () => [h('h2', {}, 'Tasks'), list, add], { side: 'left tasks', me, onClose: () => { saveTasks(); me = null; rows.clear(); } });
  refreshTasks();
  add.focus();
}
