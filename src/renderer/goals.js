// The big goals, such as those of a year. They stay at the top of the logbook
// while the days scroll below, so every visit is a reminder. Each is a record in
// `tasks` with `goal: true`, and the heading is one more, with the id 'goals'.
import { cmd, h, icon } from './ui.js';
import { app } from './state.js';
import { lines } from './lines.js';
import { cheer } from './cheer.js';
import { progressOf, treeOf } from '../shared/skills.js';

export const SURE = 'Are you sure you’re done with this?';
export const planner = { open: null }; // leads to a goal in the skill tree, set by the page that holds both
const rows = lines('Goal', { sure: SURE, finished: cheer, beside: plan });
let tree; let box; let name; let count; let list; let add;

export const goals = () => app.s.tasks.filter((t) => t.goal && t.id !== 'goals').sort((a, b) => a.created - b.created);
const heading = () => app.s.tasks.find((t) => t.id === 'goals')?.text || `${new Date().getFullYear()} Goals`;

export const addGoal = (text) => cmd('saveTask', { text, goal: true, under: heading() });
/** How many of a goal's skills are done, as a button that leads to them in the skill tree. */
function plan(task, place) {
  const at = [...tree.values()].find((s) => s.goal === task.id);
  const { all, done } = at ? progressOf(tree, at.id) : { all: 0 };
  const now = all ? `${done} of ${all}` : task.done ? '' : 'Plan';
  if (place.dataset.now === now) return;
  place.dataset.now = now;
  place.replaceChildren(...(now ? [h('button', { class: all ? 'plan on' : 'plan', title: all ? `${now} skills done. Open the skill tree` : 'Plan it in the skill tree', onclick: () => planner.open(task.id) }, all ? h('i', { style: { '--p': done / all } }) : icon('tree', 13), now)] : []));
}

function build() {
  const rename = () => { const now = name.value.trim(); if (now && now !== heading()) cmd('nameGoals', now); else name.value = heading(); };
  name = h('input', { type: 'text', class: 'goals-name', maxlength: 60, 'aria-label': 'Name of your goals', title: 'Click to rename', onblur: rename, onkeydown: (e) => {
    if (e.isComposing) return;
    if (e.key === 'Enter') name.blur();
    if (e.key === 'Escape') { e.stopPropagation(); name.value = heading(); name.blur(); }
  } });
  count = h('small');
  list = h('div', { class: 'goal-list' });
  add = h('input', { type: 'text', class: 'goal-add', maxlength: 500, 'aria-label': 'New goal', onkeydown: async (e) => {
    if (e.key !== 'Enter' || e.isComposing || !add.value.trim()) return;
    await keep();
    add.scrollIntoView({ block: 'nearest' });
  } });
  box = h('section', { class: 'card goals', 'aria-label': 'Goals' }, h('div', { class: 'goals-top' }, icon('star', 21), name, count), list);
}
function keep() {
  const text = add.value.trim();
  add.value = '';
  return text && addGoal(text);
}

/** The same element each time, so that typing in it goes on through an update. */
export function goalsBox() {
  if (!box) build();
  const all = goals(); const done = all.filter((t) => t.done).length;
  if (document.activeElement !== name) name.value = heading();
  count.textContent = done ? `${done} of ${all.length} done` : '';
  add.placeholder = all.length ? 'Add a goal' : 'Write a big goal, to see it every time you come here';
  tree = treeOf(app.s.skills, app.s.tasks);
  rows.fill(list, [...all, add]);
  return box;
}
/** Keep what is being typed. */
export function saveGoals() {
  if (!box?.isConnected) return;
  if (box.contains(document.activeElement)) document.activeElement.blur();
  keep();
}
