// Is the page that is open right now a distraction? Decided on this Mac, from its
// link and its title, and for a video on YouTube also from its category and channel,
// if the browser gives them. Nothing about a page is saved or sent.
//
// Most sites count only when a topic knows them or their title. YouTube and Reddit are
// the other way round: what is there counts unless it looks like learning, work or music.
import { LEARNING, MAKING, MUSIC, SEARCH, STUDY, STUDY_SUBS, SUBJECT, TOOLS, TOPICS } from './link-topics.js';

/** Lower case, without accents, curly quotes or the count of unread messages in front. */
export const plain = (text) => String(text ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[\u2018\u2019\u02bc]/g, "'").replace(/[\u2010-\u2015]/g, '-').replace(/^\s*\(\d+\+?\)\s*/, '').replace(/\s+/g, ' ').trim().toLowerCase();

/** A link as { host, path, key }, where `key` is the same for the same page. Null for pages that aren't on the web. */
export function readLink(link) {
  let u; try { u = new URL(link); } catch { return null; }
  if (!/^https?:$/.test(u.protocol)) return null;
  let host = u.hostname.toLowerCase().replace(/^(www|m|mobile)\./, '');
  let path = u.pathname.replace(/\/+$/, '');
  let ask = ['v', 'q', 'search_query', 'query', 'id', 'p'].filter((k) => u.searchParams.has(k)).map((k) => `${k}=${encodeURIComponent(u.searchParams.get(k))}`).join('&');
  if (host === 'twitter.com') host = 'x.com';
  if (/^(old|new|np)\.reddit\.com$/.test(host)) host = 'reddit.com';
  if (host === 'youtu.be') { host = 'youtube.com'; ask = `v=${path.slice(1)}`; path = '/watch'; }
  return { host, path, key: `${host}${path}${ask ? `?${ask}` : ''}` };
}

