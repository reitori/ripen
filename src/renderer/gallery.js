// The gallery, opened from Settings: every kind of piece that the person has collected in the theme that is on, and what
// is still to find. A click on one shows what the theme says about it and every session that grew it. All themes share
// this page. A theme that doesn't name its pieces, such as Regular, has one kind and its rare finds.
import { h, icon, segmented, sheet } from './ui.js';
import { section } from './about.js';
import { app, tagOf } from './state.js';
import { marked, markRow } from './marks.js';
import { rareFacts, sessionPanel } from './panel.js';
import { drawings, kindCount, lookOf, nameOf, pieceImg, sampleOf } from './pieces.js';
import { pieceGrid } from './summary.js';
import { One, many, one, theme } from './theme.js';
import { entryFor } from '../shared/facts.js';
import { gather } from '../shared/gallery.js';
import { fmtDur, fmtTime, longDate, shortDate } from '../shared/stats.js';

let open = null; // { me, tab, chosen, stamp, scroll }

const finished = () => app.s.sessions.filter((s) => s.status === 'done');
const alone = (look) => nameOf(look)?.[0] === look.rare.name;
function collection() {
  return gather(finished().map((s) => [s, lookOf(s)]), { kinds: kindCount(), rares: theme.t.pieces.rare, alone });
}
/** For the row in Settings. */
export function galleryCount() { const { found, left } = collection(); return `${found.length} of ${found.length + left.length}`; }

function named({ face, rare }) {
  if (rare) return [rare.name, rare.second];
  if (kindCount() === 1) return [One(), ''];
  return theme.t.pieces.names?.[face] || [`${One()} ${face + 1}`, ''];
}
/** What stands for a kind: the latest one that was grown, or for one that is still to find, how it could look. */
function lookFor({ face, rare, sessions }) {
  if (sessions.length) return { ...lookOf(sessions[0]), rare };
  return rare ? null : sampleOf(face);
}

// Detailed artwork takes a while, so it is drawn a few milliseconds at a time.
let waiting = [];
function paint() {
  for (const until = performance.now() + 12; waiting.length && performance.now() < until;) waiting.shift()();
  if (waiting.length) requestAnimationFrame(paint);
}
function picture(look, size) {
  const box = h('span', { class: 'pic', style: { width: `${size}px`, height: `${size}px` } });
  waiting.push(() => box.append(pieceImg('done', size, look)));
  return box;
}

const times = (n) => (n === 1 ? 'Once' : n === 2 ? 'Twice' : `${n} times`);
function tile(item) {
  const n = item.sessions.length; const [name, second] = named(item);
  // A rare find stays a surprise until it turns up.
  if (!n && item.rare) return h('div', { class: 'kept secret' }, h('span', { class: 'pic', style: { width: '88px', height: '88px' } }, icon('star', 34)), h('b', {}, 'Rare find'), h('small', {}, 'Now and then'));
  return h('button', { class: `kept${n ? '' : ' missing'}`, title: second || null, onclick: () => choose(item.key) }, picture(lookFor(item), 88), h('b', {}, name),
    n > 0 && h('small', {}, times(n)), item.rare && h('span', { class: 'rare' }, 'Rare'));
}
const body = () => document.querySelector('.gallery .sheet-body');
function choose(key) {
  if (key) open.scroll = body().scrollTop;
  open.chosen = key;
  open.me.redraw();
  body().scrollTop = key ? 0 : open.scroll;
  document.querySelector(key ? '.gallery .back' : '.gallery .on')?.focus({ preventScroll: true });
}

/** One session that grew it, with its day, as under Collected Today. */
function grown(s) {
  const tag = tagOf(s.tagId);
  return h('button', { class: 'find', title: `${fmtTime(s.start, app.s.settings.hour24)}, ${fmtDur(s.focusSec, ' ')}\nDouble-click for more`, ondblclick: (e) => sessionPanel(s.id, e.clientX), onkeydown: (e) => { if (e.key === 'Enter') sessionPanel(s.id); } },
    pieceImg('done', 60, lookOf(s)), h('b', {}, shortDate(s.start)), h('small', {}, h('i', { class: 'dot', style: { background: tag.color } }), h('span', {}, tag.name)));
}
/** One kind: what it is, and all of them. */
function closer(item) {
  const { sessions, rare } = item; const [name, second] = named(item); const n = sessions.length;
  const { facts } = theme.t;
  // A list has something else to say about each session. That stands in the session's own panel.
  const about = rare ? rareFacts({ rare }) : facts && !Array.isArray(facts.entries) && section(entryFor(facts, 0, name), facts);
  const row = (label, value) => [h('dt', {}, label), h('dd', {}, value)];
  return [
    h('button', { class: 'btn quiet back', onclick: () => choose(null) }, icon('left', 14), 'Back'),
    h('div', { class: 'closer' },
      h('div', { class: 'who' }, pieceImg('done', 170, lookFor(item)), h('h2', {}, name), second && h('p', {}, second), rare && h('span', { class: 'rare' }, 'Rare find'), markRow(name)),
      h('div', { class: 'says' },
        n > 0 ? h('dl', {}, row('Collected', times(n)), row(n > 1 ? 'First' : 'On', longDate(sessions.at(-1).start)), n > 1 && row('Latest', longDate(sessions[0].start)), row('Focus time', fmtDur(sessions.reduce((sum, s) => sum + s.focusSec, 0), ' ')))
          : h('p', { class: 'empty' }, 'You haven’t collected this one yet. Any finished session can bring it.'),
        about)),
    n > 0 && h('section', { class: 'every' }, h('h3', {}, n > 1 ? 'Your Sessions' : 'Your Session'), n > 12 ? pieceGrid(sessions, 670, { full: true, name: 'gallery' }) : h('div', { class: 'finds' }, sessions.map(grown))),
  ];
}

function contents() {
  waiting = [];
  const { found, left } = collection();
  const item = open.chosen && [...found, ...left].find((x) => x.key === open.chosen);
  // As tall for every page, so that the tabs stay where they are.
  const page = (...kids) => h('div', { class: `gallery-page${Math.max(found.length, left.length) > 10 ? ' tall' : ''}` }, ...kids);
  if (item) return page(closer(item));
  open.chosen = null;
  const list = open.tab === 'left' ? left : found;
  const all = page(
    segmented([['found', `Collected (${found.length})`], ['left', `Still to Find (${left.length})`]], open.tab, (tab) => { open.tab = tab; open.me.redraw(); body().scrollTop = 0; }, 'Gallery'),
    list.length ? h('div', { class: 'kepts' }, list.map(tile)) : h('p', { class: 'empty' }, open.tab === 'left' ? 'You have found every one.' : `Your first ${one()} will show up here.`),
  );
  paint();
  return all;
}
const stamp = () => `${theme.t.id}|${drawings}|${marked()}|${finished().map((s) => `${s.id}${s.start}${s.focusSec}${s.rare || ''}`).join()}`;

/** Draw again after a change to the sessions, the theme or the marks, and only then. */
export function refreshGallery() {
  if (!open || open.stamp === stamp()) return;
  const other = open.theme !== theme.t.id;
  if (other) { open.theme = theme.t.id; open.chosen = null; }
  open.stamp = stamp();
  open.me.redraw();
  if (other) body().scrollTop = 0;
}
export function gallerySheet() {
  open = { me: null, tab: 'found', chosen: null, stamp: stamp(), theme: theme.t.id, scroll: 0 };
  open.me = sheet('Gallery', contents, { width: 720, className: 'gallery', onClose: () => { open = null; waiting = []; } });
}
