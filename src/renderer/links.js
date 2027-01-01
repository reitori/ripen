// Pausing distracting links: the settings, and the card that comes up on a
// page that doesn't look like work. The main process decides when (`link` in
// the state). What counts is in shared/links.js.
import { cmd, h, icon, segmented, sheet, toggle } from './ui.js';
import { app, tagOf } from './state.js';
import { fmtTime } from '../shared/stats.js';
import { readRule } from '../shared/links.js';
import { TOPICS } from '../shared/link-topics.js';
import { computer, here } from './words.js';

// ---- Permission to use a browser --------------------------------------------
let question = null; let browsers = null;
function askBrowser() {
  browsers?.refresh();
  const next = app.s.browserRequest;
  if (question?.id === next?.id && question?.denied === next?.denied) return;
  const old = question; question = null;
  old?.close();
  if (!next) return;
  const { id, name, denied } = next;
  const answer = (choice) => cmd('setBrowser', { id, choice, reply: true });
  const me = sheet(`Block websites in ${name}?`, () => [
    h('p', { class: 'prose' }, 'Ripen can check the address and title of the active tab and close distracting pages during focus sessions, the morning block and challenges. A challenge runs all day.'),
    h('p', { class: 'empty' }, denied ? `First allow Ripen to control ${name} in System Settings > Privacy & Security > Automation.` : 'You can change this later in Settings > Focus Mode > Browsers.'),
    h('footer', {}, h('button', { class: 'btn quiet push', onclick: () => answer('never') }, 'Do not ask again'),
      h('button', { class: 'btn', onclick: () => answer('later') }, 'Not Now'),
      h('button', { class: 'btn primary', onclick: () => answer('allow') }, 'Add Browser')),
  ], { width: 456, className: 'link-card', onClose: () => { if (question === me) { question = null; answer('later'); } } });
  question = Object.assign(me, { id, denied });
}

export const browserCount = () => Object.values(app.s.settings.linkBrowsers).filter((v) => v === 'allow').length;
export function browserSheet() {
  let list = null; let shown = JSON.stringify(app.s.settings.linkBrowsers);
  const me = sheet('Browsers', () => [
    h('p', { class: 'prose' }, 'Choose where to block websites. While Pause Distracting Links, Morning Block or a challenge is active, Ripen asks about other supported browsers as you switch to them.'),
    h('p', { class: 'empty' }, here('macOS may also ask for permission under Privacy & Security > Automation. Firefox and Zen don’t share the active tab.', 'Vivaldi and Arc don’t share the active tab on Windows.')),
    !list ? h('p', { class: 'empty' }, 'Looking for browsers…') : h('div', { class: 'group' }, list.map(({ id, name, installed }) => {
      const choice = app.s.settings.linkBrowsers[id];
      const pick = (v) => cmd('setBrowser', { id, choice: v });
      const status = { allow: 'Added', never: 'Do not ask again', denied: 'Allow in macOS Automation settings' }[choice];
      return h('div', { class: 'row' }, h('span', { class: 'grow' }, h('b', {}, name), h('small', {}, status || (installed ? 'Ask when opened' : 'Ask when installed and opened'))),
        choice === 'never' && h('button', { class: 'btn quiet', onclick: () => pick('ask') }, 'Ask Again'),
        h('button', { class: 'btn', 'aria-label': `${choice === 'allow' ? 'Remove' : 'Add'} ${name}`, onclick: () => pick(choice === 'allow' ? 'ask' : 'allow') }, choice === 'allow' ? 'Remove' : 'Add'));
    })),
  ], { width: 480, onClose: () => { browsers = null; } });
  // The browser question can change the list while Settings is still open.
  browsers = { refresh() {
    const now = JSON.stringify(app.s.settings.linkBrowsers);
    if (shown !== now) { shown = now; me.redraw(); }
  } };
  cmd('listBrowsers').then((all) => { list = all; me.redraw(); });
}

