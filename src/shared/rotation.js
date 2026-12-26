// Themes that change with the time of day. The list holds as many entries as
// the person likes: { at: minutes after midnight, theme: id }.
import { addDays, dayStart } from './stats.js';

export const readRotation = (list) => (Array.isArray(list) ? list : [])
  .filter((e) => e && Number.isInteger(e.at) && e.at >= 0 && e.at < 1440 && typeof e.theme === 'string')
  .map(({ at, theme }) => ({ at, theme })).sort((a, b) => a.at - b.at);

const moment = (day, at) => { const d = new Date(day); d.setHours(0, at, 0, 0); return d.getTime(); };

/** Which entry counts at `now`, since when and until when. The last one of a day goes on into the next morning. */
export function slotAt(list, now) {
  const today = dayStart(now);
  const all = [-1, 0, 1].flatMap((n) => readRotation(list).map((e) => ({ theme: e.theme, since: moment(addDays(today, n), e.at) })));
  if (!all.length) return null;
  const slot = all.findLast((e) => e.since <= now);
  return { ...slot, until: all.find((e) => e.since > now)?.since ?? now + 36e5 };
}
