// Website blocking is opt-in per browser. The choice belongs to this computer.
// An ordinary dismissal lasts only for this visit, even if the timer changes.
import { browserApps, browserKey } from './pages.js';
import { nameOf } from './system.js';

export const enabled = (s, challenge = false) => challenge || s.linkMode === 'some' || s.linkMode === 'strict' || !!s.morning;
export const approved = (app, s) => s.linkBrowsers?.[browserKey(app)] === 'allow';

export function chooseBrowser(s, id, choice) {
  if (!browserApps.includes(id) || !['allow', 'never', 'ask', 'denied'].includes(choice)) throw new Error('Unknown browser choice.');
  const next = { ...s.linkBrowsers };
  if (choice === 'ask') delete next[id]; else next[id] = choice;
  s.linkBrowsers = next;
}

export class BrowserVisits {
  last = null;
  prompt = null;

  /** A poll of the same app and Ripen coming forward to ask are part of the same visit. */
  visit(app, s, challenge = false) {
    if (!enabled(s, challenge)) { this.reset(); return; }
    const id = browserKey(app);
    if (this.prompt && (!app || ['Ripen.app', 'Electron.app', 'ripen.exe', 'electron.exe'].includes(id))) return;
    if (this.last === id) return;
    this.last = id;
    if (!browserApps.includes(id)) { this.prompt = null; return; }
    const choice = s.linkBrowsers?.[id];
    this.prompt = choice === 'allow' || choice === 'never' ? null : { id, name: nameOf(app), app, denied: choice === 'denied' };
  }

  reset() { this.last = this.prompt = null; }
}
