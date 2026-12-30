// Everything that can be ticked off is a record in one list, `tasks`:
//   a task of the day   { id, text }
//   a weekly goal       { id, text, week: '2027-01-03', from: the id of the goal file it came with }
//   a goal file         { id, text: its label, file: true } (see goal-files.js)
//   a big goal          { id, text, goal: true }, and their heading, with the id 'goals'
// Each also has `created`, `done` (a time or null), `away` (off the list, but still in the logbook) and `updatedAt`.
// The time spent on one is never saved with it: it is the sum of the sessions that carry its id as `taskId`, so it
// stays right when a session is changed or deleted. `extraSec` is time without a session, from a file or too short for one.
import { addDays, weekStartOf } from './stats.js';
import { dayKey, dayTime } from './ratings.js';

export const isDaily = (t) => !t.goal && !t.week && !t.file;
export const isWeekly = (t) => !!t.week;

/** The first moment of the week that a day such as '2027-01-03' stands for. Saturday, Sunday and Monday each begin a week somewhere, so they mean the week that lies mostly after them. A goal therefore stays in its week when Week Starts On is changed. */
export function weekOf(day, first = 0) {
  const t = dayTime(day);
  return weekStartOf([6, 0, 1].includes(new Date(t).getDay()) ? addDays(t, 3) : t, first);
}
/** The day that is saved with a goal of the week around `t`. */
export const weekKey = (t, first = 0) => dayKey(weekStartOf(t, first));

/** The goals of one week in the order they were written, those still to do first. */
export function goalsOf(tasks, week, first = 0) {
  return tasks.filter((t) => isWeekly(t) && !t.away && weekOf(t.week, first) === week)
    .sort((a, b) => !!a.done - !!b.done || a.created - b.created);
}

/** What a session was started from, by its `taskId`, with its words in `text`: a task, a goal, or a habit from shared/habits.js. */
export function subject(id, { tasks, habits }) {
  const r = id && (tasks.find((t) => t.id === id && !t.deleted) || habits.find((a) => a.id === id && a.name && !a.deleted));
  return r ? { ...r, text: r.text ?? r.name } : undefined;
}

/** How long each task took so far, as a function of the task. The running session counts with the `running` seconds it has. */
export function timeSpent(sessions, engine = null, running = 0) {
  const live = engine?.phase === 'focus' ? engine.sessionId : null; // with Keep Going, an earlier part of it is saved already
  const sec = new Map();
  const add = (id, n) => sec.set(id, (sec.get(id) || 0) + n);
  for (const s of sessions) if (s.taskId && !s.deleted && s.id !== live) add(s.taskId, s.focusSec);
  if (live && engine.taskId) add(engine.taskId, running);
  return (task) => (sec.get(task.id) || 0) + (task.extraSec || 0);
}
