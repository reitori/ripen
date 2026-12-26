// The start of the day, for the morning block: the first use of the Mac between 4 AM
// and 2 PM that comes after a real rest. After a night at the Mac there was no rest,
// so nothing starts. It happens once a day.
import { dayKey } from './ratings.js';

export const REST = 4 * 3600000;
export const [MIN_MORNING, MAX_MORNING] = [5, 180];
/** `used` is the last time the Mac was used before `now`, and `day` the last day that had its morning. */
export function startsMorning({ used, day }, now) {
  const hour = new Date(now).getHours();
  return now - used >= REST && hour >= 4 && hour < 14 && day !== dayKey(now);
}
