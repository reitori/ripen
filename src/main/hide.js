// During a challenge the parts of YouTube that lead from one video to the next are hidden:
// the home feed, the suggestions beside and at the end of a video, Shorts and comments.
// The browser is asked with AppleScript to add a few lines of style to the page, so there is
// nothing to install. The rest of YouTube works as always: the search, channels, playlists,
// chapters and transcripts. Challenge (challenge.js) says when.
import { spawn } from 'node:child_process';
import { isWin } from './core.js';
import { tool } from './mac.js';
import { browserAt } from './pages.js';
import { nameOf } from './system.js';

// One rule for each, because a browser that doesn't know one selector drops the whole rule.
const PARTS = [
  // the home feed
  'ytd-browse[page-subtype="home"] > *',
  // beside a video, on top of it and at its end. A playlist and the chapters have places of their own.
  '#related', 'ytd-watch-next-secondary-results-renderer', '.ytp-ce-element', '.ytp-endscreen-content', '.html5-endscreen', '.ytp-autonav-endscreen-countdown-overlay',
  '.ytp-fullscreen-grid', '.ytp-pause-overlay', '.ytp-cards-button', '.ytp-cards-teaser',
  // Shorts
  'ytd-reel-shelf-renderer', 'ytd-rich-shelf-renderer[is-shorts]', 'grid-shelf-view-model:has(a[href^="/shorts/"])', 'yt-tab-shape[tab-title="Shorts"]',
  'ytd-guide-entry-renderer:has(a[title="Shorts"])', 'ytd-mini-guide-entry-renderer[aria-label="Shorts"]',
  ...['ytd-video-renderer', 'ytd-rich-item-renderer', 'ytd-grid-video-renderer'].map((it) => `${it}:has(a[href^="/shorts/"])`),
  // comments
  'ytd-comments', 'ytd-comments-entry-point-header-renderer', 'ytd-engagement-panel-section-list-renderer[target-id="engagement-panel-comments-section"]',
];
const STYLE = `${PARTS.map((part) => `${part} { display: none !important; }`).join(' ')
} ytd-browse[page-subtype="home"]::after { content: "Ripen hides your home feed during the challenge. Search for what you want to learn."; display: block; width: 100%; box-sizing: border-box; padding: 30vh 24px 0; text-align: center; font: 400 16px/1.5 Roboto, Arial, sans-serif; color: gray; }`;

/** What the page is told, over and over, since a page that is loaded again has forgotten it. Outside a playlist it also cancels the countdown to the video that YouTube would play next. The style ends by itself at `end`, also in a tab that stays open. */
export const hidingScript = (end) => `(function () { try {
  if (location.hostname !== "www.youtube.com") return "";
  var next = document.querySelector(".ytp-autonav-endscreen-countdown-overlay"), no = document.querySelector(".ytp-autonav-endscreen-upnext-cancel-button");
  if (next && no && next.style.display !== "none" && !/[?&]list=/.test(location.search)) no.click();
  var old = document.getElementById("ripen-challenge");
  if (old && old.dataset.end === "${end}") return "hidden";
  var s = document.createElement("style"); s.id = "ripen-challenge"; s.dataset.end = "${end}";
  s.textContent = ${JSON.stringify(STYLE)};
  document.documentElement.appendChild(s); if (old) old.remove();
  setTimeout(function () { s.remove(); }, Math.min(${end} - Date.now(), 2000000000));
  return "hidden";
} catch (e) { return ""; } })()`.replace(/\n\s*/g, ' ');

// It runs while YouTube is in front and ends by itself when another site is. It says "hidden" once that has worked.
const hiding = (b, end) => `on run
	set told to false
	repeat with lookCount from 1 to 1800
		if application id "${b.id}" is not running then return
		try
			tell application id "${b.id}"
				if (URL of active tab of front window) does not start with "https://www.youtube.com/" then return
				tell active tab of front window to set said to execute javascript "${hidingScript(end).replace(/[\\"]/g, '\\$&')}"
			end tell
			if not told and (said as text) contains "hidden" then
				log "hidden"
				set told to true
			end if
		on error why number code
			if code is not in {-1712, -1719, -1728, -2753, -2763} then error why number code
		end try
		if lookCount is 20 and not told then error "no answer" number 1
		if lookCount < 10 then
			delay 0.3
		else
			delay 1
		end if
	end repeat
end run`;

export class Hiding {
  /** `changed()` is called when `problem` is another one. */
  constructor(changed) { Object.assign(this, { changed, child: null, app: null, end: 0, problem: null, restAt: 0 }); }

  /** Hide them in the page that is open in `app`, until `end`. */
  start(app, end) {
    if (isWin) return;
    if (app !== this.app || end !== this.end) this.stop();
    if (this.child || Date.now() < this.restAt) return;
    Object.assign(this, { app, end });
    const b = browserAt(app);
    if (!b?.scripts) { this.say(this.why(app, '')); return; }
    const child = this.child = spawn(tool('osascript'), ['-e', hiding(b, end)], { stdio: ['ignore', 'ignore', 'pipe'] });
    let said = '';
    child.stderr.setEncoding('utf8').on('data', (text) => { said += text; if (/^(?:\(\*)?hidden/.test(said) && this.child === child) this.say(null); });
    const over = (failed) => {
      if (this.child !== child) return;
      this.child = null;
      if (failed) { this.restAt = Date.now() + 60000; this.say(this.why(app, said)); }
    };
    child.on('error', () => over(true)).on('close', (code) => over(!!code));
  }

  stop() {
    const { child } = this;
    Object.assign(this, { child: null, app: null, restAt: 0 });
    child?.kill();
  }

  why(app, said) {
    const name = nameOf(app); const parts = 'YouTube’s home feed, suggestions, Shorts and comments';
    if (/\(-1743\)/.test(said)) return null; // it may not ask for the page either, and that is said already
    return /turned off/i.test(said) ? `To let Ripen hide ${parts}, turn on View > Developer > Allow JavaScript from Apple Events in ${name}.`
      : `${name} doesn’t let Ripen hide ${parts}. Everything else in the challenge works.`;
  }

  say(problem) { if (problem !== this.problem) { this.problem = problem; this.changed(); } }
}
