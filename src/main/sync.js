// Keeping in step with iCloud Drive and Apple's Calendar.
import { bus, inState, my, settings, share, tagName } from './core.js';
import { syncCalendar, syncDrive } from './mac.js';

const sync = { icloud: null, calendar: null, icloudAt: null, calendarAt: null };
let syncTimer; let calendarBusy = false; let calendarAgain = false;
export function queueSync() { clearTimeout(syncTimer); syncTimer = setTimeout(() => { syncNow(); }, 1500); }
export function driveSync() {
  if (!settings().icloud) return;
  try {
    const got = syncDrive(my.store);
    sync.icloud = null; sync.icloudAt = Date.now();
    if (got) my.store.save();
  } catch (e) { sync.icloud = e.message; }
  share();
}
async function calSync() {
  if (!settings().calendarSync) return;
  if (calendarBusy) { calendarAgain = true; return; }
  calendarBusy = true;
  try {
    await syncCalendar(my.store, tagName);
    sync.calendar = null; sync.calendarAt = Date.now();
  } catch (e) {
    sync.calendar = /not allowed|-1743/i.test(e.message)
      ? 'Allow Ripen to use Calendar in System Settings > Privacy & Security > Automation.' : e.message;
  }
  calendarBusy = false;
  share();
  if (calendarAgain) { calendarAgain = false; await calSync(); }
}
export async function syncNow() { driveSync(); await calSync(); }

inState(() => ({ sync }));
bus.on('changed', ({ data }) => { if (data) queueSync(); });
