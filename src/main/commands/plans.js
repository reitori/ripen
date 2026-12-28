// Google Calendar, read only (see google.js).
import { shell } from 'electron';
import { my } from '../core.js';

export const GOOGLE = 'https://calendar.google.com';

export const plans = {
  /** What the person's Google calendars hold between two moments. Newer plans follow by themselves. */
  plans({ from, to }) { my.google.refresh().catch(() => {}); return my.google.between(from, to); },
  addGoogle: (address) => my.google.add(address),
  editGoogle: (patch) => my.google.edit(patch),
  removeGoogle: (id) => my.google.remove(id),
  refreshGoogle: () => my.google.refresh(true),
  /** Google Calendar in the browser: its settings, or a day. */
  openGoogle(day) {
    const d = Number.isFinite(day) ? new Date(day) : null;
    return shell.openExternal(`${GOOGLE}/calendar/r/${d ? `day/${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}` : 'settings'}`);
  },
};
