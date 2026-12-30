// Distracting links: ask about a page that doesn't look like work, or close it during the morning block.
import { judge, readLink, readRule, topicOf, videoOf } from '../shared/links.js';
import { canLinks, changed, focusing, inState, isMac, isWin, my, settings, share, training } from './core.js';
import { morningEnd, shut } from './morning.js';
import { Pages, browserApps, browserAt, explain, isSilent } from './pages.js';
import { openApps } from './pc.js';
import { frontApp, installedApps, nameOf, returnTo } from './system.js';
import { readTitle } from './titles.js';
import { lower, showMain } from './windows.js';

const LEAVE = 20000; // time to get away from a page after answering, before it is asked about again
let asking = null; // the page the card is about: { page, app, url, key, at, card }
let left = { key: null, url: null, at: 0 };
let kept = { session: null, keys: new Set() }; // what is for work in this session. Never saved.
let cannotClose = false;
let lookAgain; let checking = false;
export const pages = new Pages({ changed: (_page, news) => { if (news) share(); lookAtPage(); } });
function keptNow() {
  if (kept.session !== my.engine.s.sessionId) kept = { session: my.engine.s.sessionId, keys: new Set() };
  return kept.keys;
}
/** Whether distracting pages are asked about, or closed in the morning. A challenge follows the pages at other times too. */
export const minds = () => shut() || (focusing() && settings().linkMode !== 'off' && !training());
/** They went on by themselves, or there is no reason to ask anymore. */
export function takeBack() { if (asking) { asking = null; share(); } }
export function letLinksGo() { clearTimeout(lookAgain); pages.stop(); asking = null; }
/** Say in the settings that the browser in front can't be asked. */
export function hush(app) {
  const error = app && explain({ error: 'silent' }, app);
  if (!app || pages.error === error) return;
  pages.error = error; share();
}
/** In the morning, what was for work in a session doesn't count, and outside a session YouTube and Reddit are closed as a whole. */
function decide(page, s = settings()) {
  if (!shut()) return judge(page, s, keptNow(), { read: readTitle });
  // OPEN QUESTION: a workout during the morning block. YouTube stays open for it, and everything else is closed as always.
  // Should the block close YouTube too (then take this line out), or should a workout switch the whole block off?
  if (training() && /(^|\.)youtube\.com$/.test(readLink(page.url)?.host ?? '')) return null;
  return judge(page, s.linkMode === 'off' ? { ...s, linkMode: 'some' } : s, new Set(), { read: readTitle, shut: !focusing() });
}
/** What an answer counts for, in words. */
function reach(found, page) {
  if (found.key === readLink(page.url).key) return 'this page';
  return found.key === page.channelKey ? page.channel || 'this channel' : found.key;
}
/** Whether knowing the channel could still open a page that its title speaks against. */
const mayOpen = () => [...keptNow(), ...settings().linkAllow].some((rule) => { const { link } = readRule(rule) || {}; return !link || /\/(@|channel\/)/.test(link); });
/** Ask what the video in front is about, while its title is still coming. */
export async function askAbout(page, from, video) {
  page.asked = true;
  Object.assign(page, await pages.about(from, video), { told: true });
  if (pages.page === page) lookAtPage();
  if (asking?.page !== page || !page.channelKey || asking.key !== readLink(page.url).key) return;
  asking.key = page.channelKey; // the card was faster: from now on its answer counts for the channel
  if (asking.card.reach) Object.assign(asking.card, { category: page.category, reach: page.channel || 'this channel' });
  share();
}
/** Close the page. When it only went on to another link of the same site, as it does while it loads, close that. */
async function shutPage(from, url, key) {
  let end = 'moved';
  for (let i = 0; i < 3 && end === 'moved' && url; i += 1) {
    end = await pages.close(from, url);
    if (end === 'moved') { const { page } = await pages.peek(from) || {}; url = page && decide(page)?.key === key ? page.url : null; }
  }
  return end;
}
export async function lookAtPage() {
  clearTimeout(lookAgain);
  const { page, app: from } = pages; const morning = shut();
  if (page && my.challenge.takes(page)) {
    if (!asking?.card.until) takeBack();
    my.challenge.look(page, from);
    return;
  }
  if (!page || !minds()) return;
  const video = videoOf(page.url); const { title } = page;
  if (video && !page.asked) askAbout(page, from, video);
  // The page itself knows the title of a video before the tab shows it.
  const seen = page.name && pages.settling() > 0 ? { ...page, title: page.name } : page;
  const found = decide(seen);
  // A video can say more than its title, unless that is already clear. It gets a moment for it.
  const late = pages.settling() + 1500;
  const ready = !video || page.told || late <= 0 || (!!found && (found.sure || (!!found.word && !mayOpen())));
  const wait = found?.sure || seen !== page ? 0 : pages.settling(found?.by === 'guess' && !page.category);
  const now = Date.now(); const same = (it) => !!found && (it.key === found.key || it.url === page.url);
  if (asking && !asking.card.until && !same(asking) && ((ready && wait <= 0) || asking.url !== page.url)) { asking = null; share(); } // they went on by themselves
  if (!found) return; // it looks again when the title changes
  if (!ready) { lookAgain = setTimeout(lookAtPage, late + 20); return; }
  if ((!morning || cannotClose) && now - (asking ? asking.at : same(left) ? left.at : 0) < LEAVE) return;
  if (wait > 0) { lookAgain = setTimeout(lookAtPage, wait + 20); return; }
  if (checking) return;
  checking = true;
  const front = await frontApp().catch(() => from);
  checking = false;
  if (front !== from) return; // they have just left it
  if (pages.page !== page || page.title !== title || !(shut() || focusing())) { lookAtPage(); return; }
  const topic = topicOf(found.topic);
  // A site that is always asked about doesn't wait for its title, and the one of the page before would be wrong here.
  const it = asking = {
    page, app: from, url: page.url, key: found.key, at: Date.now(),
    card: {
      id: now, by: found.by, topic: topic?.name, browser: nameOf(from), closes: !cannotClose, until: morning ? morningEnd() : null,
      ...(topic?.hide ? {} : { site: readLink(page.url).host, title: pages.settling() > 0 && !page.name ? '' : seen.title, word: found.word, what: found.what, category: found.category, reach: reach(found, page) }),
    },
  };
  pages.stop();
  share();
  showMain();
  if (!morning) return;
  // The card is there at once, and the page goes behind it.
  checking = true;
  const end = await shutPage(from, page.url, found.key);
  checking = false;
  if (end !== 'moved') cannotClose = end === 'open';
  if (asking === it) {
    if (end === 'moved') { asking = null; if (my.desk) lower(); returnTo(from); } // they had gone on by themselves
    it.card.closes = !cannotClose;
    share();
  }
  lookAtPage();
}

