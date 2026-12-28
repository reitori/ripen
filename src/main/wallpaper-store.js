// The list in which macOS 14 and later keeps the wallpaper of every desktop.
//
// An app may change only the wallpaper of the desktop in front. When Ripen
// quits, nobody is left to put the others back later, so then Ripen puts its
// pictures out of this list itself. `WallpaperAgent` reads the list only when
// it starts. So the order is: change the list, stop the agent (macOS starts it
// again within a second), and look whether the list stayed that way.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { tool } from './mac.js';

export const STORE = process.env.RIPEN_WALLPAPERS || path.join(os.homedir(), 'Library/Application Support/com.apple.wallpaper/Store/Index.plist');
const OURS = /\/ripen-([0-9a-f-]{36})-\d+\.jpg/g;
const unescape = (t) => t.replace(/&(lt|gt|quot|apos|amp);/g, (_, n) => ({ lt: '<', gt: '>', quot: '"', apos: '\'', amp: '&' }[n]));

/** Read a property list in XML. Each part knows where it stands in the text, so that one can be swapped and the rest stays as it was. */
export function parse(xml) {
  const tags = /<(\/?)(\w+)[^<>]*?(\/?)>/g;
  const next = () => { const m = tags.exec(xml); if (!m) throw new Error('This list ends too early.'); return { close: !!m[1], name: m[2], empty: !!m[3], start: m.index, end: tags.lastIndex }; };
  const read = (tag) => {
    const node = { type: tag.name, start: tag.start, end: tag.end };
    if (tag.name === 'dict') node.keys = new Map(); else if (tag.name === 'array') node.items = []; else node.text = '';
    if (tag.empty) return node;
    if (node.text === '') { const end = next(); if (!end.close || end.name !== tag.name) throw new Error(`Unexpected ${end.name} in this list.`); node.text = unescape(xml.slice(tag.end, end.start)); node.end = end.end; return node; }
    for (let t = next(); !t.close; t = next()) {
      if (node.items) node.items.push(read(t));
      else { const key = read(t); if (key.type !== 'key') throw new Error('This list has a value without a name.'); node.keys.set(key.text, read(next())); }
    }
    node.end = tags.lastIndex;
    return node;
  };
  let first = next(); while (first.name === 'plist') first = next();
  return read(first);
}

/** The ids of Ripen's pictures in one part of the list. macOS keeps the address of a picture in a list of its own, inside <data>. */
export function ours(node) {
  if (node.keys || node.items) return [...new Set([...(node.keys?.values() ?? node.items)].flatMap(ours))];
  const text = node.type === 'data' ? Buffer.from(node.text, 'base64').toString('latin1') : node.text;
  return [...text.matchAll(OURS)].map((m) => m[1]);
}

/** Every place that can name a wallpaper: for one desktop and screen, for one desktop, for one screen, for all, and the first one ever. */
function places(root) {
  const at = (node, ...keys) => keys.reduce((n, k) => n?.keys?.get(k), node);
  const list = []; const add = (node, place) => { if (node?.keys) list.push({ node, ...place }); };
  for (const [space, one] of at(root, 'Spaces')?.keys ?? []) {
    for (const [screen, node] of at(one, 'Displays')?.keys ?? []) add(node, { space, screen });
    add(at(one, 'Default'), { space });
  }
  for (const [screen, node] of at(root, 'Displays')?.keys ?? []) add(node, { screen });
  add(at(root, 'AllSpacesAndDisplays'), {}); add(at(root, 'SystemDefault'), { last: true });
  return list;
}

/** The wallpaper that `list` had for a place: its own, or else the one from the next wider place. */
function before(list, { space, screen, last }) {
  const wallpapers = list.filter(({ node }) => (node.keys.has('Desktop') || node.keys.has('Linked')) && !ours(node).length);
  const wider = [[space, screen], [space, undefined], [undefined, screen], [undefined, undefined]];
  for (const [s, d] of last ? [] : wider) { const it = wallpapers.find((p) => !p.last && p.space === s && p.screen === d); if (it) return it; }
  return wallpapers.find((p) => p.last);
}

