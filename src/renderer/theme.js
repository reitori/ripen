// Applies a theme to a window: colours, fonts, background, pieces and words.
import { TAG_COLORS } from '../shared/colors.js';
import { fitting } from '../shared/fit-color.js';
import { ENDINGS, QUOTES } from './quotes.js';

export const theme = { t: null };
const sheetCSS = new CSSStyleSheet();
document.adoptedStyleSheets = [sheetCSS];
const kebab = (s) => s.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
let applied = [];
let fit = null; let fits = new Map();
let faces = [];

/** A theme with a `light` section follows macOS, or the choice in Settings. */
const system = matchMedia('(prefers-color-scheme: light)');
export function isLight(t, appearance) {
  return t.light ? (appearance === 'auto' ? system.matches : appearance === 'light') : t.mode === 'light';
}
export const systemIsLight = () => system.matches;
export const onSystemChange = (fn) => system.addEventListener('change', fn);

export async function applyTheme(t, appearance = 'dark') {
  theme.t = t;
  const light = isLight(t, appearance);
  const colors = light && t.light ? { ...t.colors, ...t.light } : t.colors;
  const root = document.documentElement;
  applied.forEach((k) => root.style.removeProperty(k));
  applied = [];
  const set = (k, v) => { root.style.setProperty(k, v); applied.push(k); };
  fits = new Map(); fit = fitting({ tagColors: t.tagColors, light, soft: t.soft, bg: colors.bg, text: colors.text });
  root.dataset.mode = light ? 'light' : 'dark';
  root.dataset.theme = t.id;
  set('color-scheme', light ? 'light' : 'dark');
  for (const [k, v] of Object.entries(colors)) if (/^[a-zA-Z]+$/.test(k)) set(`--${kebab(k)}`, String(v));
  faces.forEach((f) => document.fonts.delete(f));
  faces = [];
  for (const [use, f] of Object.entries(t.fonts)) {
    let family = f.family;
    if (f.file) {
      family = `Theme ${use}`;
      const face = new FontFace(family, `url("${f.file}")`, { weight: f.weight || '100 900' });
      document.fonts.add(face); faces.push(face);
      try { await face.load(); } catch { family = null; }
    }
    // Any other font is only loaded, for theme.css to use as "Theme <name>".
    if (family && ['clock', 'ui'].includes(use)) set(use === 'clock' ? '--clock-font' : '--font', `"${family.replace(/"/g, '')}", -apple-system, 'Inter', sans-serif`);
  }
  document.getElementById('home-back')?.replaceChildren(backdrop('home'));
  sheetCSS.replaceSync(t.css || '');
  await loadPieces(t);
}

/** The pictures behind one screen, bottom layer first. */
export function backdrop(view, t = theme.t) {
  const box = document.createElement('div');
  box.className = 'backdrop';
  for (const l of [...(t.backgrounds.all || []), ...(t.backgrounds[view] || [])]) {
    const i = document.createElement('i');
    i.style.background = `url("${l.image}") ${l.position || 'center bottom'} / ${l.size || 'cover'} ${l.repeat || 'no-repeat'}`;
    i.style.opacity = l.opacity ?? 1;
    if (l.blend) i.style.mixBlendMode = l.blend;
    box.append(i);
  }
  return box;
}

// ---- Pieces: the thing you earn -----------------------------------------
const pictures = new Map();
async function loadPieces(t) {
  pictures.clear();
  const kinds = [['done', t.pieces.done.images], ['abandoned', t.pieces.abandoned.images], ['scene', t.scene.images?.map((a) => a.image)], ...t.pieces.rare.map((r) => [`rare ${r.id}`, r.images])];
  await Promise.all(kinds.flatMap(([kind, images]) => (images || []).map(async (src, i, all) => {
    const im = new Image();
    im.src = src;
    try { await im.decode(); } catch { return; }
    if (!pictures.has(kind)) pictures.set(kind, new Array(all.length));
    pictures.get(kind)[i] = im;
  })));
}
export const clockArt = () => theme.t.clockArt;
export const pieceStyle = (kind) => theme.t.pieces[kind];
export const picturesFor = (kind) => (pictures.get(kind) || []).filter(Boolean);
/** Pictures the theme gives its scene, with what it says about each one. */
export const sceneArt = () => (theme.t.scene.images || []).map((a, i) => ({ ...a, im: pictures.get('scene')?.[i] })).filter((a) => a.im);

// ---- Words and tag colours ----------------------------------------------
const cap = (s) => s[0].toUpperCase() + s.slice(1);
export const one = () => theme.t.pieces.one;
export const many = () => theme.t.pieces.many;
export const One = () => cap(one());
export const Many = () => cap(many());
export const word = (key, normal) => theme.t.words[key] ?? normal;
export const quotes = () => (theme.t.quotes.length ? theme.t.quotes : QUOTES);
export const endings = () => (theme.t.endings.length ? theme.t.endings : ENDINGS);
export const tagColor = (hex) => theme.t?.tagColors[TAG_COLORS.findIndex((c) => c.toLowerCase() === String(hex).toLowerCase())] || hex;
/** A color that isn't from Ripen, such as Google's, in the way of this theme: { c, fill, edge, ink }, see shared/fit-color.js. */
export function fitted(hex) {
  if (!fits.has(hex)) fits.set(hex, fit(hex));
  return fits.get(hex);
}
