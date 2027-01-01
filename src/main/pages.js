// Which page is open in the browser in front. The browser is asked directly, with
// AppleScript, so there is nothing to install in it. macOS asks the person once for
// each browser. One `osascript` runs while an approved browser is in front during a session,
// looks a few times a second and says something only when the page has changed.
// On Windows, pc-pages.js does the asking.
import { execFile, spawn } from 'node:child_process';
import path from 'node:path';
import { plain, readLink } from '../shared/links.js';
import { isWin } from './core.js';
import { tool } from './mac.js';
import * as pc from './pc-pages.js';
import { nameOf } from './system.js';

const chromium = (id) => ({ id, tab: 'active tab', title: 'title', scripts: true });
const webkit = (id) => ({ id, tab: 'current tab', title: 'name', scripts: false });
const BROWSERS = {
  'Arc.app': chromium('company.thebrowser.Browser'),
  'Dia.app': chromium('company.thebrowser.dia'),
  'Google Chrome.app': chromium('com.google.Chrome'),
  'Safari.app': webkit('com.apple.Safari'),
  'Brave Browser.app': chromium('com.brave.Browser'),
  'Microsoft Edge.app': chromium('com.microsoft.edgemac'),
  'Vivaldi.app': chromium('com.vivaldi.Vivaldi'),
  'Opera.app': chromium('com.operasoftware.Opera'),
  'Opera GX.app': chromium('com.operasoftware.OperaGX'),
  'Comet.app': chromium('ai.perplexity.comet'),
  'ChatGPT Atlas.app': chromium('com.openai.atlas'),
  'Chromium.app': chromium('org.chromium.Chromium'),
  'Google Chrome Beta.app': chromium('com.google.Chrome.beta'),
  'Google Chrome Canary.app': chromium('com.google.Chrome.canary'),
  'Brave Browser Beta.app': chromium('com.brave.Browser.beta'),
  'Brave Browser Nightly.app': chromium('com.brave.Browser.nightly'),
  'Microsoft Edge Beta.app': chromium('com.microsoft.edgemac.Beta'),
  'Safari Technology Preview.app': webkit('com.apple.SafariTechnologyPreview'),
  'Orion.app': webkit('com.kagi.kagimacOS'),
};
/** Browsers built on Firefox have no way to ask them for the page. */
const SILENT = ['Firefox.app', 'Firefox Developer Edition.app', 'Firefox Nightly.app', 'Zen.app', 'Zen Browser.app', 'LibreWolf.app', 'Waterfox.app', 'Floorp.app', 'Tor Browser.app', 'Mullvad Browser.app'];
const supported = isWin ? pc.BROWSERS : BROWSERS;
export const browserApps = Object.keys(supported);
export const browserKey = (app) => (isWin ? pc.keyOf(app) : path.basename(app || ''));
export function browserAt(app) {
  const id = browserKey(app);
  return Object.hasOwn(supported, id) ? supported[id] : null;
}
export const isSilent = (app) => (isWin ? pc.SILENT : SILENT).includes(browserKey(app));

// `is running` comes first, because telling an app something would open it. It ends by
// itself after `times` looks, so that none is left behind if Ripen crashes.
// To spare the battery it looks four times a second only in the half minute after a new
// page, then twice, and asks for the title each time only while that is still coming.
// When it is `calm`, because it goes on all day, it looks once a second after ten seconds.
const watching = (b, times, calm = false) => `on run
	set seen to ""
	set lastLink to ""
	set lookCount to 0
	repeat ${times} times
		if application id "${b.id}" is not running then return
		try
			tell application id "${b.id}" to set pageLink to URL of ${b.tab} of front window
			considering case
				if pageLink is not lastLink then set lookCount to 0
			end considering
			if lookCount < 12 or lookCount mod 4 is 0 then
				tell application id "${b.id}" to set pageTitle to ${b.title} of ${b.tab} of front window
			end if
			set lastLink to pageLink
			set said to "page " & pageLink & " " & pageTitle
		on error why number code
			set said to "error " & code & " " & why
			set lastLink to ""
		end try
		considering case
			if said is not seen then
				log said
				set seen to said
			end if
		end considering
		set lookCount to lookCount + 1
${times > 1 ? `		if lookCount < ${calm ? 40 : 120} then
			delay 0.25
		else
			delay ${calm ? 1 : 0.5}
		end if` : ''}
	end repeat
end run`;

// Only if the page is still the one that was asked about. Dia is known to close a tab by its id.
const closing = (b) => `on run argv
	set asked to item 1 of argv
	tell application id "${b.id}"
		if (URL of ${b.tab} of front window) is not asked then return "moved"
		try
			tell front window
				set tabId to id of ${b.tab}
				close (first tab whose id is tabId)
			end tell
		on error
			close ${b.tab} of front window
		end try
		delay 0.3
		try
			if (URL of ${b.tab} of front window) is asked then return "open"
		end try
	end tell
	return "closed"
end run`;