/** Whether the desktop with this picture had a plain picture before, by the lists from before. */
export const isPlain = (xml, id, lists) => {
  const place = places(parse(xml)).find(({ node }) => ours(node).includes(id));
  const was = place && lists.map((text) => before(places(parse(text)), place)).find(Boolean);
  const choice = was && (was.node.keys.get('Desktop') ?? was.node.keys.get('Linked')).keys.get('Content')?.keys?.get('Choices')?.items?.[0];
  return !was || choice?.keys?.get('Provider')?.text === 'com.apple.wallpaper.choice.image';
};

/**
 * The list `xml` without Ripen's pictures. `earlier(id)` gives the lists from before the picture with
 * that id came, the best one first. What none of them knows stays as it is.
 */
export function without(xml, earlier) {
  const known = new Map();
  const listsFor = (id) => { if (!known.has(id)) known.set(id, earlier(id).map((text) => ({ text, list: places(parse(text)) }))); return known.get(id); };
  const swaps = [];
  for (const place of places(parse(xml))) {
    const [id] = ours(place.node);
    if (!id) continue;
    for (const { text, list } of listsFor(id)) {
      const was = before(list, place);
      if (was) { swaps.push([place.node, text.slice(was.node.start, was.node.end)]); break; }
    }
  }
  return swaps.sort(([a], [b]) => b.start - a.start).reduce((text, [node, put]) => text.slice(0, node.start) + put + text.slice(node.end), xml);
}

// ---- On the Mac. All of this waits for its result, because Ripen is about to be gone. ----
const run = (name, args, options) => execFileSync(tool(name), args, { encoding: 'utf8', timeout: 4000, maxBuffer: 64e6, stdio: ['pipe', 'pipe', 'pipe'], ...options });
const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
export const asText = (file) => run('plutil', ['-convert', 'xml1', '-o', '-', file]);
const agent = () => { try { return run('pgrep', ['-x', 'WallpaperAgent']).trim(); } catch { return ''; } };
const stamp = () => { const { mtimeMs, size } = fs.statSync(STORE); return `${mtimeMs} ${size}`; };
/** Wait until macOS is done writing the list. */
function settled(quiet, most) { for (let was = stamp(), calm = 0, all = 0; calm < quiet && all < most; all += 50) { sleep(50); const now = stamp(); calm = now === was ? calm + 50 : 0; was = now; } }

/** The ids of Ripen's pictures that some desktop still has. */
const inUse = () => new Set(ours(parse(asText(STORE))));

export const plain = (id, lists) => isPlain(asText(STORE), id, lists);

/** Take Ripen's pictures out of the list, and show what was there before. `scratch` is a folder for files on the way. Gives back the ids that are left. */
export function putAllBack(earlier, scratch) {
  let left = new Set();
  for (let i = 0; i < 2; i += 1) { // the agent may write its own list once more while it ends
    settled(250, 1500);
    const now = asText(STORE);
    left = new Set(ours(parse(now)));
    const wish = left.size ? without(now, earlier) : now;
    if (wish === now) return left;
    const [xml, ready] = ['wish.xml', 'wish.plist'].map((f) => path.join(scratch, f));
    fs.copyFileSync(STORE, path.join(scratch, 'replaced.plist')); // for rescue only
    fs.writeFileSync(xml, wish);
    run('plutil', ['-convert', 'binary1', '-o', ready, xml]);
    // Beside the list first, and then in its place, so that it is never there by half.
    fs.copyFileSync(ready, `${STORE}.ripen`); fs.renameSync(`${STORE}.ripen`, STORE);
    const old = agent();
    try { run('killall', ['WallpaperAgent']); } catch { /* it wasn't running, and starts by itself */ }
    for (let ms = 0; ms < 2500; ms += 100) { sleep(100); const now2 = agent(); if (now2 && now2 !== old) break; }
    settled(400, 1500);
    for (const f of [xml, ready]) fs.rmSync(f, { force: true });
    left = inUse();
    if (!left.size) break;
  }
  return left;
}
