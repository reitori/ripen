// The latest snapshot from the main process, plus a few lookups.
import { tagColor } from './theme.js';

export const app = { s: null };
const NONE = { id: null, name: 'Focus', color: '#6F7482' };
const shown = (t) => ({ ...t, color: tagColor(t.color) });
export const tagOf = (id) => shown(app.s.tags.find((t) => t.id === id) || NONE);
export const activeTags = () => app.s.tags.filter((t) => !t.deleted && !t.archived).sort((a, b) => a.order - b.order).map(shown);
export const archivedTags = () => app.s.tags.filter((t) => !t.deleted && t.archived).sort((a, b) => a.order - b.order).map(shown);

export function elapsedMs(e = app.s.engine) {
  return e.startedAt ? Math.max(0, (e.pausedAt ?? Date.now()) - e.startedAt - e.pausedMs) : 0;
}
/** The number on the clock, in seconds, with a plus sign when over time. */
export function clock(e = app.s.engine) {
  const sec = elapsedMs(e) / 1000;
  if (e.phase === 'break') return { sec: Math.max(0, Math.ceil(e.breakSec - sec)) };
  if (e.phase === 'focus' && e.extending) return { sec: Math.floor(sec - e.plannedSec), plus: true };
  if (e.phase === 'focus' && e.mode === 'stopwatch') return { sec: Math.floor(sec) };
  if (e.phase === 'focus') return { sec: Math.max(0, Math.ceil(e.plannedSec - sec)) };
  return { sec: app.s.settings.lastMode === 'stopwatch' ? 0 : app.s.settings.lastMinutes * 60 };
}
