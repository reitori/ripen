// Which page is open in a browser on Windows, for pages.js. Windows has no AppleScript, so Ripen reads the address
// field like a screen reader does. That happens in pc-look.js, which runs on its own and only while it is needed.
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REST = 20000; // ms until it is let go of, after the last question
let child = null; let hearing = null; let rest; let last = 0;
const waiting = new Map();
function helper() {
  clearTimeout(rest);
  if (child) return child;
  const { utilityProcess } = createRequire(import.meta.url)('electron');
  const it = child = utilityProcess.fork(fileURLToPath(new URL('./pc-look.js', import.meta.url)), [], { serviceName: 'Ripen page check', stdio: 'ignore' });
  it.on('message', ({ id, answer, said }) => {
    if (said) { hearing?.hear(said); return; }
    waiting.get(id)?.(answer); waiting.delete(id); pause();
  });
  it.on('exit', () => {
    if (child !== it) return;
    child = null;
    for (const done of waiting.values()) done(null);
    waiting.clear();
    const was = hearing; hearing = null; was?.over(true);
  });
  return it;
}
function pause() { clearTimeout(rest); if (!hearing && !waiting.size) rest = setTimeout(() => { const it = child; child = null; it?.kill(); }, REST); }
const ask = (what, ms) => new Promise((done) => {
  const id = last += 1; const late = setTimeout(() => { if (waiting.delete(id)) done(null); }, ms);
  waiting.set(id, (answer) => { clearTimeout(late); done(answer); });
  helper().postMessage({ id, ...what });
});

const reads = { scripts: false };
export const BROWSERS = Object.fromEntries(['chrome', 'msedge', 'brave', 'opera', 'chromium', 'comet', 'dia', 'firefox', 'zen', 'librewolf', 'waterfox', 'floorp'].map((name) => [`${name}.exe`, reads]));
/** These draw their address field as part of a page, where Ripen doesn't look. */
export const SILENT = ['vivaldi.exe', 'arc.exe'];
export const keyOf = (app) => path.win32.basename(app || '').toLowerCase();

/** Hear about each new page in `app`, and that it is `over` when the watching stops by itself. */
export function watch(app, hear, over) {
  const me = hearing = { hear, over };
  helper().postMessage({ ask: 'watch', app });
  return { kill() { if (hearing !== me) return; hearing = null; child?.postMessage({ ask: 'rest' }); pause(); } };
}
export const close = async (app, url) => await ask({ ask: 'close', app, url }, 6000) || 'open';
export const peek = (app) => ask({ ask: 'peek', app }, 8000);
/** Only the page itself knows the category and the channel of a video, and Ripen doesn't look into pages here. */
export const about = async () => ({ why: 'none' });
