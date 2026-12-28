// The challenge: for some days, YouTube and Reddit are closed, except for lectures.
// This file only decides. It has no screen, disk or browser code, and like
// shared/links.js it goes by the link, the title and, if the browser gives them,
// the category and the channel. main/challenge.js does the closing.
import { SUBJECT, STUDY, TOPICS } from './link-topics.js';
import { judge, plain, readLink, readRule, searched, under, videoOf, weigh } from './links.js';

export const [MIN_DAYS, MAX_DAYS] = [1, 365];
/** The lengths to choose from, in days. */
// OPEN QUESTION: is two weeks the right one to start with, and are these the lengths you want to pick from? Any number of days can be typed in too.
export const LENGTHS = [[3, '3 days'], [7, '1 week'], [14, '2 weeks'], [30, '30 days']];
export const FIRST_LENGTH = 14;

/** A whole number of days that a challenge can take, or null. */
export function readDays(text) {
  const n = Number(String(text ?? '').trim() || NaN);
  return Number.isInteger(n) && n >= MIN_DAYS && n <= MAX_DAYS ? n : null;
}

/** Asking to end early only starts a wait. The challenge goes on meanwhile, and the person can still take it back. */
// OPEN QUESTION: is a day the right wait? It should be long enough for a weak moment to pass.
export const EARLY_WAIT = 24 * 3600e3;
/** When a challenge stops: at its end, or when the wait is over (`quits`), whichever comes first. */
export const endOf = (run) => Math.min(run.until, run.quits ?? Infinity);
/** In its last day a challenge is over before a wait would be. */
export const canQuit = (run, now) => !run.quits && run.until - now > EARLY_WAIT;

const count = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
/** "13 days", "5 hours" or "12 minutes" until `until`, rounded up. */
export function timeLeft(until, now) {
  const min = Math.max(1, Math.ceil((until - now) / 60000));
  if (min < 60) return count(min, 'minute');
  return min <= 24 * 60 ? count(Math.ceil(min / 60), 'hour') : count(Math.ceil(min / 1440), 'day');
}

