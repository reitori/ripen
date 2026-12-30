import assert from 'node:assert/strict';
import test from 'node:test';
import { ALL_TOPICS, judge, readLink, readRule, says, under } from '../src/shared/links.js';
import { startsMorning } from '../src/shared/morning.js';
import { Pages, isBlank, readLine, readVideo } from '../src/main/pages.js';
import { readTitle } from '../src/main/titles.js';

const st = (more) => ({ linkMode: 'some', linkTopics: ALL_TOPICS, linkBlock: [], linkAllow: [], ...more });
const video = (title) => ({ url: 'https://www.youtube.com/watch?v=abc', title: `${title} - YouTube` });
const topic = (title) => judge(video(title), st())?.topic ?? null;
const read = readTitle;
/** What Ripen makes of a video, by its title and perhaps its category. */
const seen = (title, more) => judge({ ...video(title), ...more }, st(), new Set(), { read })?.topic ?? null;
const search = (words, at = 'https://www.google.com/search?q=') => judge({ url: at + encodeURIComponent(words), title: `${words} - Google Search` }, st(), new Set(), { read })?.topic ?? null;

test('gaming is asked about, making games is not', () => {
  for (const t of ['GTA 6 Funny Moments & Epic Gameplay', 'Don\'t let your friends play GTA 6 like this #gta6', 'I Played the Elden Ring DLC', 'Pokémon speedrun world record', 'Top 10 Best Games of 2026', 'Let’s Play Stardew Valley']) assert.equal(topic(t), 'games', t);
  for (const t of ['How to Make a Platformer in Unity', 'Making Minecraft in Unreal Engine', 'Game Theory, lecture 4', 'Solving Wordle using information theory', 'The Olympic Games of 1936', 'Rust for beginners', 'Half-life and radioactive decay']) assert.equal(topic(t), null, t);
});
test('AI doom is asked about, other AI pages stay open', () => {
  for (const t of ['\'AI won\'t just take your job, it will take EVERY job\'', 'Experts Warn Artificial Intelligence Will Lead To Human Extinction', 'We\'re Not Ready for Superintelligence', 'Ex-Google CEO WARNING: “AI APOCALYPSE IN 2026”', 'Is AI really going to eliminate half of all white-collar jobs?', 'The White Collar Job Collapse Is Happening Right NOW', 'Is coding dead?', 'How AI Could End Humanity']) assert.equal(topic(t), 'doom', t);
  for (const t of ['Building AI Agents that actually work (Full Course)', 'AI Alignment Explained', 'How Large Language Models Work', 'How to Become an AI Engineer in 2027? (Complete Roadmap)', 'OpenAI announces a new model', 'How I use Claude to replace spreadsheets', 'Google kills Earth AI generator after one day', 'DeepSeek warns of a significant price rise', 'He just took a job at OpenAI', 'Terminator 2 explained']) assert.equal(topic(t), null, t);
});
test('feeling behind in life is asked about, being behind in class is not', () => {
  for (const t of ['Feeling Behind in Your 20s', 'You Are Wasting Your 20s', 'You’re Not Behind. The Internet Broke Your Clock.', 'Average Net Worth By Age', 'How to Stop Comparing Yourself to Others', '22 year old millionaire shows his day', 'Quarter life crisis']) assert.equal(topic(t), 'behind', t);
  for (const t of ['5 Tips for when you\'re falling behind in your classes and how to catch up', 'How To Catch Up On Lecture When You\'re Behind', 'Behind the scenes at NASA', 'The life of Marie Curie', 'Why the 1920s were roaring', 'I\'m Stuck in 2013 #coding']) assert.equal(topic(t), null, t);
});
test('NSFW, by site and by title', () => {
  assert.equal(judge({ url: 'https://www.pornhub.com/', title: 'x' }, st()).topic, 'adult');
  assert.equal(judge({ url: 'https://some-hentai-site.net/a', title: 'x' }, st()).topic, 'adult');
  assert.equal(topic('NSFW compilation'), 'adult');
  for (const t of ['Sex education in schools', 'The nude in Renaissance painting', 'How I quit porn', 'Middlesex county budget']) assert.equal(topic(t), null, t);
});
test('on YouTube a video is asked about unless it looks like learning, work or music', () => {
  for (const t of ['You Fell for the Devil\'s Con Too | Werwulf Ending Explained', 'he actually did it', 'We Need To Talk.', 'I Bought The Cheapest House In America', 'Why MythBusters Fell OFF', 'The CREEPIEST Cases of People Disappearing', 'Everything i ate in NYC', 'Oppenheimer (2023) Movie Recap', 'I tried every flavor']) assert.ok(seen(t), t);
  assert.equal(seen('When A Horror Game Pretends To Be "Cozy"'), 'games');
  assert.equal(seen('You Fell for the Devil\'s Con Too | Werwulf Ending Explained'), 'shows');
  for (const t of ['Linear algebra, lecture 1', 'Python for beginners: full course', 'How to Make a Platformer in Unity', 'Game Theory, lecture 4', 'Database Indexing Explained: How B-Trees Make Queries Fast', 'AP World History: causes of World War I', 'How Large Language Models Work', 'Excel Pivot Tables for Beginners', 'lofi hip hop radio - beats to relax/study to', '10 hours of rain sounds', 'Study with me 50/10 pomodoro']) assert.equal(seen(t), null, t);
});
test('the category of a video decides when it is known', () => {
  assert.equal(seen('he actually did it', { category: 'Education' }), null);
  assert.equal(seen('he actually did it', { category: 'Music' }), null);
  assert.equal(seen('one more time', { category: 'Gaming' }), 'games');
  assert.equal(seen('What a night', { category: 'Entertainment' }), 'videos');
  assert.equal(seen('How to Make a Platformer in Unity, full tutorial for beginners', { category: 'Gaming' }), null);
  assert.ok(seen('You Are Wasting Your 20s', { category: 'Education' }));
  // An answer counts for the channel, and so does a link to it on either list.
  const v = { ...video('one more time'), category: 'Gaming', channel: 'Some Gamer', channelKey: 'youtube.com/@SomeGamer', name: null, tags: [] };
  assert.equal(judge(v, st(), new Set(), { read }).key, 'youtube.com/@SomeGamer');
  assert.equal(judge(v, st(), new Set(['youtube.com/@SomeGamer']), { read }), null);
  assert.equal(judge(v, st({ linkAllow: ['youtube.com/@somegamer'] }), new Set(), { read }), null);
  assert.equal(judge(v, st({ linkTopics: ['videos'] }), new Set(), { read }), null); // games are fine for this person
});
test('Reddit is asked about, except places to learn', () => {
  const on = (path, title = 'x') => judge({ url: `https://www.reddit.com${path}`, title }, st(), new Set(), { read });
  assert.deepEqual(on('/r/AskMen/comments/1/what', 'What do you regret? : r/AskMen'), { by: 'guess', topic: 'videos', what: 'post', key: 'reddit.com/r/AskMen', sure: false });
  assert.equal(on('/r/learnpython/comments/1/how', 'How do I sort a list? : r/learnpython'), null);
  assert.equal(on('/r/AskHistorians/'), null);
});
test('a search counts for the words searched for, on every site that shows them in its link', () => {
  for (const at of ['https://www.google.com/search?udm=2&q=', 'https://www.bing.com/images/search?q=', 'https://duckduckgo.com/?q=', 'https://search.yahoo.com/search?p=', 'https://www.youtube.com/results?search_query=', 'https://www.reddit.com/search/?q=', 'https://search.brave.com/search?q=']) assert.equal(search('baddies with some fatties', at), 'adult', at);
  for (const [t, words] of [['adult', 'sydney sweeney bikini'], ['adult', 'thicc anime girls'], ['games', 'gta 6 release date'], ['shows', 'werwulf ending explained'], ['shows', 'soap2day'], ['shows', 'watch dune part two free online'], ['gossip', 'lakers vs celtics'], ['doom', 'is ai going to take my job'], ['shopping', 'cheap flights to japan']]) assert.equal(search(words), t, words);
  for (const words of ['breast cancer screening guidelines', 'why do my breasts hurt', 'sex linked inheritance', 'female reproductive anatomy', 'game theory nash equilibrium', 'naked options strategy', 'python list comprehension', 'causes of world war 1', 'netflix system design', 'std symptoms', 'cleavage furrow mitosis']) assert.equal(search(words), null, words);
});
test('free streaming sites are known by name, whatever the address ends in', () => {
  const on = (host) => judge({ url: `https://${host}/a`, title: 'x' }, st())?.topic ?? null;
  for (const h of ['soap2day.rs', 'ww2.soap2day.pe', 'fmoviesz.to', 'fmovies24.cc', '123movieshub.tc', 'putlocker.pe', 'myflixerz.to', 'hianimez.to', '9animetv.to', 'gogoanime3.co', 'mangakakalot.gg', 'asuracomic.net', 'thepiratebay.org']) assert.equal(on(h), 'shows', h);
  for (const h of ['thestreameast.to', 'crackstreams.dev', 'methstreams.com', 'sportsurge.net', 'footybite.to']) assert.equal(on(h), 'gossip', h);
  for (const h of ['streamlit.io', 'animejs.com', 'cloudflarestream.com', 'essex.ac.uk', 'influxdata.com', 'mongodb.com', 'netflixtechblog.com']) assert.equal(on(h), null, h);
});
test('an answer about a site counts for the whole site', () => {
  const at = (url) => ({ url, title: 'x' });
  const { key } = judge(at('https://www.amazon.com/dp/B0'), st());
  assert.equal(key, 'amazon.com');
  assert.equal(judge(at('https://www.amazon.com/s?k=desk'), st(), new Set([key])), null);
});
test('the morning block closes YouTube and Reddit as a whole', () => {
  const shut = (url, more) => judge({ url, title: 'Linear algebra, lecture 1' }, st(more), new Set(), { read, shut: true })?.by ?? null;
  assert.equal(shut('https://www.youtube.com/'), 'shut');
  assert.equal(shut('https://www.youtube.com/watch?v=abc'), 'shut');
  assert.equal(shut('https://www.reddit.com/r/learnpython'), 'shut');
  assert.equal(shut('https://music.youtube.com/'), null);
  assert.equal(shut('https://docs.google.com/document/d/1'), null);
  assert.equal(shut('https://www.youtube.com/watch?v=abc', { linkAllow: ['youtube.com/watch?v=abc'] }), null);
});
test('the morning starts once a day, with the first use after a rest', () => {
  const at = (h, m = 0) => new Date(2026, 11, 27, h, m).getTime();
  assert.equal(startsMorning({ used: at(0, 40), day: '2026-12-26' }, at(8)), true);
  assert.equal(startsMorning({ used: at(6, 30), day: '2026-12-26' }, at(8)), false); // up all night
  assert.equal(startsMorning({ used: at(0, 40), day: '2026-12-27' }, at(9)), false); // it has been
  assert.equal(startsMorning({ used: at(9), day: '2026-12-26' }, at(15)), false); // not a morning
  assert.equal(startsMorning({ used: at(-5), day: '2026-12-26' }, at(2)), false);
});
test('what the browser says about a video', () => {
  const said = { category: 'Gaming', channel: 'Some Gamer', channelKey: 'youtube.com/@SomeGamer', name: null, tags: [] };
  assert.deepEqual(readVideo('video abc\nGaming\nSome Gamer\n/@SomeGamer\n', 'abc'), said);
  assert.deepEqual(readVideo(JSON.stringify('video abc\nGaming\nSome Gamer\n/@SomeGamer'), 'abc'), said);
  assert.deepEqual(readVideo('early abc\n\nSome Gamer\n/@SomeGamer\nhe did it\nphysics , how magnets work', 'abc'), { category: null, channel: 'Some Gamer', channelKey: 'youtube.com/@SomeGamer', name: 'he did it', tags: ['physics', 'how magnets work'] });
  assert.equal(readVideo('video other\nGaming\nx\n/@x', 'abc'), null); // the page has moved on
  assert.equal(readVideo('missing value', 'abc'), null);
});
test('sites: only the distracting part of a site counts', () => {
  const on = (url, title = 'x') => judge({ url, title }, st())?.topic ?? null;
  assert.equal(on('https://www.youtube.com/', '(3) YouTube'), null); // recommendations never count
  assert.equal(on('https://www.youtube.com/shorts/abc'), 'feeds');
  assert.equal(on('https://www.youtube.com/results?search_query=gta+6', 'gta 6 - YouTube'), 'games');
  assert.equal(on('https://www.reddit.com/'), 'feeds');
  assert.equal(on('https://www.reddit.com/r/learnpython/comments/1/how', 'How do I sort a list?'), null);
  assert.equal(on('https://twitter.com/home'), 'feeds');
  assert.equal(on('https://www.instagram.com/direct/inbox/'), null);
  assert.equal(on('https://www.amazon.com/dp/B0'), 'shopping');
  assert.equal(on('https://aws.amazon.com/s3/'), null);
  assert.equal(on('https://docs.google.com/document/d/1', 'Essay: is GTA gameplay art?'), null); // your own work
  assert.equal(on('https://claude.ai/chat/1', 'Will AI take my job'), null);
  assert.equal(on('dia://newtab', 'GTA'), null);
  assert.equal(on('https://notnetflix.com/'), null);
});
test('the words and links of the person come first', () => {
  const v = video('Soap opera episode 4');
  assert.deepEqual(judge(v, st({ linkBlock: ['soap opera'] })), { by: 'yours', word: 'soap opera', key: 'youtube.com/watch?v=abc', sure: false });
  assert.equal(judge(video('GTA physics lecture'), st({ linkAllow: ['physics'] })), null);
  assert.equal(judge(video('GTA 6 gameplay'), st({ linkAllow: ['youtube.com'] })), null);
  assert.equal(judge(video('GTA 6 gameplay'), st({ linkTopics: ['doom'] })), null);
  assert.equal(judge(video('GTA 6 gameplay'), st({ linkMode: 'off' })), null);
  assert.equal(judge(video('GTA 6 gameplay'), st(), new Set(['youtube.com/watch?v=abc'])), null);
  // What Always Allow writes down is that page and no other.
  const search = judge({ url: 'https://www.google.com/search?q=gta+6+map&sca=1', title: 'gta 6 map - Google Search' }, st());
  assert.equal(judge({ url: 'https://www.google.com/search?q=gta+6+map', title: 'gta 6 map' }, st({ linkAllow: [search.key] })), null);
  assert.ok(judge({ url: 'https://www.google.com/search?q=gta+5', title: 'gta 5' }, st({ linkAllow: [search.key] })));
});
test('the strict mode asks once about each site that it does not know', () => {
  const s = st({ linkMode: 'strict' });
  assert.deepEqual(judge({ url: 'https://www.somewhere.com/a/b', title: 'x' }, s), { by: 'strict', key: 'somewhere.com', sure: true });
  assert.equal(judge({ url: 'https://www.somewhere.com/c', title: 'x' }, s, new Set(['somewhere.com'])), null);
  assert.equal(judge(video('Anything'), s).key, 'youtube.com/watch?v=abc');
  for (const url of ['https://www.youtube.com/', 'https://github.com/a/b', 'https://web.mit.edu/x', 'https://www.google.com/search?q=x', 'http://localhost:3000/']) assert.equal(judge({ url, title: 'x' }, s), null, url);
});
test('links and rules are read the way they are typed', () => {
  assert.equal(readLink('https://youtu.be/abc?si=1').key, 'youtube.com/watch?v=abc');
  assert.equal(readLink('about:blank'), null);
  assert.deepEqual(readRule(' https://www.reddit.com/r/gaming/ '), { link: 'reddit.com/r/gaming' });
  assert.deepEqual(readRule('GTA'), { words: 'gta' });
  assert.deepEqual(readRule('node.js'), { words: 'node.js' });
  for (const t of ['', '  ', '!', 'a']) assert.equal(readRule(t), null, JSON.stringify(t));
  assert.ok(under(readLink('https://old.reddit.com/r/Gaming/new'), 'reddit.com/r/gaming') && !under(readLink('https://reddit.com/r/gamingcirclejerk'), 'reddit.com/r/gaming'));
  assert.ok(says('gta6 is out', 'gta') && says('two cats', 'cat') && !says('start', 'art') && !says('category', 'cat'));
});
test('what the browser says is read line by line', () => {
  assert.deepEqual(readLine('page https://a.com/ (2) A title (*really*)'), { page: { url: 'https://a.com/', title: '(2) A title (*really*)' } });
  assert.deepEqual(readLine('page https://a.com/ '), { page: { url: 'https://a.com/', title: '' } });
  assert.deepEqual(readLine('error -1743 Not authorized to send Apple events to Dia.'), { error: 'denied', code: '-1743' });
  assert.deepEqual(readLine('error -1719 Can’t get window 1.'), { error: 'none', code: '-1719' });
  assert.deepEqual(readLine('12:15: syntax error: Expected end of line. (-2741)'), { error: 'old', code: '-2741' });
  assert.equal(readLine(''), null);
});

