// What makes up the phone app and its service. Ripen on the Mac puts these online by itself (src/main/online.js),
// and build.mjs writes them into dist/ for Cloudflare's own tool.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { TAG_COLORS } from '../src/shared/colors.js';
import { DEFAULT_TAGS } from '../src/main/store.js';

const root = path.join(import.meta.dirname, '..');
const read = (p, how) => fs.readFileSync(path.join(root, p), how);
const THEME = 'src/themes/regular';
const SHARED = ['base64', 'phone-link', 'phone-records', 'habits', 'ratings', 'stats'];

/** The modules of the service, all side by side. The first is where it starts. */
export const service = () => new Map(['phone/service/worker.js', 'phone/service/push.js', 'phone/service/daily.js', 'src/shared/base64.js'].map((p) => [path.basename(p), read(p, 'utf8').replaceAll("'../../src/shared/", "'./")]));

/** The colors and words of the Regular theme, dark and light like the phone. */
function look() {
  const theme = JSON.parse(read(`${THEME}/theme.json`, 'utf8'));
  const vars = (colors) => Object.entries(colors).map(([k, v]) => `--${k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}:${v}`).join(';');
  const shades = Object.fromEntries(TAG_COLORS.map((c, i) => [c, theme.tagColors[i]]));
  return {
    'ripen/look.css': `@font-face{font-family:'Fredoka';src:url('fredoka.woff2') format('woff2');font-weight:300 700}
:root{color-scheme:dark;${vars(theme.colors)}}
@media (prefers-color-scheme:light){:root{color-scheme:light;${vars(theme.light.colors)}}}
`,
    'ripen/look.js': `const SHADES = ${JSON.stringify(shades)};
export const COLORS = Object.keys(SHADES);
export const LOCAL_TAGS = ${JSON.stringify(DEFAULT_TAGS)};
/** The theme's own version of a color that a session type or a habit has. */
export const shade = (color) => SHADES[color?.toUpperCase()] || color;
export const PIECES = ${JSON.stringify({ done: theme.pieces.done, abandoned: theme.pieces.abandoned })};
export const RIPE = ${JSON.stringify(theme.words.doneTitle)};
`,
  };
}

/** The phone app: `files` by path, what each answer says about itself in `headers`, and a `version` that changes with any of them. */
export function phoneApp() {
  const files = new Map(fs.readdirSync(path.join(root, 'phone/app')).map((f) => [f, read(`phone/app/${f}`)]));
  for (const f of SHARED) files.set(`ripen/${f}.js`, read(`src/shared/${f}.js`));
  for (const f of ['journey.js', 'walk.js', 'journey.css', 'alpine.jpg', 'forest.jpg', 'pass.jpg']) files.set(`ripen/trail/${f}`, read(`src/shared/trail/${f}`));
  files.set('ripen/engine.js', read('src/main/engine.js')); files.set('ripen/tomato.js', read('src/renderer/painters/tomato.js'));
  for (const f of ['fredoka.woff2', 'LICENSE-Fredoka.txt', 'hills.svg']) files.set(`ripen/${f}`, read(`${THEME}/${f}`));
  files.set('alarm.mp3', read(`${THEME}/alarm.mp3`));
  for (const [f, text] of Object.entries(look())) files.set(f, Buffer.from(text));
  const headers = files.get('_headers').toString(); files.delete('_headers');

  // The service worker keeps all of them on the phone. It has to change whenever one of them does.
  const kept = [...files.keys()].filter((f) => f !== 'sw.js' && !f.endsWith('.txt')).sort();
  const hash = createHash('sha256'); for (const f of kept) hash.update(f).update(files.get(f));
  const version = hash.digest('hex').slice(0, 12);
  const list = ['/', ...kept.filter((f) => f !== 'index.html').map((f) => `/${f}`)];
  files.set('sw.js', Buffer.from(files.get('sw.js').toString().replace("const VERSION = 'dev'; const FILES = [];", `const VERSION = '${version}'; const FILES = ${JSON.stringify(list)};`)));
  return { files, headers, version };
}
