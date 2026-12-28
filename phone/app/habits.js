// Today's habits: ticked off in a list like the tasks. A tap on the words opens the habit, with the last seven days.
import { db } from './db.js';
import { filler, h, icon, sheet, toast } from './ui.js';
import { put } from './talk.js';
import { DAYS, later } from './ripen/phone-link.js';
import { COLORS, shade } from './ripen/look.js';
import { MOST, habitsOf, markId, runAt } from './ripen/habits.js';
import { dayKey } from './ripen/ratings.js';
import { addDays, dayName, shortDate } from './ripen/stats.js';

const list = h('ul', { class: 'lines' });
const empty = h('p', { class: 'empty' }, 'Something you want to do every day, such as getting up before 7');
export const habits = h('section', { id: 'habits', class: 'card', 'aria-label': 'Habits' },
  h('header', {}, h('h2', {}, 'Habits'), h('button', { class: 'round small', 'aria-label': 'Add a habit', onclick: () => habitSheet() }, icon('plus'))), empty, list);

/** Write a record as the Mac does: a new copy, or only the mark that it is gone. */
const write = (r) => put('habit', { ...r, updatedAt: later(db.habits.find((x) => x.id === r.id)) });
const mark = (habit, day, kept) => write(kept ? { id: markId(day, habit), day, habit } : { id: markId(day, habit), deleted: true });
const run = (a, day) => { const n = runAt(a, day); return n >= DAYS - 1 ? 'Over a year' : n > 1 && `${n} days`; };

function row(a) {
  const today = dayKey(Date.now()); const kept = a.days.has(today); const streak = run(a, today);
  return h('li', { class: kept ? 'kept' : '', style: { '--c': shade(a.color) } },
    h('button', { class: 'tick', role: 'checkbox', 'aria-checked': String(kept), 'aria-label': a.name, onclick: () => { mark(a.id, today, !kept); drawHabits(); } }, icon('check', 16)),
    h('button', { class: 'words', 'aria-label': `Change: ${a.name}`, onclick: () => habitSheet(a) }, a.name),
    streak && h('small', { 'aria-label': `${streak} in a row` }, streak));
}
const fill = filler(list);
export function drawHabits() {
  const all = habitsOf(db.habits); const today = dayKey(Date.now());
  fill(all, (a) => [a.updatedAt, today, a.days.has(today), run(a, today)].join('|'), row);
  empty.hidden = all.length > 0;
}

function remove({ id }) {
  const old = db.habits.find((r) => r.id === id); if (!old || old.deleted) return;
  write({ id, deleted: true }); drawHabits();
  toast('Habit deleted', () => { write(old); drawHabits(); }); // its days are still there
}

function habitSheet(old) {
  const all = habitsOf(db.habits);
  const a = { name: old?.name || '', color: old?.color || COLORS.find((c) => !all.some((x) => x.color.toUpperCase() === c)) || COLORS[all.length % COLORS.length] };
  const week = Array.from({ length: 7 }, (_, i) => addDays(Date.now(), i - 6)).map((t) => ({ t, day: dayKey(t), kept: !!old?.days.has(dayKey(t)) }));
  const error = h('p', { class: 'wrong', role: 'alert', hidden: true });
  sheet(old ? 'Edit Habit' : 'New Habit', (close) => {
    const save = () => {
      const name = a.name.trim();
      error.textContent = !name ? 'Give the habit a name.' : habitsOf(db.habits).some((x) => x.id !== old?.id && x.name.toLowerCase() === name.toLowerCase()) ? 'You already have a habit with that name.' : '';
      error.hidden = !error.textContent; if (error.textContent) return;
      const id = old?.id || crypto.randomUUID(); const now = db.habits.find((r) => r.id === id);
      if (name !== old?.name || a.color !== old?.color) write({ created: Date.now(), ...(now?.deleted ? { created: old.created } : now), id, name, color: a.color });
      for (const d of week) if (d.kept !== !!old?.days.has(d.day)) mark(id, d.day, d.kept);
      close(); drawHabits();
    };
    const color = (c) => h('button', { role: 'radio', 'aria-checked': String(c === a.color), 'aria-label': `Color ${COLORS.indexOf(c) + 1}`, style: { '--c': shade(c) }, onclick: (e) => { a.color = c; for (const b of e.currentTarget.parentNode.children) b.setAttribute('aria-checked', String(b === e.currentTarget)); days.style.setProperty('--c', shade(c)); } });
    const day = (d) => h('button', { role: 'checkbox', 'aria-checked': String(d.kept), 'aria-label': `${dayName(d.t)}, ${shortDate(d.t)}`, onclick: (e) => { d.kept = !d.kept; e.currentTarget.setAttribute('aria-checked', String(d.kept)); } }, h('small', {}, dayName(d.t).slice(0, 1)), h('i', {}, new Date(d.t).getDate()));
    const days = h('div', { class: 'week', role: 'group', 'aria-label': 'The last seven days', style: { '--c': shade(a.color) } }, week.map(day));
    return [
      h('input', { class: 'field', type: 'text', value: a.name, autofocus: !old, placeholder: 'For example, Up before 7', 'aria-label': 'Name of the habit', enterkeyhint: 'done', autocomplete: 'off', maxlength: MOST, oninput: (e) => { a.name = e.target.value; }, onkeydown: (e) => { if (e.key === 'Enter' && !e.isComposing) save(); } }),
      error,
      h('div', { class: 'colors', role: 'radiogroup', 'aria-label': 'Color' }, COLORS.map(color)),
      old && days,
      h('button', { class: 'big', onclick: save }, 'Save'),
      old && h('button', { class: 'big quiet', onclick: () => { close(); remove(old); } }, 'Delete'),
    ];
  });
}
