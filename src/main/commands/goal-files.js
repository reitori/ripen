// Files of weekly goals: read, brought in, written and deleted (see shared/goal-files.js).
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { compare, readGoals, template, writeGoals } from '../../shared/goal-files.js';
import { isWeekly, timeSpent } from '../../shared/tasks.js';
import { changed, my, settings } from '../core.js';
import { openFile, save } from '../dialogs.js';
import { clean } from './lists.js';

let picked = null; // the goal file that was read and waits for the person's word
const steps = []; // what changes to many goals at once were like before, for Undo
/** Do something to many tasks as one step. Returns the number that brings back what was there. */
function inOneStep(work) {
  const before = new Map(my.store.data.tasks.map((t) => [t.id, t]));
  work();
  steps.push(my.store.data.tasks.filter((t) => before.get(t.id) !== t).map((t) => before.get(t.id) || { id: t.id, deleted: true }));
  changed({ data: true });
  return steps.length - 1;
}
/** The goals of a file that are still on the list, or with null those that were written in Ripen. */
const goalsIn = (file) => my.store.data.tasks.filter((t) => !t.deleted && isWeekly(t) && !t.away && (t.from || null) === (file || null));
/** Take goals away with their file. What was finished stays in the logbook. */
const dropGoals = (list) => { for (const t of list) if (t.done) my.store.upsertTask({ id: t.id, from: null, away: true }); else my.store.deleteTask(t.id); };

export const goalFiles = {
  saveTemplate: () => save('Ripen weekly goals.json', template(Date.now(), settings().weekStart)),
  /** Read a goal file that the person chooses, and say what is in it. Nothing changes before `takeGoals`. */
  async openGoals(into) {
    picked = null;
    const file = await openFile(['json', 'csv', 'txt']);
    if (!file) return null;
    if (fs.statSync(file).size > 5e6) throw new Error('This file is too large to be a list of weekly goals.');
    picked = readGoals(fs.readFileSync(file, 'utf8'), path.basename(file, path.extname(file)));
    const { stay, gone } = compare(into ? goalsIn(into) : [], picked.goals);
    const weeks = picked.goals.map((g) => g.week).sort();
    return { name: picked.name, goals: picked.goals.length, skipped: picked.skipped, from: weeks[0], to: weeks.at(-1), stay: stay.length, gone: gone.length };
  },
  /** Add the goals that were read as a new file called `name`, or put them in the place of those of the file `into`. */
  takeGoals({ name, into }) {
    if (!picked) throw new Error('Choose the file again.');
    const { goals } = picked; const now = Date.now();
    if (into && !my.store.data.tasks.some((t) => t.id === into && t.file && !t.deleted)) throw new Error('That file is no longer there.');
    picked = null;
    return inOneStep(() => {
      const from = into || randomUUID();
      if (!into) my.store.upsertTask({ id: from, file: true, text: clean(name, 60) || 'Weekly goals' }, now);
      const { stay, add, gone } = compare(into ? goalsIn(into) : [], goals);
      dropGoals(gone);
      const at = new Map(goals.map((g, i) => [g, now + i])); // the order in the file
      for (const [g, t] of stay) my.store.upsertTask({ id: t.id, text: g.text, week: g.week, created: at.get(g), done: t.done || g.done });
      for (const g of add) my.store.upsertTask({ id: randomUUID(), text: g.text, week: g.week, from, created: at.get(g), done: g.done, ...(g.minutes ? { extraSec: Math.round(g.minutes * 60) } : {}) }, now);
    });
  },
  exportGoals(file) {
    const name = my.store.data.tasks.find((t) => t.id === file && !t.deleted)?.text || 'My weekly goals';
    const sum = timeSpent(my.store.data.sessions, my.engine.s, my.engine.elapsedMs() / 1000);
    return save(`${name.replace(/[/:\\]/g, '-')}.json`, writeGoals(name, goalsIn(file), (t) => sum(t) / 60, settings().weekStart));
  },
  deleteGoals: (file) => inOneStep(() => { dropGoals(goalsIn(file)); if (file) my.store.deleteTask(file); }),
  undoStep(n) {
    for (const t of steps[n] || []) { my.store.deleteTask(t.id); if (!t.deleted) my.store.upsertTask(t); }
    steps[n] = null;
    changed({ data: true });
  },
};
