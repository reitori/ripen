// What makes up the phone app and its service. Ripen on the Mac puts these online by itself (src/main/online.js),
// and build.mjs writes them into dist/ for Cloudflare's own tool.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { TAG_COLORS } from '../src/shared/colors.js';
import { DEFAULT_TAGS } from '../src/main/store.js';

const root = path.join(import.meta.dirname, '..');
const read = (p, how) => fs.readFileSync(path.join(root, p), how);
const SHARED = ['base64', 'phone-link', 'phone-records', 'habits', 'ratings', 'stats', 'fuji'];

/** The modules of the service, all side by side. The first is where it starts. */
export const service = () => new Map(['phone/service/worker.js', 'phone/service/push.js', 'phone/service/daily.js', 'src/shared/base64.js'].map((p) => [path.basename(p), read(p, 'utf8').replaceAll("'../../src/shared/", "'./")]));

// Use the desktop palettes, fonts and sounds. Include one finished piece per theme
// so the offline app doesn't have to download every desktop collection.
const builtIns = ['regular', 'field-traveler', 'red-fuji', 'zen', 'night-sky', 'agate', 'field-guide', 'old-maps', 'kintsugi', 'tea', 'web'];
function addThemes(files) {
  const css = [];
  const catalog = {};
  const shared = new Map();
  const vars = colors => Object.entries(colors).map(([k, v]) => `--${k.replace(/[A-Z]/g, c => '-' + c.toLowerCase())}:${v}`).join(';');
  for (const id of builtIns) {
    const dir = 'src/themes/' + id;
    const t = JSON.parse(read(dir + '/theme.json', 'utf8'));
    const asset = name => {
      const dest = `ripen/themes/${id}/${name}`;
      // E.g. Zen and Red Fuji share a clock face and paper. Ship each file once.
      const data = read(dir + '/' + name);
      const key = path.extname(name) + createHash('sha256').update(data).digest('hex');
      if (shared.has(key)) return shared.get(key);
      shared.set(key, dest);
      files.set(dest, data);
      return dest;
    };
    const url = name => `url("${asset(name)}")`;
    for (const name of fs.readdirSync(path.join(root, dir))) if (/license.*\.txt$/i.test(name)) asset(name);
    const face = !t.fonts.clock.file || id === 'regular' ? 'Fredoka' : 'Clock-' + id;
    if (t.fonts.clock.file) css.push(`@font-face{font-family:${face};src:${url(t.fonts.clock.file)} format('woff2');font-weight:100 900;font-display:swap}`);
    const selector = `:root[data-theme="${id}"]`;
    css.push(`${id === 'regular' ? ':root' : selector}{color-scheme:${t.mode || 'dark'};${vars(t.colors)};--clock-face:${face}}`);
    if (t.light) css.push(`@media (prefers-color-scheme:light){:root{color-scheme:light;${vars(t.light.colors)}}}`);

    const layers = [t.background, ...(t.backgrounds?.all || []), ...(t.backgrounds?.home || [])].filter(Boolean);
    const art = layers.map(({ image }, i) => `--layer${i}:${url(image)}`);
    if (id === 'red-fuji') art.push(`--pond:${url(t.backgrounds.summary[0].image)}`);
    const piece = t.pieces.done;
    const picture = id === 'old-maps' ? 'ship.webp' : piece.images?.[0];
    if (picture) art.push(`--souvenir:${url(picture)}`);
    art.push(`--wash:linear-gradient(${t.colors.bgTop},${t.colors.bgLow})`);
    css.push(`${selector},.theme-options .${id}{${art.join(';')}}`);
    catalog[id] = {
      name: t.name, title: t.words.doneTitle, sound: asset(t.sound.file), style: picture ? null : piece,
      shades: Object.fromEntries(TAG_COLORS.map((color, i) => [color, t.tagColors[i]])),
    };
  }
  files.set('look.css', Buffer.from(css.join('\n')));
  files.set('ripen/look.js', Buffer.from(`
export const THEMES = ${JSON.stringify(catalog)};
export const COLORS = ${JSON.stringify(TAG_COLORS)};
export const LOCAL_TAGS = ${JSON.stringify(DEFAULT_TAGS)};
export const themeOf = id => THEMES[id] || THEMES.regular;
export const shade = color => themeOf(document.documentElement.dataset.theme).shades[color?.toUpperCase()] || color;
`));
}

/** The phone app: `files` by path, what each answer says about itself in `headers`, and a `version` that changes with any of them. */
export function phoneApp() {
  const files = new Map(fs.readdirSync(path.join(root, 'phone/app')).map((f) => [f, read(`phone/app/${f}`)]));
  for (const f of SHARED) files.set(`ripen/${f}.js`, read(`src/shared/${f}.js`));
  for (const f of ['journey.js', 'walk.js', 'journey.css', 'alpine.jpg', 'forest.jpg', 'pass.jpg', 'fox.png']) files.set(`ripen/trail/${f}`, read(`src/shared/trail/${f}`));
  files.set('ripen/engine.js', read('src/main/engine.js'));
  for (const name of ['tomato', 'agate', 'stone-math', 'stones', 'knot', 'enso', 'enso-brush']) {
    files.set(`ripen/${name}.js`, read(`src/renderer/painters/${name}.js`));
  }
  files.set('fuji.css', read('src/shared/fuji.css'));
  addThemes(files);
  const headers = files.get('_headers').toString(); files.delete('_headers');

  // The service worker keeps all of them on the phone. It has to change whenever one of them does.
  const kept = [...files.keys()].filter((f) => f !== 'sw.js' && !f.endsWith('.txt')).sort();
  const hash = createHash('sha256'); for (const f of kept) hash.update(f).update(files.get(f));
  const version = hash.digest('hex').slice(0, 12);
  const list = ['/', ...kept.filter((f) => f !== 'index.html').map((f) => `/${f}`)];
  files.set('sw.js', Buffer.from(files.get('sw.js').toString().replace("const VERSION = 'dev'; const FILES = [];", `const VERSION = '${version}'; const FILES = ${JSON.stringify(list)};`)));
  return { files, headers, version };
}
