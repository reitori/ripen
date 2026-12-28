// Google Calendar, read only (see google.js and google-account.js).
import { shell } from 'electron';
import fs from 'node:fs';
import { my } from '../core.js';
import { openFile } from '../dialogs.js';
import { SETUP } from '../google-account.js';
import { showMain } from '../windows.js';

const GOOGLE = 'https://calendar.google.com';

export const plans = {
  /** What the person's Google calendars hold between two moments. Newer plans follow by themselves. */
  plans({ from, to }) { const found = my.google.between(from, to); my.google.refresh().catch(() => {}); return found; },
  addGoogle: (address) => my.google.add(address),
  editGoogle: (patch) => my.google.edit(patch),
  removeGoogle: (id) => my.google.remove(id),
  /** Says what is still wrong with the account, if anything is. */
  async refreshGoogle() { await my.google.refresh(true); return my.google.account.trouble; },
  /** The key that the person made at Google: { id, secret } from its page, or the file that they choose. Says whether there is one now. */
  async googleKey(key) {
    const file = key ? null : await openFile(['json']);
    if (!key && !file) return false;
    my.google.account.use(key || { text: fs.readFileSync(file, 'utf8') });
    return true;
  },
  /** Wait until the person has signed in with their browser, and come forward again. */
  async signInGoogle() {
    try { await my.google.signIn(); } catch (e) {
      if (e.cancelled) return 'cancelled';
      if (!e.late) showMain();
      if (!e.off) throw e;
      return 'off';
    }
    showMain();
    return my.google.account.trouble || 'done';
  },
  cancelGoogle: () => my.google.account.cancel(),
  signOutGoogle: () => my.google.signOut(),
  /** Google in the browser: a day in the calendar, its `settings`, or the pages for the `setup` of a key and for turning the calendar `on`. */
  openGoogle(what) {
    const d = Number.isFinite(what) ? new Date(what) : null;
    return shell.openExternal({ setup: SETUP, on: my.google.account.switchUrl() }[what] || `${GOOGLE}/calendar/r/${d ? `day/${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}` : 'settings'}`);
  },
};
