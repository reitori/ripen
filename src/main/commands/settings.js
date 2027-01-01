// The settings, and everything that has to follow when one changes.
import { MAX_MORNING, MIN_MORNING } from '../../shared/morning.js';
import { readRotation } from '../../shared/rotation.js';
import { changed, liveTags, my, settings } from '../core.js';
import { enabled } from '../browsers.js';
import { letLinksGo, pages, visits } from '../links.js';
import { rotate, slotNow } from '../looks.js';
import { morningSwitched } from '../morning.js';
import { notify } from '../notices.js';
import { quietNow } from '../session.js';
import { DEFAULT_SETTINGS } from '../store.js';
import { barFor, matchWallpaper, setHotkey, setLogin, swapMain, updateFloat, wantsDesk } from '../windows.js';

const KEYS = new Set(Object.keys(DEFAULT_SETTINGS));
KEYS.delete('linkBrowsers'); // changed one browser at a time by setBrowser

export const choices = {
  settings(patch) {
    const before = slotNow(); const told = settings().reminder;
    for (const [k, v] of Object.entries(patch)) if (KEYS.has(k)) settings()[k] = k === 'rotation' ? readRotation(v) : v;
    const now = slotNow();
    if (patch.theme) my.store.data.rotated = now?.since;
    else if (now && now.theme !== before?.theme) my.store.data.rotated = 0;
    if ('login' in patch) setLogin();
    updateFloat(); quietNow(); setHotkey();
    if ('linkMode' in patch || 'morning' in patch) { letLinksGo(); pages.error = null; }
    if (!enabled(settings(), my.challenge.on)) visits.reset();
    if ('morning' in patch) morningSwitched(patch.morning);
    if ('morningMinutes' in patch) settings().morningMinutes = Math.min(MAX_MORNING, Math.max(MIN_MORNING, Math.round(Number(patch.morningMinutes)) || 30));
    if (wantsDesk() !== my.desk) swapMain();
    matchWallpaper();
    if (!told && settings().reminder) notify('Notifications are on', 'This is where Ripen tells you that a session or a break is over.'); // macOS asks for permission now, not at the end of a session
    changed({ data: patch.icloud || patch.calendarSync });
    rotate();
  },
  /** The page has become light or dark. */
  barFor,
  /** Choose the tag to focus on. Its own time comes with it. */
  pickTag(id) {
    const tag = liveTags().find((t) => t.id === id);
    if (tag) choices.settings({ lastTagId: id, lastMinutes: tag.minutes || 25, focusTimeSet: true });
  },
  /** Set the time for the chosen tag. */
  setMinutes(n) {
    const m = Math.min(180, Math.max(5, Math.round(n) || 25));
    if (liveTags().some((t) => t.id === settings().lastTagId)) my.store.upsertTag({ id: settings().lastTagId, minutes: m });
    Object.assign(settings(), { lastMinutes: m, lastMode: 'countdown', focusTimeSet: true });
    changed({ data: true });
  },
};
