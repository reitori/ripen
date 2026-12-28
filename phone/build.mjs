// Puts the phone app together in dist/: what is in app/, the parts it shares with the Mac app, and a list of all
// files for the service worker. Run it from anywhere; it needs nothing but Node.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const here = import.meta.dirname; const root = path.join(here, '..'); const out = path.join(here, 'dist');
const from = (p) => path.join(root, p); const to = (p) => path.join(out, p);
fs.rmSync(out, { recursive: true, force: true });
fs.cpSync(path.join(here, 'app'), out, { recursive: true });
fs.mkdirSync(to('ripen'), { recursive: true });

const THEME = 'src/themes/regular';
for (const [a, b] of [
  ['src/main/engine.js', 'ripen/engine.js'], ['src/shared/phone-link.js', 'ripen/phone-link.js'], ...['habits', 'ratings', 'stats'].map((f) => [`src/shared/${f}.js`, `ripen/${f}.js`]), ['src/renderer/painters/tomato.js', 'ripen/tomato.js'],
  [`${THEME}/fredoka.woff2`, 'ripen/fredoka.woff2'], [`${THEME}/LICENSE-Fredoka.txt`, 'ripen/LICENSE-Fredoka.txt'], [`${THEME}/hills.svg`, 'ripen/hills.svg'], [`${THEME}/alarm.mp3`, 'alarm.mp3'],
]) fs.copyFileSync(from(a), to(b));

// The colors of the Regular theme, dark and light like the phone.
const theme = JSON.parse(fs.readFileSync(from(`${THEME}/theme.json`), 'utf8'));
const { TAG_COLORS } = await import(from('src/shared/colors.js'));
const vars = (colors) => Object.entries(colors).map(([k, v]) => `--${k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}:${v}`).join(';');
fs.writeFileSync(to('ripen/look.css'), `@font-face{font-family:'Fredoka';src:url('fredoka.woff2') format('woff2');font-weight:300 700}\n:root{color-scheme:dark;${vars(theme.colors)}}\n@media (prefers-color-scheme:light){:root{color-scheme:light;${vars(theme.light.colors)}}}\n`);
const shades = Object.fromEntries(TAG_COLORS.map((c, i) => [c, theme.tagColors[i]]));
fs.writeFileSync(to('ripen/look.js'), `const SHADES = ${JSON.stringify(shades)};
export const COLORS = Object.keys(SHADES);
/** The theme's own version of a color that a session type or a habit has. */
export const shade = (color) => SHADES[color?.toUpperCase()] || color;
export const PIECES = ${JSON.stringify({ done: theme.pieces.done, abandoned: theme.pieces.abandoned })};
export const RIPE = ${JSON.stringify(theme.words.doneTitle)};
`);

const files = fs.readdirSync(out, { recursive: true }).map(String).filter((f) => fs.statSync(to(f)).isFile() && !['sw.js', '_headers'].includes(f) && !f.endsWith('.txt')).sort();
const hash = createHash('sha256'); for (const f of files) hash.update(f).update(fs.readFileSync(to(f)));
const sw = fs.readFileSync(to('sw.js'), 'utf8');
fs.writeFileSync(to('sw.js'), sw.replace("const VERSION = 'dev'; const FILES = [];", `const VERSION = '${hash.digest('hex').slice(0, 12)}'; const FILES = ${JSON.stringify(['/', ...files.filter((f) => f !== 'index.html').map((f) => `/${f.split(path.sep).join('/')}`)])};`));
console.log(`${files.length} files in ${path.relative(process.cwd(), out) || '.'}`);
