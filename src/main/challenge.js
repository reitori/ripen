// The challenge: for as many days as the person chose, a page on YouTube or Reddit that
// isn't educational or a workout is closed, all day long and without a word. Ripen never comes to the
// front for it. What stays open is in shared/challenge.js.
//
// links.js tells it about the page that is open (`look`), and everything else about it is
// in this file, so that the branch `challenge` can take in each new version of Ripen.
import { execFile, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { EARLY_WAIT, canQuit, closes, endOf, isIts, readDays, readOpen } from '../shared/challenge.js';
import { videoOf } from '../shared/links.js';
import { addDays } from '../shared/stats.js';
import { isWin } from './core.js';
import { Hiding } from './hide.js';
import { tool } from './mac.js';
import { browserAt, isBlank } from './pages.js';
import { nameOf } from './system.js';
import { readTitle } from './titles.js';

const run = (cmd, args) => new Promise((done) => { execFile(tool(cmd), args, { timeout: 8000 }, (err, out) => done(err ? null : out.trim())); });

// For a tab that doesn't close: it leaves the page instead.
const leaving = (b) => `on run argv
	set asked to item 1 of argv
	tell application id "${b.id}"
		if (URL of ${b.tab} of front window) is not asked then return "moved"
		set URL of ${b.tab} of front window to "about:blank"
		delay 0.5
		if (URL of ${b.tab} of front window) is asked then return "open"
	end tell
	return "closed"
end run`;

const SLOW = 8000; // how long a title may take to appear before the page is judged without it
const AGAIN = 5000; const LATER = 30000; // when to look at a page again that was closed, or that would not close

export class Challenge {
  /**
   * `store` holds the data. `pages` is the one in links.js, and `about(page, app, video)` asks the browser for a video's
   * channel and category. `changed()` saves and tells the windows, `over(run, early)` hears about a challenge that has
   * ended.
   */
  constructor({ store, pages, about, changed, over }) {
    Object.assign(this, { store, pages, about, changed, over, recent: [], problem: null, busy: false, hiding: new Hiding(changed) });
    const old = store.data.challenge;
    // `run` is the challenge that is on, `past` the ones before, and `open` what the person leaves open besides.
    // `run.quits` is there once the person has asked to end it early: the time when the wait is over.
    this.data = store.data.challenge = { run: old?.run || null, past: old?.past || [], open: old?.open || [] };
  }

  get on() { return !!this.data.run && Date.now() < endOf(this.data.run); }

  /** For the windows. The titles in `recent` are only kept until Ripen quits. `shown` says why nothing can be hidden on YouTube. */
  state() { return { ...this.data, recent: this.recent, problem: this.problem, shown: this.hiding.problem }; }

  /** Notice that the time is up. Runs every two seconds, because a Mac that sleeps doesn't keep timers. */
  tick() {
    this.hide();
    const { run } = this.data;
    if (!run || Date.now() < endOf(run)) return;
    this.finish(endOf(run));
    this.over(run, endOf(run) < run.until);
  }

  /** On YouTube the parts that lead from one video to the next are hidden for as long as it is in front. */
  hide() {
    const { page, app } = this.pages || {};
    if (this.on && page?.url.startsWith('https://www.youtube.com/')) this.hiding.start(app, endOf(this.data.run)); else this.hiding.stop();
  }

  finish(at) {
    const { run } = this.data;
    clearTimeout(this.again);
    this.data.past.push({ ...run, ended: at });
    Object.assign(this.data, { run: null }); Object.assign(this, { recent: [], problem: null });
    this.changed();
  }

  /** Whether the challenge decides about this page. Then nobody else does, so no pop-up comes. */
  // OPEN QUESTION: this covers YouTube and Reddit only, and there it also stands above the morning block, so that lessons and workouts open in the morning too. On other distracting pages the pop-up in a session and the morning block still bring Ripen forward, if they are turned on. Should those only close the tab too while a challenge runs?
  takes(page) { return this.on && isIts(page.url); }

  /** The page that is open in `app`. Closes it when it doesn't belong, as soon as that is certain. */
  look(page, app) {
    clearTimeout(this.again);
    this.hide();
    if (page.restUntil > Date.now()) { this.wait(page.restUntil - Date.now()); return; }
    const waiting = this.pages.stale || isBlank(page); // the title of the page before, or none
    const found = closes(waiting && page.name ? { ...page, title: page.name } : page, this.data.open, readTitle);
    const video = videoOf(page.url);
    if (video && !page.asked && !found?.sure) { this.about(page, app, video); return; } // it looks again with the answer
    if (!found) return; // links.js looks again when the link or the title changes
    if (!found.sure) {
      const age = Date.now() - this.pages.since;
      if (video && !page.told && age < SLOW) { this.wait(SLOW - age); return; }
      if (waiting && !page.name && age < SLOW) { this.wait(SLOW - age); return; }
    }
    this.close(page, app, found);
  }

  wait(ms) { this.again = setTimeout(() => { const { page, app } = this.pages; if (page && this.takes(page)) this.look(page, app); }, ms + 20); }

  async close(page, app, found) {
    if (this.busy) return;
    this.busy = true;
    const b = browserAt(app);
    let end = await this.pages.close(app, page.url);
    if (end === 'open' && !isWin && this.on && this.pages.app === app) end = await run('osascript', ['-e', leaving(b), page.url]) || 'open';
    this.busy = false;
    page.restUntil = Date.now() + (end === 'open' ? LATER : AGAIN);
    if (end !== 'moved') {
      this.problem = end === 'open' ? `Ripen could not close a page in ${nameOf(app)}. Please close it yourself.` : null;
      if (end !== 'open') this.count(page, app, found);
      this.changed();
    }
    const next = this.pages.page; // another tab may have come up meanwhile
    if (next && this.takes(next)) this.look(next, this.pages.app);
  }

  count(page, app, { why }) {
    if (!this.data.run) return;
    this.data.run.closed += 1;
    // OPEN QUESTION: nothing tells you that a page was closed, because you only want it gone. Would a silent notification with its title help?
    const { url, title, name, channel, channelKey } = page;
    const it = { id: randomUUID(), url, app, why, title: isBlank(page) ? name || '' : title, channel: channelKey ? channel : '', opens: channelKey || readOpen(url) };
    this.recent = [it, ...this.recent.filter((r) => r.url !== url)].slice(0, 5);
  }

  /** What the windows can ask for. */
  commands = {
    startChallenge: ({ days }) => {
      const n = readDays(days);
      if (!n) throw new Error('Choose between 1 and 365 days.');
      if (this.on) throw new Error('A challenge is already running.');
      const start = Date.now(); // it ends at the same time of day, also when the clocks change in between
      this.data.run = { start, until: addDays(start, n), days: n, closed: 0 };
      this.changed();
    },
    /** End it early, which takes a wait. Asking again doesn't change the time. */
    endChallenge: () => {
      const { run } = this.data;
      if (!this.on || !canQuit(run, Date.now())) return;
      run.quits = Date.now() + EARLY_WAIT;
      this.changed();
    },
    /** Take that back. Asking later starts a whole new wait. */
    keepChallenge: () => { if (!this.on) return; delete this.data.run.quits; this.changed(); },
    /** Leave a video, a channel, a playlist or a community open. */
    // OPEN QUESTION: this also works while a challenge runs, because a real lesson could be closed by mistake. Should the list be locked instead once it has started?
    leaveOpen: (text) => {
      const rule = readOpen(String(text));
      if (!rule) throw new Error('Paste the link of a video, a playlist, a channel with an @, or a community on Reddit.');
      this.data.open = [...new Set([...this.data.open, rule])];
      this.changed();
      return rule;
    },
    closeAgain: (rule) => { this.data.open = this.data.open.filter((r) => r !== rule); this.changed(); },
    /** It was closed by mistake: leave it open from now on, and open it again. */
    openAgain: async (id) => {
      const it = this.recent.find((r) => r.id === id);
      if (!it?.opens) return;
      this.data.open = [...new Set([...this.data.open, it.opens])];
      this.recent = this.recent.filter((r) => r !== it);
      this.changed();
      if (isWin) spawn(it.app, [it.url], { detached: true, stdio: 'ignore' }).on('error', () => {}).unref();
      else await run('open', ['-a', it.app, it.url]);
    },
  };
}