/** What the person typed: a site or a link, or else words to look for in titles. Null when there is nothing to go by. */
export function readRule(text) {
  const t = String(text ?? '').trim();
  if (/^(https?:\/\/)?[\w-]+(\.[\w-]+)*\.(?!js\b)[a-z]{2,}(:\d+)?([/?#]\S*)?$/i.test(t)) {
    const l = readLink(/^https?:/i.test(t) ? t : `https://${t}`);
    if (l) return { link: l.key };
  }
  const words = plain(t);
  return /[\p{L}\p{N}]/u.test(words) && !/^[a-z0-9]$/.test(words) ? { words } : null;
}

/** Whether a page is `rule`, or lies below it. "reddit.com/" is the front page only. */
export function under(page, rule) {
  if (rule.includes('?')) return page.key === rule;
  const cut = rule.indexOf('/');
  const host = cut < 0 ? rule : rule.slice(0, cut);
  if (page.host !== host && !page.host.endsWith(`.${host}`)) return false;
  if (cut < 0) return true;
  const path = rule.slice(cut).toLowerCase(); const mine = page.path.toLowerCase();
  return path === '/' ? page.host === host && mine === '' : mine === path || mine.startsWith(`${path}/`);
}
/** Whole words, so that "art" isn't found in "start". A number or a plural s may follow: "gta" also finds "GTA6". */
export function says(title, words) {
  const esc = words.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?<![\\p{L}\\p{N}])${esc}(?:\\d+|'?s)?(?![\\p{L}\\p{N}])`, 'u').test(title);
}

const list = (text) => (text ? text.split('|').map((x) => x.trim()).filter(Boolean) : []);
const topics = TOPICS.map((t) => ({ ...t, sites: list(t.sites), except: list(t.except) }));
const [tools, learning, search] = [TOOLS, LEARNING, SEARCH].map(list);
const anyOf = (page, rules) => rules.some((r) => under(page, r));
const isSchool = (page) => /\.edu$|\.ac\.\w+$|\.edu\.\w+$/.test(page.host) || anyOf(page, learning);
const found = (title, re) => (re ? [...new Set([...title.matchAll(re)].map((m) => m[0].trim()).filter(Boolean))] : []);

/** How much a title, or the words of a search, sound like a topic: [points, the words that say so]. */
export function weigh(topic, title, { school = false, typed = false } = {}) {
  const alone = found(title, topic.alone);
  const counts = !topic.context || title.search(topic.context) >= 0;
  const slang = found(title, topic.typed);
  const sure = counts ? [...found(title, topic.sure), ...(typed ? slang : [])] : [];
  const hints = counts ? [...new Set([...found(title, topic.hints), ...(typed ? [] : slang)])].filter((w) => ![...sure, ...alone].some((s) => s.includes(w))) : [];
  let points = 2 * (sure.length + alone.length);
  points += points || hints.length >= (topic.need || 2) ? hints.length : 0;
  points -= Math.min(2, found(title, topic.unless).length);
  if (school && topic.scholarly) points -= 1;
  return [points, [...alone, ...sure, ...hints]];
}

/** What was searched for, on any site that puts it into its link, or null. */
export function searched(link) {
  let u; try { u = new URL(link); } catch { return null; }
  const at = (k) => u.searchParams.get(k)?.trim();
  return at('q') || at('search_query') || at('query') || (/(^|\.)yahoo\.com$/.test(u.hostname) && at('p')) || (/(^|\.)yandex\.\w+$/.test(u.hostname) && at('text')) || (/(^|\.)baidu\.com$/.test(u.hostname) && at('wd')) || null;
}

/** Asked like this, a search is after an answer, and a word like "breasts" is likely about health. */
const QUESTION = /^(?:what|why|when|where|which|who|does|do|did|is|are|can|should|how (?:to|do|does|did|long|much|many|often|common))\b/;

/** The id of the video on a YouTube link, or null. */
export function videoOf(link) {
  const page = readLink(link);
  if (page?.host !== 'youtube.com') return null;
  return (page.path === '/watch' ? page.key.match(/[?&]v=([\w-]+)/) : page.path.match(/^\/(?:live|clip|embed)\/([\w-]+)$/))?.[1] || null;
}
/** How much a title has to sound like learning, for each category that YouTube files videos under. 0 is where it is as likely as not. */
const BAR = { Education: -3, 'Science & Technology': -1.5, 'Howto & Style': 0.5, 'Nonprofits & Activism': 0.5, 'News & Politics': 1.5, Gaming: 3, Entertainment: 1.5, Comedy: 2, 'Film & Animation': 1.5, 'People & Blogs': 1, Sports: 2, 'Pets & Animals': 1.5, 'Travel & Events': 1.5, 'Autos & Vehicles': 1.5 };

/**
 * Why Ripen should step in at this page, or null when it stays open.
 * `page` is { url, title } and, for a video, { category, channel, channelKey } when they are known.
 * `st` is the settings. `kept` holds the pages, sites and channels that are for work in this session.
 * `read` tells how much a title sounds like learning, music or a game (see main/titles.js).
 * `shut` closes YouTube and Reddit as a whole.
 * The answer is { by: 'yours' | 'topic' | 'guess' | 'shut' | 'strict', topic, word, key }, and `sure` when the link alone says so.
 * `key` is what an answer to the question counts for: a page, a channel or a whole site.
 */
export function judge({ url, title, category = null, channel = '', channelKey = null }, st, kept = new Set(), { read = null, shut = false } = {}) {
  const page = readLink(url);
  if (!page || st.linkMode === 'off') return null;
  const tool = anyOf(page, tools); const school = isSchool(page);
  const query = tool || school ? null : searched(url);
  const video = videoOf(url);
  const name = plain(query ?? title);
  const reaches = (rule) => (rule.includes('?') ? page.key === rule : under(page, rule) || (!!channelKey && channelKey.toLowerCase() === rule.toLowerCase()));
  const all = plain(`${title} ${query || ''} ${channel || ''}`);
  const hit = (rules) => rules.map((text) => [text, readRule(text)]).find(([, r]) => r && (r.link ? reaches(r.link) : says(all, r.words)));
  if ([...kept].some(reaches) || hit(st.linkAllow)) return null;
  const mine = hit(st.linkBlock);
  if (mine) return { by: 'yours', word: mine[0], key: page.key, sure: !!readRule(mine[0]).link };
  const about = channelKey || page.key;
  const on = (id) => st.linkTopics.includes(id);

  let topic = null;
  for (const t of topics) {
    if (!on(t.id)) continue;
    const site = !anyOf(page, t.except) && (t.sites.find((r) => under(page, r)) || (!tool && !school && ((t.hosts?.test(page.host) && page.host) || (t.paths?.test(page.path) && `${page.host}${page.path.split('/').slice(0, 3).join('/')}`))));
    if (site) return { by: 'topic', topic: t.id, word: null, key: site, sure: true };
    if (topic || tool || !t.sure) continue;
    const [points, why] = weigh(t, name, { school, typed: !!query && !QUESTION.test(name) });
    if (points >= 2) topic = { by: 'topic', topic: t.id, word: why[0], key: about, sure: !!query };
  }
  if (shut && anyOf(page, ['youtube.com', 'reddit.com']) && !/^(music|studio)\./.test(page.host)) return { by: 'shut', key: page.host, sure: true };
  if (topic) return topic;

  const sound = read && !tool && !school ? read(video ? title.replace(/ - YouTube$/, '') : query ?? title.replace(/ : r\/\w+$/, '')) : null;
  if (sound) sound.learn += (STUDY.test(name) ? 1.5 : 0) + (SUBJECT.test(name) ? 1.5 : 0);
  if (video) {
    const music = category === 'Music' || (!category && sound?.music > 0.5) || MUSIC.test(name);
    if (music || MAKING.test(name) || (sound && sound.learn > (BAR[category] ?? 0))) return null;
    if (category === 'Gaming' || (!category && sound?.games > 1)) return on('games') ? { by: 'topic', topic: 'games', word: null, category, key: about, sure: false } : null;
    if (on('videos') && (sound || category)) return { by: 'guess', topic: 'videos', what: 'video', category, key: about, sure: false };
  } else if (query || !sound) { /* A search counts only for its words. */
    if (sound?.games > 2.5 && sound.learn < 0 && on('games')) return { by: 'topic', topic: 'games', word: null, key: about, sure: true };
  } else if (page.host === 'reddit.com') {
    const [, sub, post] = page.path.match(/^\/(?:r|user|u)\/([\w-]+)(\/comments\/)?/) || [];
    if (sub && on('videos') && !(STUDY_SUBS.test(sub) && page.path.startsWith('/r/')) && !(post && sound.learn > 1)) return { by: 'guess', topic: 'videos', what: 'post', key: `reddit.com${page.path.split('/').slice(0, 3).join('/')}`, sure: false };
  } else if (sound.games > 4 && sound.learn < -1 && on('games')) return { by: 'topic', topic: 'games', word: null, key: about, sure: false };

  if (st.linkMode !== 'strict' || tool || school || anyOf(page, search)) return null;
  // On sites that hold a bit of everything, each page is its own question.
  return { by: 'strict', key: anyOf(page, ['youtube.com', 'reddit.com', 'x.com', 'medium.com', 'substack.com']) ? about : page.host, sure: true };
}
export const topicOf = (id) => TOPICS.find((t) => t.id === id);
export const ALL_TOPICS = TOPICS.map((t) => t.id);
