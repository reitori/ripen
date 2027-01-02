// Starting and ending sessions and breaks.
import { subject } from '../../shared/tasks.js';
import { liveTags, my, settings } from '../core.js';

export const timer = {
  start({ tagId, minutes, mode, taskId } = {}) {
    if (taskId && !mode) { timer.startTask(taskId); return; }
    if (taskId && !subject(taskId, my.store.data)) throw new Error('That task is no longer there.');
    const s = settings();
    const id = tagId ?? s.lastTagId;
    const tag = liveTags().find((t) => t.id === id) || liveTags().find((t) => !t.archived);
    const m = Math.min(180, Math.max(1, Number(minutes ?? s.lastMinutes) || 25));
    const how = mode ?? s.lastMode;
    Object.assign(s, { lastTagId: tag?.id ?? null, lastMode: how, ...(how === 'countdown' ? { lastMinutes: m } : {}) });
    my.engine.start({ tagId: tag?.id ?? null, minutes: m, mode: how, taskId });
  },
  /** Start a stopwatch for a task, a weekly goal or a habit. A session that is running ends first, and is kept as if the person had stopped it. */
  startTask(id) {
    if (!subject(id, my.store.data)) throw new Error('That is no longer there.');
    if (my.engine.s.phase === 'focus') my.engine.finish();
    // OPEN QUESTION: a session needs a tag, so this takes the tag of the task's last session, or else the one chosen on the home screen. Should a task have a tag of its own?
    const last = my.store.data.sessions.filter((s) => s.taskId === id && !s.deleted).sort((a, b) => b.start - a.start)[0];
    const tag = liveTags().find((t) => t.id === last?.tagId && !t.archived) || liveTags().find((t) => t.id === settings().lastTagId) || liveTags().find((t) => !t.archived);
    my.engine.start({ tagId: tag?.id ?? null, mode: 'stopwatch', taskId: id });
  },
  pause: () => my.engine.pause(), resume: () => my.engine.resume(),
  giveUp: () => my.engine.giveUp(), finish: () => my.engine.finish(),
  extend: () => my.engine.extend(), startBreak: () => my.engine.startBreak(), skipBreak: () => my.engine.skipBreak(),
};
