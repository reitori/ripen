// Runs apart from Ripen while a session or the morning block needs to know which page is open on Windows (see
// pc-pages.js). It asks the browser for the text of its address field, and that can take a moment or hang.
import { linkOf, sameLink, titleOf } from './pc-links.js';
import { loadNative, windowOf } from './pc.js';

const native = loadNative();
const wait = (ms) => new Promise((done) => { setTimeout(done, ms); });

/** { page }, { error, code }, or null when there is nothing new to say, for example while the person is typing an address. */
function look(app) {
  const w = windowOf(app);
  if (!w) return { error: 'none', code: 'window' };
  const field = native.address(w);
  if (!field) return { error: 'old', code: 'address' };
  const [text, typing] = field;
  if (typing && text) return null;
  const url = linkOf(text);
  return url ? { page: { url, title: titleOf(native.title(w)) } } : { error: 'none', code: 'empty' };
}

let watching = 0;
async function watch(app) {
  const mine = watching += 1;
  let last = ''; let had = 0; let misses = 0;
  for (let n = 0; mine === watching; n += 1) {
    const said = look(app); const now = JSON.stringify(said);
    // A video that fills the screen hides the address field, and so does a window that is just opening.
    misses = said?.error === 'old' ? misses + 1 : 0;
    if (said && now !== last && !(misses && (had || misses < 8))) { last = now; had = said.page ? 1 : 0; n = 0; process.parentPort.postMessage({ said }); }
    await wait(n < 100 ? 250 : 500); // to spare the battery
  }
}

/** Close the page, if it is still the one that is open. The window can stay behind Ripen, unless the browser only listens to keys. */
async function close(app, url) {
  const w = windowOf(app);
  const there = () => { const field = windowOf(app) === w && native.address(w); return !!field && sameLink(linkOf(field[0]), url); };
  if (!w || !there()) return 'moved';
  for (const way of ['shut', 'shutByKeys']) {
    if (!native[way](w)) continue;
    for (let i = 0; i < 12; i += 1) { await wait(100); if (!there()) return 'closed'; }
  }
  return 'open';
}

process.parentPort.on('message', async ({ data: { id, ask, app, url } }) => {
  if (ask === 'watch') watch(app);
  else if (ask === 'rest') watching += 1;
  else process.parentPort.postMessage({ id, answer: ask === 'close' ? await close(app, url) : look(app) || { error: 'none', code: 'typing' } });
});