// ---- The card ---------------------------------------------------------------
let card = null; let shown = null;
const filed = (category) => (category ? ` YouTube files it under ${category}.` : '');
const why = ({ by, topic, word, what, category }) => ({ yours: `“${word}” is on your list.`, topic: `This looks like ${topic}${word ? `, because of “${word}”` : ''}.${filed(category)}`,
  guess: `This doesn’t look like a ${what} for learning or work.${filed(category)}`, shut: 'YouTube and Reddit are closed in the morning, unless a session is running.', strict: 'You have not said yet that this site is for work.' }[by]);
/** Open or close the card, to match the state. */
export function askLink() {
  askBrowser();
  const { link: next } = app.s;
  if (JSON.stringify(next) === shown) return;
  shown = JSON.stringify(next);
  if (card && next && card.link.id === next.id) { card.link = next; card.redraw(); return; } // more is known about the same page now
  const old = card; card = null;
  old?.close();
  if (!next) return;
  let me = null;
  const answer = (how) => () => { card = null; me.close(); cmd('answerLink', how); };
  const look = { width: 430, className: 'link-card', onClose: () => { if (card === me) { card = null; cmd('answerLink', 'later'); } } };
  const page = (link) => h('div', { class: 'link-page' }, link.title || link.site ? [h('b', {}, link.title || link.site), link.title && h('small', {}, link.site)] : h('b', {}, `A page in ${link.browser}`));
  const blocked = (link) => {
    const left = Math.max(1, Math.ceil((link.until - Date.now()) / 60000));
    return [
      page(link), h('p', { class: 'prose' }, `${why(link)} ${left === 1 ? 'One minute' : `${left} minutes`} of your morning block left.`),
      h('p', { class: 'empty' }, link.closes ? `Ripen closes the tab in ${link.browser}. To end the morning block early, turn it off in Settings.` : `Ripen could not close the tab. Please close it in ${link.browser} yourself.`),
      h('footer', {}, h('button', { class: 'btn primary', onclick: answer('back') }, 'Okay'))];
  };
  const asked = (link) => [
    page(link), h('p', { class: 'prose' }, `You are in a ${tagOf(app.s.engine.tagId).name} session. ${why(link)}`),
    h('p', { class: 'empty' }, link.closes ? `Back to Work closes the tab in ${link.browser}. It’s for Work leaves ${link.reach || 'it'} open for this session.` : `Ripen could not close the last tab. Please close this one in ${link.browser} yourself.`),
    // No button has the keyboard at first: the person may still be typing in the browser when this comes up.
    h('footer', {}, h('button', { class: 'btn quiet push', title: `Ripen will not ask about ${link.reach || 'it'} again`, onclick: answer('always') }, 'Always Allow'),
      h('button', { class: 'btn', onclick: answer('keep') }, 'It’s for Work'), h('button', { class: 'btn primary', onclick: answer('back') }, 'Back to Work'))];
  me = card = sheet(next.until ? `Blocked until ${fmtTime(next.until, app.s.settings.hour24)}` : 'Are you on track?', (it) => { it.link ||= next; return (next.until ? blocked : asked)(it.link); }, look);
}

// ---- Settings ---------------------------------------------------------------
const MODES = [['off', 'Off'], ['some', 'Distractions'], ['strict', 'Anything Off Task']];
export const linkMode = () => ({ off: 'off', some: 'on', strict: 'strict' }[app.s.settings.linkMode]);
const set = (patch) => cmd('settings', patch);

