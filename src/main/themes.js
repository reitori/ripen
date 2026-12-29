// Themes are folders that hold a theme.json, plus any pictures, fonts, sounds
// and CSS it names. They contain no program code, so adding one is safe.
import fs from 'node:fs';
import path from 'node:path';
import { entry, readFacts } from '../shared/facts.js';

const TYPES = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.gif': 'image/gif', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.otf': 'font/otf',
  '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.flac': 'audio/flac' };
const MAX = 12 * 1024 * 1024;

/** Turn a file named by a theme into a data URL. It must be inside the theme's folder. */
function embed(dir, name) {
  const file = path.resolve(dir, String(name));
  const type = TYPES[path.extname(file).toLowerCase()];
  if (!file.startsWith(path.resolve(dir) + path.sep)) throw new Error(`"${name}" is outside the theme's folder.`);
  if (!type) throw new Error(`"${name}" is not a picture, font or sound that Ripen can use.`);
  if (!fs.existsSync(file)) throw new Error(`"${name}" is missing.`);
  if (fs.statSync(file).size > MAX) throw new Error(`"${name}" is larger than 12 MB.`);
  return `data:${type};base64,${fs.readFileSync(file).toString('base64')}`;
}
const list = (v) => (Array.isArray(v) ? v : v ? [v] : []);

function piece(dir, p = {}) {
  const images = [...list(p.image), ...list(p.images)];
  // `thumbs` are small finished pictures for the theme list, for a theme whose painter works on its `images`.
  const thumbs = list(p.thumbs).map((i) => embed(dir, i));
  return { ...p, image: undefined, images: images.length ? images.map((i) => embed(dir, i)) : undefined, thumbs: thumbs.length ? thumbs : undefined };
}

/** Pictures of their own for the two plates beside the clock, or null when those show the pieces. */
const plateSet = (dir, p) => (list(p?.images).length ? { one: String(p.one || 'picture'), names: list(p.names), of: list(p.of).map(Number), images: list(p.images).map((i) => embed(dir, i)) } : null);

/** A scene may have pictures of its own, such as the ships and monsters on a sea chart. */
const scene = (dir, s = {}) => ({ type: 'pile', ...s, images: list(s.images).map((a) => ({ ...a, image: embed(dir, a.image) })) });

/** The pieces that turn up now and then. A theme without its own gets its usual ones in gold. */
const GOLD = { id: 'gold', name: 'Golden find', gild: true };
const day = (v) => { const t = new Date(`${v}T00:00`).getTime(); return Number.isFinite(t) ? t : 0; };
function rares(dir, all) {
  const own = list(all).filter((r) => r && r.id && r.name);
  return (own.length ? own : [GOLD]).map((r) => ({
    id: String(r.id), name: String(r.name).slice(0, 60), second: String(r.second || '').slice(0, 80), since: r.since ? day(r.since) : 0,
    draw: r.draw, own: r.own === true, style: r.style || {}, images: r.image ? [embed(dir, r.image)] : undefined, size: Number(r.size) || 1.15,
    gild: r.gild === true ? [0, 1] : Array.isArray(r.gild) ? r.gild.map(Number) : null,
    sheen: Array.isArray(r.sheen) ? r.sheen.map(String) : null, sheenStrength: Number(r.sheenStrength) || 0.6,
    glow: r.glow === false ? null : String(r.glow || 'rgba(255,205,96,.85)'), glints: r.glints !== false, fact: r.fact ? entry(r.fact) : null,
  }));
}

/** When more kinds were added to a theme. Sessions from before keep choosing among the kinds that were there. */
const additions = (all) => list(all).map((a) => ({ since: day(a?.since), after: Math.max(1, Math.floor(Number(a?.after)) || 1) }));

/** `background` is one picture for the home screen; `backgrounds` has layers for any screen. */
function layers(dir, t) {
  const all = { ...t.backgrounds };
  if (t.background?.image) all.home = [t.background, ...list(all.home)];
  const seen = new Map();
  const once = (name) => { if (!seen.has(name)) seen.set(name, embed(dir, name)); return seen.get(name); };
  return Object.fromEntries(Object.entries(all).map(([view, ls]) => [view, list(ls).map((l) => ({ ...l, image: once(l.image) }))]));
}

