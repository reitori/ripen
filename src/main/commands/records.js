// Sessions, tags, and the ratings of a day.
import { randomUUID } from 'node:crypto';
import { TAG_COLORS } from '../../shared/colors.js';
import { dayKey, isDay, isScore, ratingId } from '../../shared/ratings.js';
import { changed, liveTags, my, settings } from '../core.js';
import { clean, remove, restore } from './lists.js';

export const records = {
  saveSession(s) {
    const focusSec = Math.round(Number(s.focusSec));
    if (!Number.isFinite(s.start) || !(s.end > s.start) || !(focusSec > 0)) throw new Error('That time is not valid.');
    if (s.end > Date.now() + 60000) throw new Error('A focus record cannot end in the future.');
    const old = my.store.data.sessions.find((x) => x.id === s.id && !x.deleted);
    my.store.upsertSession({ ...(old ? {} : { mode: 'manual', plannedSec: focusSec }), id: old?.id || randomUUID(), tagId: s.tagId, start: s.start, end: s.end, focusSec, status: s.status === 'abandoned' ? 'abandoned' : 'done', note: clean(s.note, 4000) });
    changed({ data: true });
  },
  note({ id, note }) {
    const old = my.store.data.sessions.find((x) => x.id === id && !x.deleted);
    if (old && old.note !== clean(note, 4000)) { my.store.upsertSession({ id, note: clean(note, 4000) }); changed({ data: true }); }
  },
  deleteSession(id) {
    // Without its session, the card that says it is finished has nothing to show.
    const shown = my.engine.s.phase === 'done' && my.engine.s.sessionId === id;
    if (!remove('sessions', [id])) return false;
    if (shown) my.engine.skipBreak();
    return true;
  },
  restoreSession(id) { if (!restore('sessions', [id])) throw new Error('That session can no longer be brought back.'); },
  saveTag(t) {
    const name = clean(t.name, 40);
    if (!name) throw new Error('Give the tag a name.');
    if (liveTags().some((x) => x.id !== t.id && x.name.toLowerCase() === name.toLowerCase())) throw new Error('You already have a tag with that name.');
    const tag = my.store.upsertTag({
      id: t.id || randomUUID(), name, color: /^#[0-9a-f]{6}$/i.test(t.color) ? t.color : TAG_COLORS[0],
      minutes: Math.min(180, Math.max(5, Math.round(t.minutes) || 25)), archived: !!t.archived,
    });
    if (tag.id === settings().lastTagId) settings().lastMinutes = tag.minutes;
    changed({ data: true });
    return tag.id;
  },
  deleteTag(id) { my.store.deleteTag(id); changed({ data: true }); },
  orderTags(ids) { ids.forEach((id, order) => { if (liveTags().some((t) => t.id === id && t.order !== order)) my.store.upsertTag({ id, order }); }); changed({ data: true }); },
  /** How good the focus on one tag was that day, from 1 to 10. Without a score, the rating is taken away. */
  rate({ day, tagId, score }) {
    if (!isDay(day) || day > dayKey(Date.now())) throw new Error('That day cannot be rated yet.');
    if (score !== null && !isScore(score)) throw new Error('A rating goes from 1 to 10.');
    const id = ratingId(day, tagId);
    my.store.saveRating(score === null ? { id, deleted: true } : { id, day, tagId, score });
    changed({ data: true });
  },
  /** Why the day was good or not. */
  dayNote({ day, note }) {
    if (!isDay(day)) throw new Error('That is not a day.');
    const text = clean(note, 4000);
    my.store.saveRating(text ? { id: day, day, note: text } : { id: day, deleted: true });
    changed({ data: true });
  },
};
