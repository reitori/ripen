// The big goals, such as those of a year. They stay at the top of the logbook
// while the days scroll below, so every visit is a reminder. Each is a record in
// `tasks` with `goal: true`, and the heading is one more, with the id 'goals'.
import { cmd, h, icon } from './ui.js';
import { app } from './state.js';
import { lines } from './lines.js';
import { cheer } from './cheer.js';

const rows = lines('Goal', { sure: 'Are you sure you’re done with this?', finished: cheer });
let box; let name; let count; let list; let add;

const goals = () => app.s.tasks.filter((t) => t.goal && t.id !== 'goals').sort((a, b) => a.created - b.created);
const heading = () => app.s.tasks.find((t) => t.id === 'goals')?.text || `${new Date().getFullYear()} Goals`;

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
  return text && cmd('saveTask', { text, goal: true, under: heading() });
}

/** The same element each time, so that typing in it goes on through an update. */
export function goalsBox() {
  if (!box) build();
  const all = goals(); const done = all.filter((t) => t.done).length;
  if (document.activeElement !== name) name.value = heading();
  count.textContent = done ? `${done} of ${all.length} done` : '';
  add.placeholder = all.length ? 'Add a goal' : 'Write a big goal, to see it every time you come here';
  rows.fill(list, [...all, add]);
  return box;
}
/** Keep what is being typed. */
export function saveGoals() {
  if (!box?.isConnected) return;
  if (box.contains(document.activeElement)) document.activeElement.blur();
  keep();
}
