// Keeping in step with iCloud Drive and Apple's Calendar.
import { bus, inState, my, settings, share, tagName } from './core.js';
import { syncCalendar, syncDrive } from './mac.js';
import { drive } from './system.js';

const sync = { icloud: null, calendar: null, icloudAt: null, calendarAt: null };
let syncTimer = null; let calendarBusy = null; let calendarAgain = false;
export function queueSync() { clearTimeout(syncTimer); syncTimer = setTimeout(() => { syncNow(); }, 1500); }
export function driveSync() {
  if (!settings().icloud) return;
  try {
    const got = syncDrive(my.store, drive.dir, drive.missing);
    sync.icloud = null; sync.icloudAt = Date.now();
    if (got) { my.store.save(); my.phone?.queue(); } // what another Mac has changed is news for the phone too
  } catch (e) { sync.icloud = e.message; }
  share();
}
async function calSync() {
  if (!settings().calendarSync) return;
  if (calendarBusy) { calendarAgain = true; return; }
  calendarBusy = tellCalendar(); await calendarBusy; calendarBusy = null;
  share();
  if (calendarAgain && !my.quitting) { calendarAgain = false; await calSync(); }
}
async function tellCalendar() {
  try {
    await syncCalendar(my.store, tagName);
    sync.calendar = null; sync.calendarAt = Date.now();
  } catch (e) {
    sync.calendar = /not allowed|-1743/i.test(e.message)
      ? 'Allow Ripen to use Calendar in System Settings > Privacy & Security > Automation.' : e.message;
  }
}
export async function syncNow() { clearTimeout(syncTimer); syncTimer = null; driveSync(); await calSync(); }
/** Ripen is about to quit. The last change still goes to iCloud Drive, and Calendar may finish what it is adding, because Ripen would add it again otherwise. Null if there is nothing to wait for. */
export function lastSync() {
  if (syncTimer) { clearTimeout(syncTimer); syncTimer = null; driveSync(); }
  return calendarBusy;
}

inState(() => ({ sync }));
bus.on('changed', ({ data }) => { if (data) queueSync(); });