/** What the person said about the page: go `back` to work without it, `keep` it for this session, `always` leave it open, or `later`. */
export async function answerLink(how) {
  const it = asking;
  if (!it) return;
  asking = null;
  left = { key: it.key, url: it.url, at: Date.now() };
  if (it.card.until) { // blocked: there is nothing to answer, only a way back
    changed();
    if (how === 'later' || Date.now() - it.at > 60000) return;
    if (my.desk) lower();
    returnTo(it.app);
    return;
  }
  if (how === 'keep' || how === 'always') keptNow().add(it.key);
  if (how === 'always') settings().linkAllow = [...new Set([...settings().linkAllow, it.key])];
  changed();
  if (how === 'later') return;
  if (how === 'back') cannotClose = await shutPage(it.app, it.url, it.key) === 'open';
  if (my.desk) lower();
  returnTo(it.app);
}
/** The browsers to ask, as paths, and those that can't be asked. */
function browsers() {
  if (isWin) { const open = openApps(); return { ask: open.filter(browserAt), silent: open.filter(isSilent) }; }
  const have = installedApps().map((a) => a.path);
  const find = (name) => have.find((a) => `${nameOf(a)}.app` === name) || (!isMac && name === 'Dia.app' ? '/Applications/Dia.app' : null);
  return { ask: browserApps.map(find).filter(Boolean), silent: have.filter(isSilent) };
}
/** Read the page that is open in each browser now and say what would happen to it. This also brings up macOS's question. */
export async function tryLinks() {
  const { ask, silent } = browsers();
  const st = { ...settings(), ...(settings().linkMode === 'off' ? { linkMode: 'some' } : {}) };
  const out = [];
  for (const file of ask) {
    const said = await pages.peek(file);
    if (!said) continue;
    if (said.page) pages.error = null;
    const video = said.page && videoOf(said.page.url);
    if (video) Object.assign(said.page, await pages.about(file, video));
    const found = said.page && judge(said.page, st, new Set(), { read: readTitle });
    const topic = topicOf(found?.topic);
    out.push({ browser: nameOf(file), error: said.page ? null : explain(said, file) || `${nameOf(file)} has no page open that Ripen can see (${said.code}).`, title: topic?.hide ? null : said.page?.title, asks: !!found, by: found?.by, topic: topic?.name, word: topic?.hide ? null : found?.word, what: found?.what, category: said.page?.category, channel: topic?.hide ? null : said.page?.channel, why: said.page?.why });
  }
  for (const file of silent) out.push({ browser: nameOf(file), error: explain({ error: 'silent' }, file) });
  return out;
}

inState(() => ({ canLinks, linkError: pages.error, link: asking?.card || null }));
