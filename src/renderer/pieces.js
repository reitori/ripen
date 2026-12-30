// Draws the things you earn. A theme picks a painter from PAINTERS and gives
// it colours, or supplies its own pictures. To add a new kind of artwork,
// add a painter: { faces(kind), draw(context, radius, style, kind, look) }.
// `look` describes the session: a stable random `seed`, a `face` number, the
// `minutes` focused, `at`, when it started, and `progress`, the share of the
// planned time that was finished (0 to 1). A rare find also has `rare`, the
// theme's entry for it, whose `style` is already part of the style. A painter with `faceOf(seed, at)`
// chooses the face itself. One with `unique: true` gets its own bitmap for every session. One with
// `pictures: true` draws the theme's own pictures itself. One with
// `everyKind: true` keeps each session's own face in the summary's lists.
import { agate } from './painters/agate.js';
import { enso } from './painters/enso.js';
import { tea } from './painters/tea.js';
import { isle } from './painters/isle.js';
import { knot } from './painters/knot.js';
import { kintsugi } from './painters/kintsugi.js';
import { deepsky, faintstar, trails } from './painters/night-sky.js';
import { plate } from './painters/plate.js';
import { tomato } from './painters/tomato.js';
import { clockArt, picturesFor, pieceStyle, theme } from './theme.js';
import { dress } from './dress.js';
import { findOf, kindsAt } from '../shared/finds.js';

// ---- Pictures from a theme folder ---------------------------------------
const picture = {
  faces: (kind) => Math.max(1, picturesFor(kind).length),
  draw(c, r, _k, kind, { face, rare }) {
    const im = rare?.images ? picturesFor(`rare ${rare.id}`)[0] : picturesFor(kind)[face];
    if (!im) return;
    const f = (r * 2.12) / Math.max(im.naturalWidth, im.naturalHeight);
    c.imageSmoothingQuality = 'high';
    c.drawImage(im, (-im.naturalWidth * f) / 2, (-im.naturalHeight * f) / 2, im.naturalWidth * f, im.naturalHeight * f);
  },
};

/** The one place where a session's piece is drawn. A rare one has its own picture, painter or colors, and stands out. */
function put(c, r, kind, look) {
  const { rare } = look;
  const style = { ...TOMATO[kind], ...pieceStyle(kind), ...rare?.style };
  if (!rare) { painter(kind).draw(c, r, style, kind, look); return; }
  const p = rare.images ? picture : PAINTERS[rare.draw] || painter(kind);
  dress(c, r, rare, (g) => p.draw(g, r, style, kind, look));
}

export const PAINTERS = { tomato, picture, agate, enso, isle, kintsugi, knot, plate, deepsky, faintstar, trails, tea };
const TOMATO = {
  done: { body: '#F4604C', shade: '#DB4038', light: '#FF9A80', leaf: '#7CB856', stem: '#5E9640', face: '#4A1A22', cheek: 'rgba(255,158,160,.85)' },
  abandoned: { body: '#B9D177', shade: '#93B357', light: '#E0EDB0', leaf: '#6FA34C', stem: '#568239', face: '#3D4A20', cheek: 'rgba(255,170,140,.7)' },
};
const painter = (kind) => {
  const named = PAINTERS[pieceStyle(kind).draw];
  return named?.pictures || !picturesFor(kind).length ? named || tomato : picture;
};

/** What one session looks like. It never changes for the same record. */
export function lookOf(session) {
  const seed = seedOf(session.id);
  const kind = session.status;
  const plan = session.mode === 'stopwatch' ? 0 : session.plannedSec;
  // Without a plan there is no share to show, so count it against 25 minutes.
  const progress = kind === 'done' ? 1 : Math.min(0.98, session.focusSec / (plan || 1500));
  const p = painter(kind);
  const at = session.start;
  const rare = session.rare && kind === 'done' ? findOf(theme.t.pieces.rare, seed, at) : null;
  return { seed, progress, at, minutes: session.focusSec / 60, face: p.faceOf ? p.faceOf(seed, at) : seed % kindsAt(p.faces(kind), theme.t.pieces.added, at), rare };
}
/** How many kinds of pieces the theme on now tells apart: the ones it names, or its pictures. 1 when all are the same kind. */
export function kindCount() {
  const { names, added } = theme.t.pieces;
  const n = names?.length ? painter('done').faces('done') : picturesFor('done').length;
  return Math.max(1, kindsAt(n, added, Date.now()));
}
/** How a kind could look that nobody has grown yet. Some painters choose the kind from the seed, so this tries sessions until one fits. */
let samples = { key: null, looks: [] };
export function sampleOf(face) {
  const key = `${theme.t.id}|${drawings}`;
  if (samples.key !== key) {
    samples = { key, looks: [] };
    const start = Date.now(); const n = kindCount();
    for (let i = 0, found = 0; found < n && i < 20000; i++) {
      const look = lookOf({ id: `sample ${i}`, status: 'done', start, focusSec: 1500, plannedSec: 1500, mode: 'countdown' });
      if (!samples.looks[look.face]) { samples.looks[look.face] = look; found += 1; }
    }
  }
  return samples.looks[face] || { seed: face, progress: 1, minutes: 25, at: Date.now(), face, rare: null };
}
/** The same for a list or a grid, where most artwork keeps to its plainest face. */
export const listLook = (session) => (painter(session.status).everyKind || session.rare ? lookOf(session) : { ...lookOf(session), face: 0 });
/** What a session's piece is called, as [name, second name], in themes that name theirs. */
export function nameOf(look) {
  const own = theme.t.pieces.names?.[look.face];
  return look.rare && (look.rare.images || look.rare.own || !own) ? [look.rare.name, look.rare.second] : own || null;
}
/** What to call a rare find next to its name, or null for any other piece. */
export const rareLabel = (look) => (!look?.rare ? null : nameOf(look)[0] === look.rare.name ? 'Rare find' : `Rare find: ${look.rare.name}`);
/** Stands in for "a finished one" and "an unfinished one" in counts and lists. */
const TYPICAL = { done: { seed: 5, progress: 1, minutes: 25, face: 0 }, abandoned: { seed: 11, progress: 0.55, minutes: 14, face: 0 } };