// ---- What is a lecture ------------------------------------------------------
const words = (text) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${text.trim().split(/\s+\|\s+/).join('|')})(?![\\p{L}\\p{N}])`, 'gu');
const hits = (title, re) => new Set([...title.matchAll(re)].map((m) => m[0])).size;

const between = (low, n, high) => Math.max(low, Math.min(high, n));

/** Channels where everything is a lesson. Known only when the browser lets Ripen read them. */
// OPEN QUESTION: which channels should always stay open in a challenge? These are my picks. Science shows such as Veritasium, Vsauce and Kurzgesagt are left out on purpose.
const CHANNELS = words(`mit (?:opencourseware|open learning|ocw) | mitx(?: videos)? | mitocw | alexander amini | stanford ?online | yale ?courses | cs50 | nptel.* | gresham college | institute for advanced study | lectures by walter lewin.*
  | khan academy.* | the organic chemistry tutor | professor leonard | michel van biezen | patrickjmt | nancypi | blackpenredpen | eddie woo | dr\\. trefor bazett | professor dave explains | bozeman science | crashcourse | freecodecamp\\.org | neso academy | all about electronics | the engineering mindset | jeff hanson | ali hajimiri | behzad razavi.* | long kong | ben eater
  | brian douglas | steve brunton | 3blue1brown | andrej karpathy | statquest with josh starmer | deeplearningai | abdul bari | flipping physics`);
const isLessons = (channel) => { const name = plain(channel); return !!name && name.match(CHANNELS)?.[0] === name; };

/** What only a lecture or a course says about itself. MIT's own numbers, such as 6.002, are among them. */
const LECTURE = words(`lectures? | lect?\\.? ?-? ?\\d+\\w? | lecturer | prof(?:essor|\\.)? \\w+ \\w+ | course at | recitation | rec \\d+ | open ?course ?ware | (?:mit )?ocw | mitx | edx | coursera | nptel | cs50\\w* | khan academy | crash course | (?:full|complete|free|university|college|online|video|intro(?:ductory)?|beginner'?s?) (?:\\w+ ){0,2}course | course (?:introduction|overview|outline) | mod(?:ule)?[- ]?\\d+ lec[- ]?\\d+
  | mit (?:res\\.?)?\\w{0,3}\\d*\\.\\w*\\d+\\w* | 6\\.002x? | \\d{1,2}\\.\\d{2,3}x | (?:cs|ee|ece|eecs|math|phys(?:ics)?|chem) ?\\d{2,3}[a-z]? | problem set \\d* | worked examples? | (?:solved|practice) problems? | seminar | colloquium | masterclass | bootcamp`);
/** Lectures go by numbers: "21. Periodic Lattices", "17.3 Center of Mass", "L2.3 Interferometers" and "14.2.1 Memory" at MIT, or just "Week 8". Hardly any other video starts like this. */
const COURSEWORK = /^\d{1,2}[a-z]?[.:] ?(?=[a-z])|^\d{1,2}\.\d{1,2}:? (?:- )?(?=[a-z])(?!million|billion|hours?|inch|k\b|magnitude|lbs?\b|x\b)|^\d+\.\d+\.\d+:? |^(?:mega-)?(?:l|r|s|lec|rec|ses|class)\.? ?\d+(?:[.-]\d+)*\.?:? (?=[a-z|])|^(?:week|lecture|section|class|lesson|unit|chapter) \d+[a-z]?$|\| mit /g;
/** And these are used elsewhere too: "Chapter 5: Cells", "Quotient Rule, Ex 2", "Limits (3 of 12)". */
const NUMBERED = /^(?:unit |ch(?:apter|\.)? ?|lesson |week |topic |session |tutorial )?\d+(?:\.\d+)*[a-z]?(?:\.|:| ?[-|)]) ?(?=[a-z])|\((?:part )?\d+ of \d+[):]|\b(?:lesson|chapter|unit|topic|tutorial|exercise|module|ex\.?|example|problem|quiz) #?\d+/g;
/** How a lesson talks about its subject. */
const TEACHES = words(`explained | explanation | intro(?:duction)? to | introduction | basics | fundamentals | principles? | propert(?:y|ies) of | definition | derivation | derive | deriving | solved | solution | solving | solve | examples? | exercises? | equations? | formulas? | method | analysis | calculat(?:e|ing|ion) | proof | theorem | theory | law of | laws of | configuration | function | functions | characteristics | conversion of | construction of | classification of | working of | what is(?: an?)? | how to (?:find|solve|calculate|derive|use|prove) | (?:part )?\\d+/\\d+ | continued | (?:exam|quiz|midterm|final) review | visuali[sz]ed | demonstrated | using | from scratch`);
/** The words of circuits and of the sciences around them, which the list for sessions doesn't have. */
const SCIENCE = words(`circuits? | (?:analog|digital|power|basic) electronics | electronics (?:tutorial|for beginners|basics) | electrical engineering | electric(?:al)? (?:fields?|potential|circuits?|current|flux) | kirchhoff'?s? | kvl | kcl | ohm'?s law | op[- ]?amps? | operational amplifiers? | amplifiers? | resistors? | resistivity | (?:load|series|parallel|equivalent|internal|input|output) resistance | capacit(?:ors?|ance) | induct(?:ors?|ance) | impedance | phasors? | transistors? | mosfets? | bjts? | jfets? | cmos | diodes? | rectifiers? | rl?c | rlc | thevenin'?s? | norton'?s? (?:theorem|equivalent)
  | voltages? | (?:voltage|current|dependent|controlled) sources? | source transformation | super ?(?:node|mesh) | zener | photodiodes? | led driver | pwm | pulse width modulation | butterworth | 555 timer | root mean square | power factor | (?:buck|boost) converters? | h[- ]bridge | [ds]ram | cache memory | multimeter | oscilloscope | breadboard
  | nod(?:e|al) (?:voltage|analysis|method) | mesh (?:current|analysis) | superposition | small[- ]signal | voltage dividers? | logic gates? | flip[- ]?flops? | combinational | boolean | karnaugh | k-?maps? | adders? | multiplexers? | state machines? | semiconductors? | pn junction | (?:negative|positive) feedback | oscillators? | multivibrators? | schmitt | comparators? | clippers? | clampers? | ripple | two[- ]port | sinusoids? | (?:periodic|orthogonal|even|odd|continuous|discrete)(?: and \\w+| time)* signals? | shift registers? | (?:de|en)coders? | (?:mealy|moore) | (?:finite )?automat(?:a|on) | [nd]fa | bode plots? | transfer functions? | (?:low|high|band)[- ]pass | (?:active|passive|rc|digital|kalman) filters? | adc | dac | verilog | vhdl | fpga | microcontrollers?
  | (?:pre-?)?(?:algebra|calculus) | trigonometry | eigen\\w+ | thermodynamics | kinematics | quantum mechanics | electromagnetism | (?:organic|inorganic|physical|general) chemistry | biochemistry | mitosis | meiosis | cell (?:division|cycle|structure) | photosynthesis | anatomy (?:and|&) physiology | operating systems? | virtual memory | computer architecture | data structures? | algorithms? | compilers? | machine learning | deep learning | neural networks? | (?:micro|macro)economics | gcse | a[- ]levels?
  | linear algebra | laplace | fourier | z-transform | convolution | signals and systems | control (?:systems|theory) | vectors? | matri(?:x|ces) | determinants? | limits (?:of|at|and) | theorems? | proofs? (?:of|by|that|for) | (?:arithmetic|geometric|convergent|taylor|power|infinite) (?:sequences?|series) | linear transformations? | null ?spaces? | phase plane | odes? | pdes? | (?:quotient|product|chain|power) rule | implicit differentiation | (?:partial )?derivatives? | integration by | divergence | parabolas? | (?:rational|algebraic) expressions? | random variables? | standard deviation | variance | word problems? | decimals | logarithms? | exponential functions? | fractions? | factoring | trig(?:onometric)? | conics? | graph theory | topology | set theory | number theory | group theory | combinatorics | (?:convex|constrained) optimization | gradients? | markov | bayes(?:ian)?
  | newton'?s | momentum | torque | (?:static|kinetic) friction | (?:kinetic|potential) energy | conservation of | cent(?:er|re) of mass | (?:angular|relative) (?:velocity|impulse|acceleration) | projectile motion | snell'?s | diffraction | optics | electric charge | vsepr | (?:special|general) relativity | electro\\w+ | magnet(?:ic|ism) | gauss'?s? | maxwell'?s? | faraday'?s? | ampere'?s? | schrodinger | wave ?functions? | entropy | enthalpy | equilibrium | molar(?:ity)? | molecul(?:e|es|ar) | orbitals? | acids? | redox | oxidation | stoichiometry | (?:chemical|displacement|combustion) (?:equations?|reactions?) | thermochemistry | enzymes? | dna | rna | proteins? | recursi(?:on|ve) | binary (?:search|trees?|numbers?|addition) | turing machines? | big o | arrays? | pointers? | linked lists? | hash(?:ing| tables?| maps?) | sorting | dynamic programming | shortest paths? | divide and conquer | system calls? | page ?rank | transformers? | (?:self|multi-head)[- ]attention | llms? | reinforcement learning | gradient descent | backpropagation`);
/** What a lecture hardly ever has in its title. */
const FUN = words(`pranks? | pranked | funn(?:y|iest) | hilarious | reacts? | reacting to | (?:my|first|live|funny|kids?|the internet'?s?) reactions? | reactions? (?:to|video|compilation) | memes? | parody | v?logs? | compilation | rants? | drama | asmr | (?:official )?trailers? | teaser | episodes? | ep\\.? ?\\d+ | s\\d+ ?e\\d+ | highlights | skit | comedy | stand[- ]?up | comedian | podcast | unboxing | haul | mukbang | challenge | try not to | gone wrong | exposed | destroy(?:s|ed) | insane | crazy(?:iest)? | epic | craziest | scar(?:y|iest) | creepy(?:iest)? | haunted | ghosts? | ufos? | aliens? | lyrics? | official (?:music )?video | music video | remix | cover | full album | feat\\.? | ft\\.? | karaoke | live (?:at|from|performance) | concert | my (?:mom|dad|wife|husband|boyfriend|girlfriend|ex|life|day|crush)
  | girlfriend | boyfriend | nba | nfl | wwe | ufc | tier list | ranking | ranked | top \\d+ | \\d+ (?:things|reasons|facts|signs|times|people|mistakes) | documentary | full movie | movie | movies | netflix | tv show | celebrit(?:y|ies) | billionaires? | millionaires? | get rich | day in (?:the|my) life | morning routine | room tour | house tour | gets? lectured | lectur(?:es|ed|ing) (?:his|her|my|a|the|their|on air|me|him|us) | storytime | story time | update video | giveaway | sermons? | pastor | prophe(?:t|cy|tic) | quran | trump | biden | binary options? | trading | forex | crypto\\w* | bitcoin | gear | unbelievable | cursed | nasa (?:hid\\w*|tampers) | dark history | sailing | workout | recipes? | fortnite | minecraft | roblox | gta`);
/** How much each category that YouTube files videos under speaks for a lecture. */
const FILED = { Education: 1.5, 'Science & Technology': 0.5, 'Howto & Style': -1.5, 'News & Politics': -2, 'Nonprofits & Activism': -1, Entertainment: -2.5, Gaming: -5, Comedy: -4, Music: -4, Sports: -4, 'Film & Animation': -2.5, 'People & Blogs': -0.5, 'Pets & Animals': -3, 'Travel & Events': -3, 'Autos & Vehicles': -3 };
/** Topics that a lecture doesn't come from. AI Doom and Feeling Behind are not among them: a lecture on AI is still a lecture. */
const NEVER = TOPICS.filter((t) => ['games', 'adult', 'shows', 'gossip', 'shopping'].includes(t.id) && t.sure);

/**
 * How much a video looks like a lecture. From BAR on it stays open. Its title has to
 * say that it is a lesson, or name a subject and sound like teaching.
 * `read` is readTitle in main/titles.js.
 */
export function lectureScore({ title, category = null, channel = '' }, read) {
  const own = title.replace(/ - YouTube$/, ''); const name = plain(own);
  if (!name) return 0;
  if (isLessons(channel)) return 9;
  const says = hits(name, LECTURE) + hits(name, COURSEWORK); const subject = Math.min(3, (SUBJECT.test(name) ? 1 : 0) + hits(name, SCIENCE)); const numbered = hits(name, NUMBERED) > 0;
  const study = STUDY.test(name); const teaches = hits(name, TEACHES) > 0;
  // A clever title is not enough, and neither is a subject such as Linux or ancient Rome, unless something says that it is taught.
  if (!says && !hits(name, SCIENCE) && !numbered && !(subject && (study || teaches))) return 0;
  const sound = read ? read(own) : { learn: 0, music: 0, games: 0, sports: 0 };
  let score = (says ? 4 : 0) + (says > 1 ? 1 : 0) + subject * 1.5 + (study ? 1 : 0) + (numbered ? 1.5 : 0) + (teaches ? 1 : 0);
  score += between(-2.5, sound.learn * 0.6, 2) - between(0, sound.games, 3) - between(0, sound.music + 1, 3) - between(0, sound.sports, 3);
  score -= 4 * Math.min(2, hits(name, FUN)) + (NEVER.some((t) => weigh(t, name)[0] >= 2) ? 3 : 0);
  return score + (FILED[category] ?? 0);
}
export const BAR = 2;
export const isLecture = (video, read) => lectureScore(video, read) >= BAR;

// ---- What is closed ---------------------------------------------------------
/** The ids that YouTube puts into links: which list a video is played from. */
const listOf = (url) => { try { return new URL(url).searchParams.get('list'); } catch { return null; } };

/**
 * What the person typed to leave open, the way it is kept: a video, a playlist or a
 * channel on YouTube, or a community or a post on Reddit. Null for anything else.
 */
// OPEN QUESTION: a whole site ("youtube.com") or a word ("physics") is refused here, so that the challenge can't be emptied in one go. Is that right?
export function readOpen(text) {
  const link = readRule(text)?.link;
  if (!link) return null;
  const url = /^https?:/i.test(text.trim()) ? text.trim() : `https://${text.trim()}`;
  const video = videoOf(url); const page = readLink(url);
  if (video) return `youtube.com/watch?v=${video}`;
  if (page.host === 'youtube.com') {
    const list = listOf(url);
    if (page.path === '/playlist' && list) return `youtube.com/playlist?list=${list}`;
    return /^youtube\.com\/(?:@[^/?#\s]+|channel\/[\w-]+)/.exec(link)?.[0] || null;
  }
  return /^reddit\.com\/r\/[\w-]+(?:\/comments\/\w+)?/i.exec(link)?.[0] || null;
}

/** Parts of YouTube without videos to watch. */
// OPEN QUESTION: YouTube Music stays open, since it plays songs and not videos. Music videos on YouTube itself are closed. Should YouTube Music close too?
const OTHER = ['music.youtube.com', 'studio.youtube.com'];
/** Whether the challenge has the say about this page. */
export function isIts(url) {
  const page = readLink(url);
  return !!page && !OTHER.includes(page.host) && ['youtube.com', 'youtube-nocookie.com', 'reddit.com', 'redd.it'].some((site) => under(page, site));
}

/** A video to follow along with. */
const WORKOUT = /\b(?:workouts?|hiit|tabata|yoga|pilates|stretch(?:es|ing)?|cardio|exercises?|abs|core|full[- ]body|warm[- ]?up|cool[- ]?down|mobility|dumbbells?|kettlebells?|calisthenics|push[- ]?ups?|squats?|barre|zumba|follow[- ]along)\b/;
const ALL_BUT_VIDEOS = TOPICS.map((t) => t.id).filter((id) => id !== 'videos');
/**
 * Why the challenge closes this page, or null when it stays open. `page` is as in judge() in links.js,
 * `open` is what the person leaves open, and `training` is on during a workout session. The answer is { why, sure }, and `sure` when the link alone says so.
 */
export function closes(page, open, read, training = false) {
  const { url, title, channelKey } = page;
  if (!isIts(url)) return null;
  const at = readLink(url); const list = listOf(url);
  if (open.some((rule) => (rule.includes('?list=') ? list === rule.split('?list=')[1] : under(at, rule) || channelKey?.toLowerCase() === rule.toLowerCase()))) return null;
  // OPEN QUESTION: all of Reddit is closed, study communities such as r/ECE and r/learnpython too. A single community can be left open by its link. Is that what you want?
  if (!under(at, 'youtube.com') && !under(at, 'youtube-nocookie.com')) return { why: 'reddit', sure: true };
  if (at.path.startsWith('/shorts')) return { why: 'short', sure: true };
  // OPEN QUESTION: a workout video stays open during a Workout session, and only then. Or should those close as well?
  if (training && videoOf(url) && WORKOUT.test(plain(title))) return null;
  if (videoOf(url)) return isLecture(page, read) ? null : { why: 'video', sure: false };
  if (at.host !== 'youtube.com') return { why: 'video', sure: true }; // YouTube TV and the like
  // The front page, channels, playlists and searches lead to the lectures, so these stay open, unless they are about games, shows and so on.
  // OPEN QUESTION: should YouTube's front page close as well? Then lectures can only be opened from a link, a playlist or a search.
  const query = searched(url);
  if (query && isLecture({ title: query }, read)) return null;
  const found = judge({ url, title }, { linkMode: 'some', linkTopics: ALL_BUT_VIDEOS, linkBlock: [], linkAllow: [] }, new Set(), { read });
  return found && { why: query ? 'search' : 'page', sure: found.sure };
}
