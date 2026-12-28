// Notifications, and the evening's question.
import { Notification } from 'electron';
import { remindAt } from '../shared/evening.js';
import { dayKey } from '../shared/ratings.js';
import { bus, isMac, my, send, settings } from './core.js';
import { fallbackNotice } from './mac.js';
import { showMain } from './windows.js';

const after = (ms) => new Promise((done) => { setTimeout(done, ms); });
export async function notify(title, body, click = showMain, always = false) {
  if (!always && !settings().reminder) return;
  if (my.quiet.on && !my.quiet.wanted) { // Do Not Disturb is about to end, and would hide it
    await Promise.race([my.quiet.busy, after(10000)]);
    await after(400); // macOS needs a moment
  }
  if (!Notification.isSupported()) { if (isMac) fallbackNotice(title, body); return; }
  const n = new Notification({ title, body, silent: true });
  n.on('click', click);
  n.on('failed', () => { if (isMac) fallbackNotice(title, body); });
  n.show();
}
bus.on('phone', ([title, body]) => notify(title, body, showMain, true));
/** Ask for a rating of the day, once, when its time has come. Never during a session, and not on top of its finished card. */
let dusk;
export function evening() {
  clearTimeout(dusk);
  const now = Date.now(); const { phase, completedAt } = my.engine.s;
  const due = remindAt(my.store.data, now);
  if (due === null || phase === 'focus') return; // looked at again after the session, and after any change
  const at = phase === 'done' ? Math.max(due, completedAt + 10 * 60000) : due;
  if (at > now) { dusk = setTimeout(evening, at - now + 50); return; }
  my.store.data.reminded = dayKey(now); my.store.save();
  notify('How was your focus today?', 'Take a moment to rate your day.', () => { showMain(); send('go', 'rating'); }, true);
}

bus.on('changed', evening);