const sprites = new Map();
const seedOf = (id) => [...String(id)].reduce((n, c) => (Math.imul(n, 31) + c.charCodeAt(0)) >>> 0, 7);
/** Draw the running session behind the clock, for themes that ask for it. */
export function drawLive(cv, session, size) {
  const dpr = devicePixelRatio || 1;
  const { style, painter: name } = { style: {}, painter: 'tomato', ...clockArt() };
  cv.width = cv.height = Math.round(size * dpr);
  cv.style.width = cv.style.height = `${size}px`;
  const c = cv.getContext('2d');
  c.translate(cv.width / 2, cv.height / 2);
  PAINTERS[name]?.draw(c, cv.width / 2.6, { ...(name === 'tomato' ? TOMATO.done : {}), ...pieceStyle('done'), ...style }, session.progress < 1 ? 'abandoned' : 'done', { seed: seedOf(session.id), progress: session.progress, minutes: session.minutes, at: session.at, face: 0, live: true });
}

/** A piece of any theme, for the theme picker. */
export function pieceOf(t, kind, size, i) {
  const style = { draw: 'tomato', ...TOMATO[kind], ...t.pieces[kind] };
  const p = PAINTERS[style.draw] || tomato;
  const cv = document.createElement('canvas');
  cv.width = cv.height = Math.round(size * (devicePixelRatio || 1));
  cv.style.width = cv.style.height = `${size}px`;
  const c = cv.getContext('2d');
  c.translate(cv.width / 2, cv.height / 2);
  p.draw(c, cv.width / 2.3, style, kind, { seed: seedOf(`preview ${i}`), progress: kind === 'done' ? 1 : 0.6, minutes: 25, face: i % p.faces(kind) });
  return cv;
}

export let drawings = 0; // changes when everything has to be drawn again
export function clearSprites() { sprites.clear(); drawings += 1; }
/** Draw one session straight onto a canvas, around the point that is set up as 0,0. */
export function drawPiece(c, kind, look, r) {
  const p = painter(kind);
  if (!p.unique) { const im = sprite(kind, look, r, 1); c.drawImage(im, -im.width / 2, -im.height / 2); return; }
  put(c, Math.max(2, Math.round(r)), kind, look);
}
/** A cached bitmap, 2.6 radii wide so stems and brush tails have room. */
export function sprite(kind, look, r, dpr = devicePixelRatio || 1) {
  const l = look || TYPICAL[kind];
  const p = painter(kind);
  const size = Math.max(2, Math.round(r * dpr));
  const key = `${p.unique ? `${kind}${l.seed}|${l.progress.toFixed(2)}` : `${kind}${l.face}`}|${size}|${l.rare?.id || ''}`;
  if (!sprites.has(key)) {
    const cv = document.createElement('canvas');
    cv.width = cv.height = Math.ceil(size * 2.6);
    const c = cv.getContext('2d');
    c.translate(cv.width / 2, cv.height / 2);
    put(c, size, kind, l);
    if (sprites.size > 1500) sprites.clear();
    sprites.set(key, cv);
  }
  return sprites.get(key);
}
export function pieceImg(kind, size, look = null) {
  const cv = document.createElement('canvas');
  const px = Math.round(size * (devicePixelRatio || 1));
  cv.width = cv.height = px; cv.className = 'piece';
  cv.style.width = cv.style.height = `${size}px`;
  cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', kind === 'done' ? 'Completed' : 'Given up');
  const s = sprite(kind, look, size / 2.3);
  cv.getContext('2d').drawImage(s, (px - s.width) / 2, (px - s.height) / 2);
  return cv;
}
