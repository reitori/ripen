// What rings when a session ends that was started on this phone. A web app can't ring by itself once the phone is
// locked, so the service sends a notification at the right moment. An alarm sounds once: when the notification is on
// its way, the page itself stays silent. The daily reminder to rate the day comes from the service as well, so it needs
// neither this app nor the computer. Rating is done on the computer: nothing about it is ever here or in the service.
import { db, portable, save } from './db.js';
import { fromBase64 } from './ripen/base64.js';
import { themeOf } from './ripen/look.js';
import { call } from './talk.js';

export const can = 'Notification' in window && 'serviceWorker' in navigator && 'PushManager' in window;
// It shows the notifications, and it lets the app open without a connection.
if (!portable && 'serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
/** 'on', 'ask', 'no' (turned down in Settings) or 'never' (this browser can't). */
export const permission = () => (!can ? 'never' : { granted: 'on', denied: 'no' }[Notification.permission] || 'ask');
export const on = () => permission() === 'on' && !!db.signedAt;

// OPEN QUESTION: the reminder comes at 9 PM, also on a day that you have rated already, because the service must not
// know about ratings. Is that all right?
const daily = () => (db.reminds ? { minute: db.remind, zone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' } : null);
const wanted = () => JSON.stringify(daily()); let sending = null;
/** Whether the service still has another time for the reminder, or another time zone after a journey. */
export const changed = () => on() && ![db.signedFor, sending].includes(wanted());

/** Tell the service where to send notifications. Done again now and then, because iOS drops a sign-up at times. */
export async function signUp(force = false) {
  if (permission() !== 'on' || !db.code || !db.key) return false;
  const worker = await navigator.serviceWorker.ready;
  let sub = await worker.pushManager.getSubscription();
  if (sub && db.signedKey !== db.key) { await sub.unsubscribe(); sub = null; } // the service was set up anew
  sub ||= await worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: fromBase64(db.key) });
  if (!force && !changed() && db.signedTo === sub.endpoint && Date.now() - db.signedAt < 864e5) return true;
  const { endpoint, keys: { p256dh, auth } } = sub.toJSON(); const now = wanted();
  sending = now;
  try { await call('phone', { endpoint, p256dh, auth, daily: JSON.parse(now) }); } finally { sending = null; }
  Object.assign(db, { signedKey: db.key, signedTo: endpoint, signedAt: Date.now(), signedFor: now }); save();
  return true;
}
/** Must be called straight from a tap. */
export async function askPermission() {
  if (await Notification.requestPermission() !== 'granted') return false;
  await signUp(true);
  await call('test', {});
  return true;
}
export const test = () => call('test', {});
/** With `tell` false the service has forgotten this phone already. */
export async function signOff(tell = true) {
  const sub = can && await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
  if (!sub) return;
  if (tell) await call('phone', { endpoint: sub.endpoint, off: true }).catch(() => {});
  await sub.unsubscribe();
}

// ---- Without notifications: the bell of the page, while it is open ----
let sound; let source;
/** A page may only play what a tap has allowed. */
export function warmUp() {
  const file = themeOf(db.theme).sound;
  if (on() || (sound && file === source)) return;
  source = file;
  const next = new Audio(file); next.muted = true; sound = next;
  next.play().then(() => { next.pause(); next.currentTime = 0; next.muted = false; }).catch(() => { if (next === sound) sound = null; });
}
export function ring() { if (!on() && sound && !document.hidden) { sound.currentTime = 0; sound.play().catch(() => {}); } }

// ---- The iPhone's own Clock ----
export const SHORTCUT = 'Ripen Alarm';
/** Run the person's shortcut, which starts a timer in Clock. That one rings in Silent mode and in every Focus. The session is sent first, because this leads to another app. */
export function startClock(minutes) {
  setTimeout(() => { location.href = `shortcuts://run-shortcut?name=${encodeURIComponent(SHORTCUT)}&input=text&text=${Math.max(1, Math.round(minutes))}`; }, 150);
}