/** A list of words, sites and links that can be added to. */
function rules(title, about, key, me, drafts) {
  const list = app.s.settings[key];
  const add = async () => {
    const text = box.value.trim();
    if (!readRule(text) || list.includes(text)) { box.select(); return; }
    drafts[key] = '';
    await set({ [key]: [...list, text] });
    me.redraw();
    document.querySelector(`.sheet input[data-key=${key}]`)?.focus();
  };
  const box = h('input', { type: 'text', maxlength: 300, 'data-key': key, placeholder: 'A word, a site or a link', 'aria-label': title, value: drafts[key] || '',
    oninput: () => { drafts[key] = box.value; }, onkeydown: (e) => { if (e.key === 'Enter' && !e.isComposing) add(); } });
  return h('div', { class: 'field' }, h('span', {}, title), h('p', { class: 'empty' }, about),
    list.length > 0 && h('div', { class: 'chips' }, list.map((text) => h('span', { class: 'chip' }, h('span', {}, text),
      h('button', { 'aria-label': `Remove ${text}`, title: 'Remove', onclick: async () => { await set({ [key]: list.filter((x) => x !== text) }); me.redraw(); } }, icon('close', 11))))),
    h('div', { class: 'adder' }, box, h('button', { class: 'btn', onclick: add }, 'Add')));
}

const verdict = (r) => (r.error ? r.error : `${r.asks ? `Ripen would ask. ${why(r)}` : `This stays open.${filed(r.category)}`}${r.channel ? ` The channel is ${r.channel}.` : ''}${r.why > '' && r.why !== 'none' ? ` ${r.browser} gives only the title of a video (${r.why}).` : ''}`);
export function linkSheet() {
  let tried = null; const drafts = {};
  sheet('Pause Distracting Links', (me) => {
    const { settings: st, linkError } = app.s;
    const pick = async (id, on) => { await set({ linkTopics: on ? [...st.linkTopics, id] : st.linkTopics.filter((x) => x !== id) }); me.redraw(); };
    return [
      segmented(MODES, st.linkMode, async (v) => { await set({ linkMode: v }); me.redraw(); }, 'Which pages'),
      h('p', { class: 'empty' }, { off: 'Every page stays open.',
        some: 'When you open a distracting page during a session, Ripen comes forward and asks if it is for work. On YouTube and Reddit it asks about everything that doesn’t look like learning, work or music.',
        strict: 'Ripen also asks once about every site that it does not know as a place to work or study.' }[st.linkMode]),
      linkError && h('p', { class: 'empty bad' }, linkError),
      st.linkMode !== 'off' && [
        h('div', { class: 'group topics' }, TOPICS.map((t) => h('div', { class: 'row' }, h('span', { class: 'grow' }, h('b', {}, t.name), h('small', {}, t.about)), toggle(st.linkTopics.includes(t.id), t.name, (on) => pick(t.id, on))))),
        rules('Also Ask About', 'A word counts when it is in the title of a page or in what you search for.', 'linkBlock', me, drafts),
        rules('Always Leave Open', 'These win over everything above, and over the morning block. For a YouTube channel, add its link, such as youtube.com/@3blue1brown.', 'linkAllow', me, drafts),
        h('div', { class: 'field' }, h('span', {}, 'Try It'), h('p', { class: 'empty' }, 'Check the current page in each open browser you’ve added.'),
          h('div', {}, h('button', { class: 'btn', onclick: browserSheet }, 'Manage Browsers')),
          Array.isArray(tried) && (tried.length ? h('div', { class: 'group' }, tried.map((r) => h('div', { class: 'row' }, h('span', { class: 'grow' }, h('b', {}, r.title || r.browser), h('small', { class: r.error ? 'bad' : '' }, verdict(r))))))
            : h('p', { class: 'empty' }, 'Add a supported browser and open a page in it.')),
          h('div', {}, h('button', { class: 'btn', disabled: tried === 'busy', onclick: async () => { tried = 'busy'; me.redraw(); try { tried = await cmd('tryLinks'); } catch { tried = null; } me.redraw(); } }, tried === 'busy' ? 'Looking…' : 'Check the Open Page'))),
      ],
      h('p', { class: 'empty' }, `In browsers you add, Ripen checks the address and title of the active tab${here(', and the category, channel and tags of a YouTube video when available', '')}. It checks during a session, the morning block, a challenge or a manual test. Your browsing history stays private. Ripen saves your choices on this ${computer()}.`),
    ];
  }, { width: 480 });
}
