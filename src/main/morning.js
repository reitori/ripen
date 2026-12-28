// The morning block: for a while after a night's rest, distracting pages are closed (see links.js).
import { powerMonitor } from 'electron';
import { startsMorning } from '../shared/morning.js';
import { dayKey } from '../shared/ratings.js';
import { fmtTime } from '../shared/stats.js';
import { canLinks, changed, inState, my, settings } from './core.js';
import { notify } from './notices.js';

let usedAt = 0; let usedSaved = 0; let away = false; // `away` while the Mac sleeps or is locked, because it can wake for a moment by itself
export const morningEnd = () => (my.store.data.morning?.at || 0) + settings().morningMinutes * 60000;
export const shut = () => settings().morning && Date.now() < morningEnd();
/** Notice when the Mac is used, and whether that starts the day. */
export function wake() {
  if (!settings().morning || !canLinks) { usedAt = 0; return; }
  const now = Date.now();
  usedAt ||= my.store.data.usedAt || now;
  if (away || powerMonitor.getSystemIdleTime() > 30) return;
  if (startsMorning({ used: usedAt, day: my.store.data.morning?.day }, now)) {
    my.store.data.morning = { day: dayKey(now), at: now };
    changed();
    notify('Good morning', `Distracting pages are blocked until ${fmtTime(morningEnd(), settings().hour24)}.`);
  }
  usedAt = now;
  if (now - usedSaved > 10 * 60000) restNow();
}
/** Remember when the Mac was last used, for after a restart. */
export function restNow() {
  if (!settings().morning || !usedAt) return;
  usedSaved = Date.now(); my.store.data.usedAt = usedAt;
  try { my.store.save(); } catch { /* it is only an estimate */ }
}
/** The Mac goes to sleep or is locked, or is back. */
export function gone(yes) { away = yes; if (yes) restNow(); }
/** The switch in Settings. An old time from before it was off is not a rest. */
export function morningSwitched(on) { usedAt = on ? Date.now() : 0; }

inState(() => ({ morningUntil: shut() ? morningEnd() : null }));