/** The person's own picture for a theme, kept in `dir` as <theme id>.png or .jpg with a small .json beside it. */
export const pictureFile = (dir, id, type) => path.join(dir, `${encodeURIComponent(id)}.${type}`);
function ownPicture(dir, id) {
  try {
    const { type, size, position, blend } = JSON.parse(fs.readFileSync(pictureFile(dir, id, 'json'), 'utf8'));
    return { image: embed(dir, path.basename(pictureFile(dir, id, type))), size, position, blend };
  } catch { return null; }
}

/** What the theme says about its pieces, from a file such as facts.json. */
function facts(dir, name) {
  if (!name) return null;
  const file = path.resolve(dir, String(name));
  if (!file.startsWith(path.resolve(dir) + path.sep)) throw new Error(`"${name}" is outside the theme's folder.`);
  if (!fs.existsSync(file)) throw new Error(`"${name}" is missing.`);
  if (fs.statSync(file).size > MAX) throw new Error(`"${name}" is larger than 12 MB.`);
  try { return readFacts(JSON.parse(fs.readFileSync(file, 'utf8'))); } catch (e) { throw new Error(`${name} could not be read: ${e.message}`); }
}

export function readTheme(dir, id, builtIn, pictureDir) {
  let t;
  try { t = JSON.parse(fs.readFileSync(path.join(dir, 'theme.json'), 'utf8')); } catch (e) { throw new Error(`theme.json could not be read: ${e.message}`); }
  if (!t || typeof t !== 'object' || Array.isArray(t)) throw new Error('theme.json must hold an object.');
  const css = path.join(dir, 'theme.css');
  // A layer marked "slot": "picture" can be replaced in Settings > Theme.
  const backgrounds = layers(dir, t);
  const slots = Object.values(backgrounds).flat().filter((l) => l.slot === 'picture');
  const own = slots.length && pictureDir ? ownPicture(pictureDir, id) : null;
  if (own) for (const l of slots) Object.assign(l, { opacity: undefined, repeat: undefined }, own);
  return {
    id, builtIn, name: String(t.name || id).slice(0, 40), description: String(t.description || '').slice(0, 160), order: Number.isFinite(t.order) ? t.order : 99,
    mode: t.mode === 'light' ? 'light' : 'dark', soft: t.soft === true, colors: t.colors || {}, light: t.light?.colors || null, tagColors: list(t.tagColors), corners: t.corners,
    backgrounds, pictureSlot: slots.length > 0, ownPicture: !!own, clockArt: t.clockArt || null, plates: list(t.plates).map(String), platePictures: plateSet(dir, t.platePictures),
    fonts: Object.fromEntries(Object.entries(t.fonts || {}).map(([k, f]) => [k, f.file ? { ...f, file: embed(dir, f.file) } : f])),
    pieces: { one: 'tomato', many: 'tomatoes', ...t.pieces, done: piece(dir, t.pieces?.done), abandoned: piece(dir, t.pieces?.abandoned), rare: rares(dir, t.pieces?.rare), added: additions(t.pieces?.added) },
    scene: scene(dir, t.scene), words: t.words || {}, marks: t.marks ? { title: String(t.marks.title || 'Marked').slice(0, 40), row: String(t.marks.row || '').slice(0, 40) } : null, quotes: list(t.quotes), endings: list(t.endings), facts: facts(dir, t.facts),
    sound: t.sound?.file ? { file: embed(dir, t.sound.file), name: String(t.sound.name || 'Theme Sound').slice(0, 20) } : null,
    css: fs.existsSync(css) ? fs.readFileSync(css, 'utf8') : '',
  };
}

/** Built-in themes first, then the person's own. A broken one is reported, not fatal. */
export function loadThemes(builtInDir, userDir, pictureDir) {
  const themes = [];
  const problems = [];
  for (const [root, builtIn] of [[builtInDir, true], [userDir, false]]) {
    let names = [];
    try { names = fs.readdirSync(root).sort(); } catch { continue; }
    for (const n of names) {
      const dir = path.join(root, n);
      if (!fs.existsSync(path.join(dir, 'theme.json'))) continue;
      const id = builtIn ? n : `my:${n}`;
      try { themes.push(readTheme(dir, id, builtIn, pictureDir)); } catch (e) { problems.push(`${n}: ${e.message}`); }
    }
  }
  const { sound } = themes.find((t) => t.id === 'regular') || {};
  for (const t of themes) t.sound ??= sound || null;
  themes.sort((a, b) => b.builtIn - a.builtIn || a.order - b.order || a.name.localeCompare(b.name));
  return { themes, problems };
}
