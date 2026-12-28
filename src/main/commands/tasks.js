// Tasks, weekly goals and big goals. See shared/tasks.js for the kinds.
import { randomUUID } from 'node:crypto';
import { isDay } from '../../shared/ratings.js';
import { changed, my } from '../core.js';
import { clean, remove, restore } from './lists.js';

export const tasks = {
  /** Add a task or a goal, or change the text of one, its `week` or whether it is done. The first big goal also keeps the heading it was written `under`. See shared/tasks.js for the kinds. */
  saveTask({ id, text, done, goal, under, week }) {
    const old = my.store.data.tasks.find((x) => x.id === id && !x.deleted);
    if (id && !old) return; // deleted on another Mac in the meantime
    const words = text === undefined ? old?.text : clean(text, 500);
    if (!words) throw new Error('Write something first.');
    const own = id || randomUUID();
    my.store.upsertTask({ id: own, text: words, ...(goal && !id ? { goal: true } : {}), ...(isDay(week) ? { week } : {}), ...(done === undefined ? {} : { done: done ? Date.now() : null, away: false }) });
    if (goal && under && !my.store.data.tasks.some((x) => x.id === 'goals' && !x.deleted)) my.store.upsertTask({ id: 'goals', text: clean(under, 60), goal: true });
    changed({ data: true });
    return own;
  },
  nameGoals(name) {
    const text = clean(name, 60);
    if (text) my.store.upsertTask({ id: 'goals', text, goal: true });
    changed({ data: true });
  },
  /** Take finished tasks off the list, or put them back on it. The logbook keeps them either way. */
  putTasksAway({ ids, away = true }) {
    for (const t of my.store.data.tasks) if (ids.includes(t.id) && !t.deleted && t.done) my.store.upsertTask({ id: t.id, away });
    changed({ data: true });
  },
  deleteTasks: (ids) => remove('tasks', ids),
  restoreTasks: (ids) => restore('tasks', ids),
};
