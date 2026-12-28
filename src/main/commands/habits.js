// Habits and the days on which they were kept (see shared/habits.js).
import { randomUUID } from 'node:crypto';
import { TAG_COLORS } from '../../shared/colors.js';
import { MOST, markId } from '../../shared/habits.js';
import { dayKey, isDay } from '../../shared/ratings.js';
import { changed, my } from '../core.js';
import { clean, remove, restore } from './lists.js';

export const habits = {
  /** Add a habit, or change its name or color. */
  saveHabit({ id, name, color }) {
    const old = my.store.data.habits.find((r) => r.id === id && !r.deleted);
    if (id && !old) return; // deleted on another Mac in the meantime
    const text = clean(name, MOST);
    if (!text) throw new Error('Give the habit a name.');
    if (my.store.data.habits.some((r) => !r.deleted && r.name && r.id !== id && r.name.toLowerCase() === text.toLowerCase())) throw new Error('You already have a habit with that name.');
    my.store.saveHabit({ created: Date.now(), ...old, id: id || randomUUID(), name: text, color: /^#[0-9a-f]{6}$/i.test(color) ? color : old?.color || TAG_COLORS[0] });
    changed({ data: true });
  },
  /** Say whether a habit was kept on a day. */
  markHabit({ habit, day, kept }) {
    if (!isDay(day) || day > dayKey(Date.now())) throw new Error('That day hasn’t come yet.');
    if (!my.store.data.habits.some((r) => r.id === habit && !r.deleted)) return; // deleted on another Mac in the meantime
    const id = markId(day, habit);
    my.store.saveHabit(kept ? { id, day, habit } : { id, deleted: true });
    changed({ data: true });
  },
  /** Its days stay in the list, so Undo brings it back whole. */
  deleteHabit: (id) => remove('habits', [id]) > 0,
  restoreHabit: (id) => restore('habits', [id]),
};