// What YouTube says about the video that is open: its id, category, channel, the channel's
// address, the title and its tags, a line each. It only reads what the page already holds, and starts
// with "early" while the category isn't there yet. The page knows the title before the tab
// shows it. Browsers that don't let another app do this answer with an error, and then the
// title of the tab has to do.
const ABOUT_VIDEO = `(function () { try {
  var id = new URLSearchParams(location.search).get('v') || location.pathname.split('/').pop();
  var has = function (t) { return t && t.indexOf(id) >= 0; }; var kind = '', by = '', name = '', tags = [];
  var p = document.getElementById('movie_player'), r = p && p.getPlayerResponse && p.getPlayerResponse();
  if (r && r.videoDetails && r.videoDetails.videoId === id) { kind = r.microformat ? r.microformat.playerMicroformatRenderer.category : ''; by = r.videoDetails.author; name = r.videoDetails.title; tags = r.videoDetails.keywords || []; }
  if (!kind) document.querySelectorAll('script[type=\\"application/ld+json\\"]').forEach(function (s) { try { var d = JSON.parse(s.textContent); if (has(s.textContent) && d.genre) { kind = d.genre; by = d.author || ''; name = d.name || ''; } } catch (e) {} });
  if (!kind) { var m = document.querySelector('meta[itemprop=genre]'), v = document.querySelector('meta[itemprop=identifier], meta[itemprop=videoId]'); if (m && v && v.content === id) kind = m.content; }
  if (!kind) for (var s of document.scripts) { var t = s.textContent; if (t.indexOf('videoDetails\\":{\\"videoId\\":\\"' + id) >= 0) { var c = t.match(/category\\":\\"([^\\"]+)/); if (c) { kind = JSON.parse('\\"' + c[1] + '\\"'); break; } } }
  var a = document.querySelector('ytd-watch-metadata ytd-channel-name a, #owner ytd-channel-name a');
  return [(kind ? 'video ' : 'early ') + id, kind, by || (a ? a.textContent.trim() : ''), a ? a.getAttribute('href') : '', name, tags.slice(0, 15).join(' , ').replace(/\\\\s+/g, ' ').slice(0, 400)].join(String.fromCharCode(10));
} catch (e) { return 'early'; } })()`.replace(/\n\s*/g, ' ');
const asking = (b) => `on run
	repeat 12 times
		try
			tell application id "${b.id}"
				tell active tab of front window to set said to execute javascript "${ABOUT_VIDEO}"
			end tell
			set said to said as text
		on error why number code
			if code is not in {-1712, -1719, -1728, -2753, -2763} then error why number code
			set said to "early" -- there is no answer or no tab for a moment
		end try
		if said starts with "video " or said starts with "\\"video " then return said
		delay 0.25
	end repeat
	return said
end run`;
/** { category, channel, channelKey, name, tags } from the answer about the video `id`, or null. */
export function readVideo(said, id) {
  let t = String(said ?? '').trim();
  if (/^".*"$/s.test(t)) try { t = JSON.parse(t); } catch { return null; }
  const [first, category, channel, link, name, tags] = t.split(/\r\n|\n|\r/).map((x) => x.trim());
  if (first !== `video ${id}` && first !== `early ${id}`) return null;
  const at = /^(?:https?:\/\/www\.youtube\.com)?\/(@[^/?#\s]+|channel\/[\w-]+)/.exec(link || '')?.[1];
  return { category: category || null, channel: channel || '', channelKey: at ? `youtube.com/${at}` : null, name: name || null, tags: tags ? tags.split(' , ') : [] };
}

/** One line from the script: { page }, { error, code } or null. */
export function readLine(line) {
  const t = line.replace(/^\(\*(.*)\*\)$/, '$1');
  const page = t.match(/^page (\S+) ?(.*)$/);
  if (page) return { page: { url: page[1], title: page[2] } };
  const error = t.match(/^error (-?\d+) /);
  if (!error) return /syntax error|\(-\d+\)$/i.test(t) ? { error: 'old', code: t.match(/\((-\d+)\)$/)?.[1] } : null;
  // Without a window there is no page (-1719, -1728), and while the browser closes or is busy there is no answer. Both are fine.
  return { error: { '-1743': 'denied', '-1719': 'none', '-1728': 'none', '-600': 'none', '-609': 'none', '-1712': 'none' }[error[1]] || 'old', code: error[1] };
}
export const explain = ({ error, code }, app) => ({
  denied: `Allow Ripen to use ${nameOf(app)} in System Settings > Privacy & Security > Automation.`,
  silent: `${nameOf(app)} has no way to tell other apps which page is open, so Ripen can’t step in there.`,
  old: `${nameOf(app)} did not say which page is open${code ? ` (error ${code})` : ''}. An update of ${nameOf(app)} may help.`,
}[error] || null);

/** Whether the title is only there until the real one comes: nothing, the link, or just the name of the site. */
export function isBlank({ url, title }) {
  const t = plain(title); const host = readLink(url)?.host || ''; const site = host.split('.').at(-2);
  return !t || /^(untitled|new tab|start page|loading|missing value|https?:|about:)/.test(t) || (!!site && (t === site || t.startsWith(`${site} - `) || t.replace(/^www\./, '').startsWith(host)));
}

const script = {
  watch(app, hear, over, calm) {
    const child = spawn(tool('osascript'), ['-e', watching(browserAt(app), 1800, calm)], { stdio: ['ignore', 'ignore', 'pipe'] });
    let rest = '';
    child.stderr.setEncoding('utf8').on('data', (text) => {
      const lines = (rest + text).split('\n');
      rest = lines.pop();
      for (const line of lines) hear(readLine(line));
    });
    child.on('error', () => over(true)).on('exit', (code) => over(!!code));
    return child;
  },
  close: (app, url) => new Promise((done) => {
    execFile(tool('osascript'), ['-e', closing(browserAt(app)), url], { timeout: 8000 }, (err, out) => done(err ? 'open' : out.trim()));
  }),
  async about(app, id) {
    const b = browserAt(app);
    if (!b?.scripts) return { why: 'none' };
    return new Promise((done) => {
      execFile(tool('osascript'), ['-e', asking(b)], { timeout: 6000 }, (err, out, said) => done(err ? { why: said.match(/\((-?\d+)\)\s*$/)?.[1] || 'none' } : readVideo(out, id) || {}));
    });
  },
  peek: (app) => new Promise((done) => {
    execFile(tool('osascript'), ['-e', watching(browserAt(app), 1)], { timeout: 120000 }, (err, _out, said) => {
      done(said.split('\n').map(readLine).find(Boolean) || (err ? { error: 'old' } : null));
    });
  }),
};
const way = isWin ? pc : script;

export class Pages {
  /** `changed(page)` hears about each new page, as { url, title }, and about null when there is none to go by. */
  constructor({ changed, denied }) { Object.assign(this, { changed, denied, app: null, child: null, page: null, since: 0, stale: false, error: null, restAt: 0 }); }

  /** Say which app is in front, and whether a `calm` look at it is enough. */
  follow(app, calm = false) {
    if (!browserAt(app)) { this.stop(); return; }
    if (app !== this.app || calm !== this.calm) this.stop();
    if (this.child || Date.now() < this.restAt) return;
    Object.assign(this, { app, calm });
    const over = (failed) => {
      if (this.child !== child) return;
      this.child = null;
      if (failed) { this.restAt = Date.now() + 60000; this.hear({ error: 'old' }); }
    };
    const child = this.child = way.watch(app, (said) => { if (this.child === child) this.hear(said); }, over, calm);
  }

  hear(said) {
    if (!said) return;
    const before = this.page; const error = said.page ? null : explain(said, this.app);
    this.since = Date.now();
    // Sites like YouTube change the link first and the title a moment later.
    this.stale = !!before && !!said.page && before.url !== said.page.url && plain(before.title) === plain(said.page.title);
    if (before && before.url === said.page?.url) { // the same page, so what is known about it still counts
      before.title = said.page.title;
      if (before.told && !before.category && !before.why) before.asked = before.told = false;
    } else this.page = said.page || null;
    const news = error !== this.error;
    this.error = error;
    if (said.error === 'denied') this.denied?.(this.app);
    this.changed(this.page, news);
  }

  /** How long to wait, in ms, before the title can be gone by. A `careful` look gives it a moment more. */
  settling(careful) {
    return this.since + (this.stale ? 4000 : isBlank(this.page) ? 2500 : careful ? 400 : 0) - Date.now();
  }

  stop() {
    const { child } = this;
    Object.assign(this, { child: null, app: null, page: null });
    child?.kill();
  }

  /** Close the page in `app`, if it is still the one open there. Resolves to 'closed', 'moved' when another page is open by now, or 'open' when it is still there. */
  close(app, url) { return way.close(app, url); }

  /** What YouTube says about the video `id` that is open in `app`, as soon as the page knows, or {} when it can't be read. `why` is the number of the error. */
  about(app, id) { return way.about(app, id); }

  /** Look once, for trying it out. Resolves to { page }, { error } or null when the browser isn't open. */
  peek(app) { return way.peek(app); }
}