test('a title counts at once, unless it is still the old one or a placeholder', () => {
  const blank = (url, title) => isBlank({ url, title });
  for (const t of ['', 'YouTube', '(3) YouTube', 'www.youtube.com/watch?v=a', 'https://www.youtube.com/watch?v=a', 'Untitled', 'Loading…']) assert.ok(blank('https://www.youtube.com/watch?v=a', t), t);
  assert.ok(blank('https://www.reddit.com/r/x/comments/1/a', 'Reddit - Dive into anything'));
  for (const t of ['GTA 6 gameplay - YouTube', 'YouTube is changing - YouTube']) assert.ok(!blank('https://www.youtube.com/watch?v=a', t), t);
  const p = new Pages({ changed() {} });
  const hear = (url, title) => p.hear({ page: { url, title } });
  hear('https://a.com/1', 'One'); assert.ok(p.settling() <= 0); assert.ok(p.settling(true) > 300);
  hear('https://a.com/2', '(1) One'); assert.ok(p.settling() > 3900); // the link is new, the title is not
  const { page } = p; hear('https://a.com/2', 'Two'); assert.ok(p.settling() <= 0); assert.equal(p.page, page);
  hear('https://www.youtube.com/watch?v=a', 'YouTube'); assert.ok(p.settling() > 2400);
});
