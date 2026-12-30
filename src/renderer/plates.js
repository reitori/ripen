// Two framed plates beside the clock, for themes that ask for them. They show
// what the two latest finished sessions became, and a click leafs through the
// other kinds: right half for the next one, left half for the one before.
//
// The plates hang behind the pile, so pieces fall and are dragged in front of
// them. That means the pile's canvas gets the pointer first. Clicks that did
// not start on a piece are passed on from there.
import { h, icon } from './ui.js';
import { flip, marked, markLabel, showMarked } from './marks.js';
import { app } from './state.js';
import { lookOf } from './pieces.js';
import { theme } from './theme.js';

const SIDES = ['left', 'right'];
let kinds = []; // what each plate shows now
let latest = ''; // the sessions they follow, to notice when those change

/** What the plates show: pictures the theme has just for them, or its finished pieces. `of` then says which picture goes with which piece. */
const setOf = (t) => t.platePictures || { images: t.pieces.done.images, names: t.pieces.names || [], one: t.pieces.one };

/** The two plates to begin with: the latest finished sessions, then the theme's own choice. */
function begin() {
  const found = [];
  const add = (kind) => { if (kind >= 0 && !found.includes(kind)) found.push(kind); };
  const done = app.s.sessions.filter((s) => s.status === 'done').sort((a, b) => b.start - a.start);
  const { of } = setOf(theme.t);
  // A rare find with a picture of its own is none of the kinds, so it is passed over.
  for (const s of done) { const { face: at, rare } = lookOf(s); add(of ? of[at] ?? -1 : rare?.images ? -1 : at); if (found.length === 2) break; }
  for (const kind of openers(theme.t)) add(kind);
  return { key: `${theme.t.id}|${done[0]?.id}|${found.slice(0, 2)}`, kinds: found.slice(0, 2) };
}
/** The kinds a theme names for its plates, by their place in its list. The first ones stand in for names it doesn't have. */
function openers(t) {
  const { names } = setOf(t);
  return [...t.plates.map((name) => names.findIndex((n) => n.includes(name))).filter((i) => i >= 0), 0, 1, 2];
}

function face(t, kind, img) {
  const [name, second] = setOf(t).names[kind] || [];
  return [h('span', { class: 'plate-no' }, `Pl. ${kind + 1}`), img, h('span', { class: 'plate-second' }, second), h('span', { class: 'plate-name' }, name)];
}
const picture = (t, kind) => h('img', { src: setOf(t).images[kind], alt: '', draggable: false });

/** The plates as a still picture, for the theme picker. */
export const stillPlates = (t) => (t.plates.length ? openers(t).slice(0, 2).map((kind, i) => h('span', { class: `plate ${SIDES[i]}` }, face(t, kind, picture(t, kind)))) : []);

/** The bookmark on each plate, and below the left one the way to everything that is marked.
    OPEN QUESTION: is that small line right, or should the list open only from the session panel? */
const nameOn = (i) => setOf(theme.t).names[kinds[i]]?.[0];
function drawMarks(box) {
  if (!theme.t.marks) { box.querySelectorAll('.plate-mark, .plate-marks').forEach((el) => el.remove()); return; }
  if (!box.querySelector('.plate-mark')) box.append(...SIDES.map((side, i) => h('button', { class: `plate-mark ${side}`, onclick: () => flip(nameOn(i)) }, icon('bookmark'))), h('button', { class: 'plate-marks', onclick: showMarked }));
  const all = marked();
  box.querySelectorAll('.plate-mark').forEach((el, i) => {
    const on = all.includes(nameOn(i));
    el.classList.toggle('on', on); el.title = markLabel(nameOn(i));
    el.setAttribute('aria-label', el.title); el.setAttribute('aria-pressed', String(on));
  });
  const line = box.querySelector('.plate-marks');
  line.hidden = !all.length; line.textContent = `${all.length} marked`; line.title = theme.t.marks.title;
}

async function show(i, kind) {
  kinds[i] = kind;
  const t = theme.t;
  drawMarks(document.getElementById('plates'));
  const img = picture(t, kind);
  // Swap once the picture is ready, so the frame is never empty.
  await img.decode().catch(() => {});
  const el = document.querySelector(`#plates .${SIDES[i]}`);
  if (!el || theme.t !== t || kinds[i] !== kind) return;
  el.replaceChildren(...face(t, kind, img));
  el.setAttribute('aria-label', `${(setOf(t).names[kind] || []).join(', ')}. Show the next ${setOf(t).one}`);
}

function leaf(i, step) {
  const n = setOf(theme.t).images.length;
  let kind = kinds[i];
  do kind = (kind + step + n) % n; while (kind === kinds[1 - i] && n > 2);
  show(i, kind);
}

/** Bring the plates up to date after a change to the theme or the sessions. */
export function drawPlates() {
  const box = document.getElementById('plates');
  if (!theme.t.plates.length || !((setOf(theme.t).images?.length ?? 0) > 1)) { box.replaceChildren(); latest = ''; return; }
  const now = begin();
  if (now.key === latest) { drawMarks(box); return; }
  latest = now.key;
  if (!box.firstChild) box.append(...SIDES.map((side, i) => h('button', { class: `plate ${side}`, onclick: () => leaf(i, 1) })));
  now.kinds.forEach((kind, i) => { if (kinds[i] !== kind || !box.children[i].firstChild || box.dataset.theme !== theme.t.id) show(i, kind); });
  box.dataset.theme = theme.t.id;
  drawMarks(box);
}

/** Pass the pointer on from the pile. `busy()` says whether it has hold of a piece. */
export function watchPlates(home, pile, busy) {
  let down = null;
  let over = null;
  const buttonAt = (e) => {
    if (e.target !== pile) return null;
    const card = home.querySelector('.done-card')?.getBoundingClientRect();
    if (card && e.clientX > card.left && e.clientX < card.right && e.clientY > card.top && e.clientY < card.bottom) return null;
    return document.elementsFromPoint(e.clientX, e.clientY).find((el) => el.matches('#plates button')) || null;
  };
  const back = (e, el) => { const b = el.getBoundingClientRect(); return e.clientX < b.left + b.width / 2; };
  home.addEventListener('pointerdown', (e) => { down = e.button === 0 && !busy() ? { x: e.clientX, y: e.clientY } : null; });
  home.addEventListener('pointermove', (e) => {
    const el = busy() || pile.style.cursor === 'grab' ? null : buttonAt(e);
    if (el !== over) { over?.classList.remove('over'); el?.classList.add('over'); over = el; }
    if (el) { pile.style.cursor = 'pointer'; pile.title = el.title || `${back(e, el) ? 'Previous' : 'Next'} ${setOf(theme.t).one}`; }
  });
  home.addEventListener('pointerleave', () => { over?.classList.remove('over'); over = null; });
  home.addEventListener('click', (e) => {
    if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) return;
    const el = buttonAt(e);
    if (el && !el.matches('.plate')) el.click();
    else if (el) leaf(SIDES.findIndex((side) => el.classList.contains(side)), back(e, el) ? -1 : 1);
  });
}
